(() => {
  "use strict";
  const a = createArcade("glow-circuit", "Glow Circuit");
  const c = a.ctx;
  const levels = 36;
  const label = "Rotate the tiles to light the whole circuit. Tap a tile, or select it with the arrow keys and press Space.";
  const best = a.read("records", []);
  const records = Array.from({length:levels}, (_,i) => Number.isSafeInteger(best?.[i]) && best[i]>0 ? best[i] : 0);
  const unlocked = () => Math.min(levels, records.reduce((n,v,i) => v ? i+2 : n, 1));
  const current = a.read("current", null);
  let level = Number.isInteger(current?.level) && current.level>0 && current.level<=unlocked() ? current.level : unlocked();
  let size, source, tiles, lit, cursor, moves, hints, goal, remain, scale, left, top;
  let history = [], hint = -1, keyboard = false, complete = false;
  const [undoButton,hintButton,resetButton] = a.controls([
    ["Undo",undo],["Hint",suggest],["Reset",start]
  ]);
  const rotate = mask => (mask<<1 & 15) | (mask>>3);
  const deltaX = [0,1,0,-1], deltaY = [-1,0,1,0];
  function neighbor(index,side) {
    const col=index%size+deltaX[side], row=Math.floor(index/size)+deltaY[side];
    return col<0 || row<0 || col>=size || row>=size ? -1 : row*size+col;
  }
  // Grow a spanning tree, then turn the tiles. The original orientations
  // supply a valid solution and the minimum turns to restore that layout.
  function generate() {
    size = Math.min(7,3+Math.floor((level-1)/7));
    source = Math.floor(size/2)*(size+1);
    let seed = (level*698729 + 32013)>>>0;
    function pick(limit) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      return Math.floor(seed/4294967296*limit);
    }
    tiles = Array.from({length:size*size}, () => ({ goal:0, mask:0, angle:0, light:0 }));
    const frontier = [];
    function expand(index) {
      for (let i=0;i<4;i++) {
        const next=neighbor(index,i);
        if (next!==-1 && !tiles[next].goal) frontier.push([index,i,next]);
      }
    }
    expand(source);
    while (frontier.length) {
      const [from,side,to] = frontier.splice(pick(frontier.length),1)[0];
      if (tiles[to].goal) continue;
      tiles[from].goal |= 1<<side;
      tiles[to].goal |= 1<<((side+2)%4);
      expand(to);
    }
    goal = 0;
    const candidates = tiles.filter(t => t.goal!==15);
    for (const t of tiles) t.mask=t.goal;
    const count = Math.min(candidates.length, level<5 ? level+1 : Math.ceil(tiles.length*(.46+level*.013)));
    for (let j=0;j<count;j++) {
      const t = candidates.splice(pick(candidates.length),1)[0];
      const steps = level<3 || t.mask===5 || t.mask===10 ? 1 : 1+pick(3);
      for (let i=0;i<4-steps;i++) t.mask=rotate(t.mask);
      goal+=steps;
    }
    cursor=source;
    moves=hints=remain=0;
    hint=-1;
    history=[];
    keyboard=false;
    complete=false;
    resize(a.w,a.h);
    power(false);
  }
  function turnCount() { return moves+(moves===1 ? " turn" : " turns"); }
  function power(animate) {
    const flow = new Set([source]);
    for (const i of flow) {
      for (let side=0;side<4;side++) {
        if (!(tiles[i].mask & (1<<side))) continue;
        const j=neighbor(i,side);
        if (j!==-1 && tiles[j].mask & (1<<((side+2)%4))) flow.add(j);
      }
    }
    lit = flow.size;
    tiles.forEach((tile,i) => {
      tile.on = flow.has(i);
      if (!animate || a.reduceMotion) tile.light=Number(tile.on);
    });
    complete = lit===tiles.length;
    undoButton.disabled = !history.length || complete;
    hintButton.disabled = resetButton.disabled = complete;
    a.stats("Level "+level, lit+"/"+tiles.length+" lit",turnCount());
  }
  function menu() {
    level = Math.max(1,Math.min(level,unlocked()));
    generate();
    const state = a.read("current",null);
    const resume = state?.level===level && Array.isArray(state.masks) && state.masks.length===tiles.length;
    a.stats("Circuit", records.filter(Boolean).length+" / "+levels,"Puzzle");
    a.show("Glow Circuit","Connect the grid",label,[
      [(resume ? "Resume " : "Play ")+"level "+level,() => {
        if (resume) load(state); else start();
      }],
      ["Choose level",()=>picker(Math.floor((level-1)/9))]
    ]);
  }
  function picker(page) {
    const choices = [];
    for (let n=page*9+1;n<=page*9+9;n++) {
      const done = records[n-1]>0;
      const available = n<=unlocked();
      choices.push([String(n)+(done ? " ✓" : ""), available ? () => { level=n; start(); } : null,
        "level-choice"+(n===level?" selected":"")]);
    }
    choices.push(["‹",page ? ()=>picker(page-1) : null],["Back",menu],["›",page<3 ? ()=>picker(page+1) : null]);
    a.show("Levels","Page "+(page+1)+" of 4","",choices,"levels");
  }
  function remember() {
    a.save("current",{ level, moves, hints, masks:tiles.map(t=>t.mask) });
  }
  function start() {
    generate();
    remember();
    a.play();
    a.announce("Level "+level+". "+lit+" of "+tiles.length+" lit.");
  }
  function load(state) {
    generate();
    const valid = state.masks.every((mask,i) => {
      let v=tiles[i].goal;
      for (let k=0;k<4;k++) { if (v===mask) return true; v=rotate(v); }
      return false;
    });
    if (!valid || !Number.isSafeInteger(state.moves) || state.moves<0) return start();
    tiles.forEach((t,i) => t.mask=state.masks[i]);
    moves=state.moves;
    hints=Number.isSafeInteger(state.hints) ? state.hints : 0;
    power(false);
    if (complete) return start();
    a.play();
    a.announce("Level "+level+". "+lit+" of "+tiles.length+" lit.");
  }
  function finish() {
    const record = records[level-1];
    const message = turnCount()+" · Target "+goal+(hints ? " · "+hints+(hints===1 ? " hint" : " hints") : "");
    const options = [["Play again",start],["Menu",menu]];
    if (level<levels) options.unshift(["Next level",()=>{level++;start();}]);
    a.show(level===levels ? "Grid complete!" : "Connected!","Level "+level+"   •   "+
      (moves<=goal && hints===0 ? "Perfect" : !record || moves<record ? "New best" : "Solved"),message,options,"result");
    records[level-1] = record ? Math.min(record,moves) : moves;
    a.save("records",records);
    a.save("current",null);
  }
  function turn(index) {
    if (complete || index<0 || index>=tiles.length) return;
    const t=tiles[index];
    if (t.mask===15) return;
    cursor=index;
    history.push(index);
    if (history.length>300) history.shift();
    t.mask=rotate(t.mask);
    if (!a.reduceMotion) t.angle=Math.max(-Math.PI,t.angle-Math.PI/2);
    hint=-1;
    moves++;
    const previous=lit;
    power(true);
    a.tone(lit>previous ? 560 : 315,.13,"sine",.11,lit>previous ? 790 : 390);
    a.announce(lit+" of "+tiles.length+" lit.");
    if (complete) {
      remain = .79;
      [440,554,659,880].forEach((hz,i)=>a.tone(hz,.32,"sine",.11,hz,.09*i));
    } else remember();
  }
  function undo() {
    if (!history.length || complete) return;
    cursor=history.pop();
    const t=tiles[cursor];
    t.mask=rotate(rotate(rotate(t.mask)));
    if (!a.reduceMotion) t.angle=Math.min(Math.PI,t.angle+Math.PI/2);
    moves--;
    hint=-1;
    power(true);
    remember();
    a.tone(320,.13,"sine",.08,230);
  }
  function suggest() {
    if (complete) return;
    hint=tiles.findIndex(t=>t.on && t.mask!==t.goal);
    if (hint<0) hint=tiles.findIndex(t=>t.mask!==t.goal);
    if (hint<0) return;
    cursor=hint;
    hints++;
    remember();
    let turns=1, m=rotate(tiles[hint].mask);
    while (m!==tiles[hint].goal && turns<4) { m=rotate(m); turns++; }
    a.stats("Level "+level,"Turn ×"+turns,turnCount());
    a.announce("Row "+(Math.floor(hint/size)+1)+", column "+(hint%size+1)+". Rotate "+turns+" times.");
    a.tone(650,.21,"triangle",.11,810);
  }
  function key(code) {
    if (complete) return;
    keyboard=true;
    if (code==="Space" || code==="Enter") return turn(cursor);
    if (code==="KeyZ") return undo();
    if (code==="KeyH") return suggest();
    const direction=["ArrowUp","ArrowRight","ArrowDown","ArrowLeft"].indexOf(code);
    if (direction===-1) return;
    const next=neighbor(cursor,direction);
    if (next>=0) cursor=next;
    a.announce("Row "+(Math.floor(cursor/size)+1)+", column "+(cursor%size+1)+", "+
      (tiles[cursor].on ? "lit" : "dark"));
  }
  function down(p) {
    keyboard=false;
    const x=Math.floor((p.x-left)/scale), y=Math.floor((p.y-top)/scale);
    if (x>=0 && x<size && y>=0 && y<size) turn(y*size+x);
  }
  function resize(w,h) {
    if (!size) return;
    const side = matchMedia("(max-height: 340px) and (min-aspect-ratio: 17/10)").matches;
    const height=h-(side ? 0 : 61);
    scale=Math.floor(Math.min((w-14)*(side ? .7 : 1),height-14)/size);
    scale=Math.max(1,scale);
    left=Math.floor(((side ? w*.84 : w)-size*scale)/2);
    top=Math.floor((height-size*scale)/2);
  }
  function update(dt) {
    for (const t of tiles) {
      t.angle*=Math.exp(-18*dt);
      t.light+=(Number(t.on)-t.light)*(1-Math.exp(-16*dt));
    }
    if (complete && (remain-=dt)<=0) finish();
  }
  function round(x,y,w,h,r,color,border,line=1.7) {
    c.beginPath(); c.roundRect(x,y,w,h,r);
    if (color) { c.fillStyle=color; c.fill(); }
    if (border) { c.strokeStyle=border; c.lineWidth=line; c.stroke(); }
  }
  function dot(r,color) {
    c.fillStyle=color; c.beginPath(); c.arc(0,0,r,0,2*Math.PI); c.fill();
  }
  function wire(tile,color,line) {
    c.strokeStyle=color; c.lineWidth=line; c.lineCap="round";
    c.beginPath();
    for (let j=0;j<4;j++) {
      if (!(tile.mask & (1<<j))) continue;
      c.moveTo(0,0);
      c.lineTo(deltaX[j]*47,deltaY[j]*47);
    }
    c.stroke();
  }
  function draw(now) {
    const bg=c.createRadialGradient(a.w/2,a.h*.4,0,a.w/2,a.h*.4,Math.max(a.w,a.h)*.8);
    bg.addColorStop(0,"#144044"); bg.addColorStop(1,"#051216");
    c.fillStyle=bg; c.fillRect(0,0,a.w,a.h);
    for (let i=0;i<tiles.length;i++) {
      const t=tiles[i];
      const x=left+(i%size+.5)*scale, y=top+(Math.floor(i/size)+.5)*scale;
      c.save();
      c.translate(x,y);
      c.scale(scale/100,scale/100);
      round(-46,-45,92,94,15,"#06171e");
      round(-46,-47,92,92,15,t.on?"#174843":"#133336",t.on?"#2f7566":"#245159");
      if (hint===i || (keyboard && i===cursor)) {
        round(-46,-47,92,92,15,null,hint===i ? "#ffd276" : "#e0fdfb",4);
      }
      c.rotate(t.angle);
      wire(t,"#081c21",22);
      wire(t,"#498187",12);
      if (t.light>.01) {
        c.globalAlpha=t.light*.21;
        wire(t,"#19ff98",22);
        c.globalAlpha=t.light;
        wire(t,"#6bffb9",12);
        wire(t,"#dcffde",4);
        c.globalAlpha=1;
      }
      if (i===source) {
        dot(28,"#0a2928");
        dot(23,"#ffcd61");
        c.rotate(-t.angle);
        c.beginPath();
        c.moveTo(2,-17); c.lineTo(-12,2); c.lineTo(-3,2);
        c.lineTo(-6,17); c.lineTo(12,-3); c.lineTo(2,-3); c.lineTo(6,-17);
        c.fillStyle="#1a3630"; c.fill();
      } else if ((t.mask & (t.mask-1))===0) {
        dot(22,"#071f26");
        dot(17,t.on?"#55fcb1":"#558287");
        dot(10,t.on?"#efffcd":"#1c4144");
        if (t.on && !a.reduceMotion) {
          c.globalAlpha=.18+.09*Math.sin(now*4);
          dot(28,"#80ffc2");
        }
      } else {
        dot(10,t.on?"#b4ffda":"#619197");
        dot(5,t.on?"#3bbb84":"#37666c");
      }
      c.restore();
    }
  }
  a.run({help:label,menu,start,update,draw,key,down,resize,canPause:()=>!complete});
})();
