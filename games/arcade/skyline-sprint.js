(() => {
  "use strict";
  const a = createArcade("skyline-sprint", "Skyline Sprint");
  const c = a.ctx;
  const routes = [
    { name:"Marina", sky:"#1a1649", horizon:"#ff8462", mid:"#9f3a83", sun:"#fff3a5", sign:"#52f6ef", segment:820, allowance:19, bonus:18, gap:78 },
    { name:"Uptown", sky:"#070d31", horizon:"#3acfe3", mid:"#3046aa", sun:"#dbfdff", sign:"#ffbf54", segment:980, allowance:22, bonus:20, gap:65 },
    { name:"Summit", sky:"#160f3b", horizon:"#ff518b", mid:"#63299e", sun:"#ffcc6b", sign:"#ff7ee2", segment:1160, allowance:24, bonus:22, gap:56 }
  ];
  const lanes = [-.66,0,.66];
  const paint = ["#fe4a76","#ffc447","#977bff","#f7f8fb","#4e9efd"];
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  const help = "Drag or use ← → to steer. Collect bolts and hold BOOST or ↑. Beat the clock at each gate.";
  const scenery = document.createElement("canvas");
  const holds = new Map();
  const traffic = [], bolts = [];
  let routeIndex = routes.findIndex(r => r.name === a.read("route","Marina"));
  if (routeIndex < 0) routeIndex = 0;
  let route, best, horizon, road, depth, distance, total, travel, speed, charge, elapsed, time, nextGate;
  let shield, boost, braking, steer, target, lane, lean, bend, flash, message, lastBeep, seed, timer;
  let wheel, brakeButton, boostButton;
  const choice = () => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return seed/4294967296;
  };
  function menu() {
    reset();
    const record = best ? "Best " + best.toFixed(2) + " s" : "Time trial";
    a.stats(route.name, (total/1000).toFixed(2)+" km", "4 gates");
    a.show("Skyline Sprint",record,help,[
      ["Race",start],
      ["Route · "+route.name+" ›", () => {
        routeIndex = (routeIndex+1)%routes.length;
        a.save("route", routes[routeIndex].name);
        menu();
        document.querySelector("#actions button:last-child").focus({preventScroll:true});
      }]
    ]);
  }
  function reset() {
    route = routes[routeIndex];
    best = Number(a.read("best-"+route.name,0)) || 0;
    nextGate = 1;
    seed = 21535+routeIndex*963;
    total = 4*route.segment;
    time = route.allowance;
    distance = speed = elapsed = travel = shield = steer = lane = lean = bend = flash = timer = 0;
    lastBeep = -1;
    charge = 68;
    message = "";
    boost = braking = false;
    traffic.length = 0;
    bolts.length = 0;
    for (let z=150; z<total; z+=route.gap+choice()*38) {
      const idx = Math.floor(choice()*3);
      const velocity = 17+choice()*15;
      traffic.push({ z, x:lanes[idx], velocity, color:paint[Math.floor(choice()*paint.length)] });
      if (choice()<.16+routeIndex*.06) {
        traffic.push({ z:z+5, x:lanes[(idx+1)%3], velocity, color:paint[(idx+2)%paint.length] });
      }
    }
    for (let z=86; z<total; z+=124) {
      bolts.push({z, x:lanes[Math.floor(choice()*3)]});
    }
    paintSky();
  }
  function start() {
    reset();
    speed = 16;
    updateHud();
    a.play();
    a.tone(210,.44,"triangle",.105,620);
    banner("GO",.75);
  }
  function finish(completed) {
    const record = completed && (!best || elapsed < best);
    if (record) a.save("best-"+route.name,elapsed);
    const score = completed ? elapsed.toFixed(2)+" s" : Math.floor(distance)+" m";
    const info = completed
      ? (record ? "New personal best!" : "Best · " + best.toFixed(2)+" s")
      : "Reach the next gate for more time. Bolts refill your boost.";
    a.show(completed ? "Finish!" : "Time’s up",route.name+" · "+score,info,[
      ["Race again",start],["Menu",menu]
    ],"result");
    if (completed) [392,523,659,784].forEach((freq,i)=>a.tone(freq,.28,"sine",.12,freq,i*.085));
    else a.tone(210,.5,"triangle",.16,65);
  }
  function updateHud() {
    a.stats(Math.round(speed*3.6)+" km/h", Math.max(0,time).toFixed(1)+" s", Math.ceil(Math.max(0,total-distance))+" m");
  }
  function banner(text,seconds) {
    message = text;
    timer = seconds;
    a.announce(text);
  }
  function intersects(p,button) {
    return Math.abs(p.x-button.x)<button.w/2+5 && Math.abs(p.y-button.y)<button.h/2+5;
  }
  function targetAt(p) {
    target = clamp((p.x-a.w/2)/(.72*road),-.86,.86);
  }
  function down(p) {
    if (intersects(p,brakeButton)) holds.set(p.id,"brake");
    else if (intersects(p,boostButton)) holds.set(p.id,"boost");
    else if (wheel == null) { wheel = p.id; targetAt(p); }
  }
  function move(p) {
    if (wheel === p.id) targetAt(p);
  }
  function up(p,cancelled) {
    holds.delete(p.id);
    if (p.id === wheel) {
      wheel = null;
      if (cancelled) target = null;
    }
  }
  function clear() { wheel = target = null; holds.clear(); }
  function update(dt) {
    const left = a.keys.has("ArrowLeft") || a.keys.has("KeyA");
    const right = a.keys.has("ArrowRight") || a.keys.has("KeyD");
    const held = [...holds.values()];
    braking = held.includes("brake") || a.keys.has("ArrowDown") || a.keys.has("KeyS");
    const boostPressed = held.includes("boost") || a.keys.has("ArrowUp") || a.keys.has("KeyW") || a.keys.has("Space");
    const boosting = !braking && boostPressed && charge>0;
    if (!boost && boosting && charge>3) a.tone(135,.4,"triangle",.09,490);
    boost = boosting;
    if (boost) charge = Math.max(0,charge-dt*21);
    else if (!boostPressed) charge = Math.min(100,charge+dt*1.9);
    const limit = braking ? 19 : boost ? 86 : 55;
    const acceleration = braking ? 48 : speed>limit ? 17 : boost ? 36 : 13;
    speed += clamp(limit-speed,-dt*acceleration,dt*acceleration);
    if (left || right) target = null;
    const desired = target == null ? Number(right)-Number(left) : clamp((target-lane)*5,-1,1);
    steer += (desired-steer)*(1-Math.exp(-15*dt));
    lane = clamp(lane+dt*steer*1.78,-.86,.86);
    lean = (a.reduceMotion ? 0 : steer)*.09;
    elapsed += dt;
    distance += dt*speed;
    travel = distance;
    time -= dt;
    timer -= dt;
    shield = Math.max(0,shield-dt);
    flash = Math.max(0,flash-dt);
    for (const car of traffic) {
      car.z += car.velocity*dt;
      if (shield>0 || Math.abs(car.z-distance)>4.5 || Math.abs(car.x-lane)>.26) continue;
      speed = Math.max(12,speed*.38);
      flash = .21;
      shield = 1.4;
      car.z = distance-20;
      a.tone(134,.29,"sawtooth",.055,36);
    }
    for (const bolt of bolts) {
      if (bolt.taken || Math.abs(bolt.z-distance)>3 || Math.abs(bolt.x-lane)>.24) continue;
      bolt.taken = true;
      charge = Math.min(100,charge+27);
      a.tone(720,.16,"sine",.095,1350);
    }
    while (distance >= route.segment*nextGate && nextGate<4) {
      time += route.bonus;
      nextGate++;
      banner("+"+route.bonus+" s",.99);
      a.tone(660,.23,"triangle",.14,880);
      a.tone(880,.19,"triangle",.13,1180,.13);
    }
    if (time>0 && time<4 && Math.floor(time)!==lastBeep) {
      lastBeep = Math.floor(time);
      a.tone(514,.12,"sine",.1);
    }
    updateHud();
    if (distance>=total || time<=0) finish(distance>=total);
  }
  function preview(dt) { travel += dt*7; }
  function resize(w,h) {
    horizon = h*(w<h ? .35 : .33);
    depth = h*.82-horizon;
    road = Math.min(w*.49,h*1.04);
    const bh = clamp(h*.09,35,58);
    const bw = Math.min(104,w*.245);
    const y = h-bh/2-clamp(h*.026,4,16);
    brakeButton = {x:bw/2+12, y, w:bw, h:bh};
    boostButton = {x:w-bw/2-12, y, w:bw, h:bh};
    if (route) paintSky();
  }

  function paintSky() {
    // Rasterize the skyline once per route and viewport. Render the road and
    // the moving horizon separately so steering still gives a sense of depth.
    const w = a.w*1.22, h = horizon+4;
    const res = a.canvas.width/a.w;
    scenery.width = Math.ceil(w*res);
    scenery.height = Math.ceil(h*res);
    const g = scenery.getContext("2d");
    g.scale(res,res);
    let n = 912341+routeIndex;
    const random = () => {
      n = (Math.imul(n, 48271)>>>0);
      return n/4294967296;
    };
    const night = g.createLinearGradient(0,0,0,h);
    night.addColorStop(0,route.sky);
    night.addColorStop(.54,route.mid);
    night.addColorStop(1,route.horizon);
    g.fillStyle = night;
    g.fillRect(0,0,w,h);
    for (let i=0;i<145;i++) {
      const x = random()*w, y=random()*h*.68;
      g.fillStyle = i%5===0 ? "#fffee0" : "#f9def984";
      g.fillRect(x,y,1+random(),1.1);
    }
    const x = w*.62, y = h*.59, r = Math.min(h*.32,w*.151);
    const glow = g.createRadialGradient(x,y,r*.2,x,y,r*1.6);
    glow.addColorStop(.1,route.sun);
    glow.addColorStop(1,route.sun+"00");
    g.fillStyle=glow;
    g.fillRect(x-r*2,y-r*2,r*4,r*4);
    const disc = g.createLinearGradient(0,y-r,0,y+r);
    disc.addColorStop(.14,route.sun);
    disc.addColorStop(1,route.horizon);
    g.fillStyle=disc;
    g.save();
    g.beginPath(); g.arc(x,y,r,0,2*Math.PI); g.clip();
    g.fillRect(x-r,y-r,2*r,r);
    for (let j=0;j<9;j++) g.fillRect(x-r,y+r*j/9,2*r,r*(.1-j*.007));
    g.restore();
    for (let layer=0;layer<3;layer++) {
      let left = 0;
      const color = ["#43337699","#281e51","#131536"][layer];
      while (left<w) {
        const width = Math.max(9,h*(.055+random()*.08));
        const edge = Math.min(1,Math.abs(left/w-.51)*3.25);
        const height = h*(.05+edge*(.05+random()*.52))*(1-layer*.14);
        g.fillStyle=color;
        g.fillRect(left,h-height,width,height);
        if (random()>.65) {
          g.fillRect(left+width*.18,h-height-width*.22,width*.64,width*.22+1);
          g.fillRect(left+width*.5,h-height-width*.7,1,width*.58);
          g.fillStyle="#ff6892";
          g.fillRect(left+width*.5,h-height-width*.71,1.5,1.5);
        }
        if (layer) {
          g.fillStyle=random()>.4 ? route.sign+"78":route.sun+"9d";
          for (let yy=h-height+4;yy<h;yy+=6) {
            for (let xx=left+3;xx<left+width-3;xx+=5) if (random()>.64) g.fillRect(xx,yy,2.1,2);
          }
        }
        left += width+random()*2;
      }
    }
  }
  function polygon(color, ...points) {
    c.fillStyle=color;
    c.beginPath();
    for (let j=0;j<points.length;j+=2) {
      if (!j) c.moveTo(points[j],points[j+1]); else c.lineTo(points[j],points[j+1]);
    }
    c.closePath();
    c.fill();
  }
  function project(z) {
    const s = 16/(16+z);
    return { x:a.w/2-.46*lane*road*s+bend*(1-s)*(1-s), y:horizon+depth*s, w:road*s };
  }
  function strip(far,near,l,r,color) {
    polygon(color,far.x+far.w*l,far.y,far.x+far.w*r,far.y,near.x+near.w*r,near.y+1,near.x+near.w*l,near.y+1);
  }
  function roadway() {
    c.fillStyle="#171634"; c.fillRect(0,horizon,a.w,a.h-horizon);
    let far = project(426);
    const offset = travel%4;
    const count = Math.floor(travel/4);
    for (let i=105; i>=-2; i--) {
      const near=project(i*4-offset);
      const stripe = (i+count)%2===0;
      strip(far,near,-1.01,1.01,stripe ? "#282343" : "#282141");
      strip(far,near,-1.08,-1,stripe ? route.sign : "#8f57d1");
      strip(far,near,1,1.08,stripe ? route.sign : "#8f57d1");
      strip(far,near,-1,-.98,"#fff1dc");
      strip(far,near,.98,1,"#fff1dc");
      if ((i+count)%3===0) {
        strip(far,near,-.347,-.32,"#e7dfef");
        strip(far,near,.32,.347,"#e7dfef");
      }
      far = near;
      if (near.y>a.h) break;
    }
    for (let i=15; i>=0; i--) {
      const z=i*24-travel%24;
      if (z< -5) continue;
      const p=project(z);
      const index=Math.floor(travel/24)+i;
      for (const side of [-1,1]) {
        c.save();
        c.translate(p.x+side*p.w*1.19,p.y);
        c.scale(-side*p.w/300,p.w/300);
        if (index%3) {
          c.fillStyle="#463970"; c.fillRect(-5,-141,10,141);
          c.fillStyle=route.sign; c.fillRect(-5,-137,3,102);
          polygon("#161634",-5,-141,21,-160,67,-160,67,-149,24,-149,3,-134);
          c.fillStyle=route.sun; c.fillRect(23,-155,44,6);
          polygon(route.sun+"14",23,-149,67,-149,146,0,-18,0);
        } else {
          c.fillStyle="#1c2045"; c.fillRect(-9,-101,9,101);
          c.fillStyle=route.sign; c.fillRect(-35,-113,59,59);
          c.fillStyle="#101531"; c.fillRect(-32,-110,53,53);
          polygon(route.sign,-20,-104,-5,-104,12,-83,-5,-63,-20,-63,-4,-83);
        }
        c.restore();
      }
    }
  }
  function gate(z,number) {
    if (z < -6 || z>330) return;
    const p=project(z);
    c.save();
    c.translate(p.x,p.y);
    c.scale(p.w/280,p.w/280);
    c.fillStyle="#0c1134"; c.fillRect(-314,-225,628,56);
    c.strokeStyle=route.sign; c.lineWidth=5; c.strokeRect(-314,-225,628,56);
    for (const x of [-314,294]) {
      c.fillStyle="#181b39"; c.fillRect(x,-169,20,169);
      c.fillStyle=route.sign; c.fillRect(x+5,-167,8,167);
    }
    c.fillStyle="#fff";
    c.textAlign="center"; c.font="900 32px system-ui";
    c.fillText(number===4 ? "FINISH" : "GATE "+number+"   +"+route.bonus+" s",0,-185);
    for (let j=0;j<28;j++) {
      c.fillStyle=j%2 ? "#ccc5de" : "#231e40"; c.fillRect(j*20-280,0,20,9);
      c.fillStyle=j%2 ? "#231e40" : "#ccc5de"; c.fillRect(j*20-280,9,20,9);
    }
    c.restore();
  }
  function car(x,y,width,color,player,now) {
    c.save();
    c.translate(x,y);
    c.scale(width/136,width/136);
    if (player) c.rotate(lean);
    c.fillStyle="#080924af";
    c.beginPath(); c.ellipse(0,0,79,14,0,0,Math.PI*2); c.fill();
    if (player && shield>0 && !a.reduceMotion) c.globalAlpha=.62+.2*Math.sin(now*28);
    for (const lx of [-60,40]) {
      c.fillStyle="#090d1f"; c.fillRect(lx,-25,20,28);
    }
    polygon(color,-68,-36,-53,-46,-39,-69,39,-69,53,-46,68,-36,64,-4,-64,-4);
    polygon("#101735",-48,-46,-36,-64,36,-64,48,-46);
    polygon("#5d77a8",-44,-49,-34,-63,14,-63,-13,-49);
    polygon("#f5fbff99",-66,-36,-52,-45,52,-45,66,-36);
    polygon("#0c0e27",-64,-34,64,-34,60,-13,-60,-13);
    c.fillStyle="#23203f"; c.fillRect(-42,-12,84,9);
    c.fillStyle="#f5f9ff"; c.fillRect(-13,-23,26,9);
    c.fillStyle="#0e1947"; c.fillRect(-9,-20,18,3);
    c.fillStyle=player && braking ? "#fff7c3" : "#ff4264";
    for (const side of [-1,1]) {
      const lx = side<0 ? -58 : 23;
      c.fillRect(lx,-30,35,8);
      c.fillStyle="#ff9e83"; c.fillRect(lx,-30,35,2);
      c.fillStyle="#ff4264";
      if (player && braking) {
        polygon("#ff5a6857",lx,-23,lx+35,-23,lx+63,21,lx-20,21);
      }
      const ex = side*39;
      c.fillStyle="#080924"; c.fillRect(ex-8,-11,16,8);
      if (player && boost) {
        const length = a.reduceMotion ? 26 : 24+Math.sin(now*58)*9;
        polygon("#11b8ff",ex-9,-10,ex+9,-10,ex,length);
        polygon("#afffff",ex-5,-10,ex+5,-10,ex,length*.7);
      }
    }
    c.restore();
  }
  function bolt(x,y,r) {
    c.save();
    c.translate(x,y-r);
    c.scale(r/16,r/16);
    c.fillStyle="#171238";
    c.strokeStyle="#ffe985"; c.lineWidth=3;
    c.beginPath(); c.arc(0,0,16,0,Math.PI*2); c.fill(); c.stroke();
    polygon("#ffe25b",1,-12,-9,2,-2,2,-4,12,9,-2,3,-2,5,-12);
    c.restore();
  }
  function button(box,text,pressed,color) {
    c.fillStyle = pressed ? color : "#0c1036ee";
    c.strokeStyle = color; c.lineWidth = 2;
    c.beginPath(); c.roundRect(box.x-box.w/2,box.y-box.h/2,box.w,box.h,12); c.fill(); c.stroke();
    c.fillStyle = pressed ? "#090d28" : color;
    c.font = "850 "+clamp(box.w*.154,11,17)+"px system-ui";
    c.textAlign="center";
    c.fillText(text,box.x,box.y+5);
  }
  function draw(now) {
    const w=a.w, h=a.h;
    bend = (Math.sin(travel/203)+.4*Math.sin(travel/131))*road*.48;
    c.drawImage(scenery,-w*.11+bend*.19,0,w*1.22,horizon+4);
    roadway();
    for (let i=1;i<=4;i++) gate(route.segment*i-distance,i);
    const objects = traffic.concat(bolts).filter(o => !o.taken && o.z-distance<350 && o.z-distance>-6);
    objects.sort((a,b)=>b.z-a.z);
    for (const obj of objects) {
      const p=project(obj.z-distance);
      const x=p.x+obj.x*p.w;
      if (obj.color) car(x,p.y,.315*p.w,obj.color,false,now);
      else bolt(x,p.y,p.w*.113);
    }
    const self = project(0);
    car(self.x+self.w*lane,self.y,.329*road,"#42efe3",true,now);
    if (flash>0 && !a.reduceMotion) {
      c.fillStyle="rgba(255,72,101,"+flash*1.3+")"; c.fillRect(0,0,w,h);
    }
    if (!a.playing) return;
    const bar = w-38;
    c.fillStyle="#ffffff30"; c.fillRect(18,14,bar,4);
    c.fillStyle=route.sign; c.fillRect(18,14,bar*distance/total,4);
    for (let j=1; j<=4; j++) {
      c.fillStyle=nextGate>j ? route.sign : "#fff";
      c.fillRect(16+bar*j/4,10,5,12);
    }
    if (timer>0) {
      c.textAlign="center";
      c.font = "950 "+clamp(h*.09,22,56)+"px system-ui";
      c.fillStyle="#100c38"; c.fillText(message,w/2,h*.25+3);
      c.fillStyle="#ffffff"; c.fillText(message,w/2,h*.25);
    }
    button(brakeButton,"BRAKE",braking,"#ffb0bb");
    button(boostButton,"BOOST",boost,"#6efff0");
    const meter = Math.min(w*.3,178);
    const cy = brakeButton.y;
    c.fillStyle="#0b0e2e";
    c.beginPath(); c.roundRect((w-meter)/2-7,cy-11,meter+14,22,10); c.fill();
    for (let j=0;j<16;j++) {
      c.fillStyle=j<charge*.16 ? (j>11 ? "#ffd865" : "#57eee9") : "#404365";
      c.fillRect((w-meter)/2+meter*j/16,cy-5,meter/16-2,10);
    }
  }
  a.run({ help, menu, start, update, draw, preview, resize, down, move, up, clear });
})();
