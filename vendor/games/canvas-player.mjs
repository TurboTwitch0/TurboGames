// Scaling only the canvas breaks the legacy runtime's pageX/offsetLeft
// arithmetic. Size the entire isolated view so pointer input follows it.
const fixedSize = new Set(["clFNAF3", "clFNAF4", "cliwbtg"]);
const keys = {
  clFNAF2: ["Control"],
  clFNAF4: ["Enter", "Control", "Shift", "w", "a", "s", "d"],
  clfnaf4halloween: ["Enter", "Control", "Shift", "w", "a", "s", "d"],
  clfnafps: ["Enter", "Shift", "w", "a", "s", "d"],
  clteod: ["Enter"],
  cljumbomario: ["Enter", "Shift", "z", "x", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"],
  clsonicandfallingstar: ["a", "z", "x", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"],
  cliwbtg: ["Enter", "Shift", "z", "r", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]
};

export function mountCanvasPlayer(parent, frame, source, nonce, touch, signal) {
  const slug = source.split("/").pop().replace(/\.html$/, "");
  const size = /<canvas id="MMFCanvas" width="(\d+)" height="(\d+)"/.exec(frame.srcdoc);
  if (!size || !Number(size[1]) || !Number(size[2])) {
    parent.append(frame);
    return;
  }
  const width = Number(size[1]);
  const height = Number(size[2]);
  const stage = document.createElement("div");
  stage.className = "canvas-player";
  stage.style.cssText = "position:relative;flex:1;min-height:0;overflow:hidden;background:#080a0e";
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;top:50%;left:50%;display:flex;flex-direction:column";
  stage.append(box);
  parent.append(stage);

  function resize() {
    const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height);
    if (!scale) return;
    const zoom = fixedSize.has(slug) ? scale : 1;
    box.style.width = Math.round(width * scale / zoom) + "px";
    box.style.height = Math.round(height * scale / zoom) + "px";
    box.style.transform = "translate(-50%, -50%) scale(" + zoom + ")";
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  box.append(frame);
  if (touch && keys[slug]) addKeys(stage, frame, slug, nonce, signal);
  signal.addEventListener("abort", () => {
    observer.disconnect();
    stage.remove();
  }, {once:true});
}

function addKeys(stage, frame, slug, nonce, signal) {
  const host = document.createElement("div");
  host.className = "canvas-keys";
  const root = host.attachShadow({mode:"open"});
  root.innerHTML = `<style>
    :host { position:absolute; inset:0; pointer-events:none; }
    button {
      appearance:none; touch-action:none; pointer-events:auto; user-select:none;
      -webkit-user-select:none; -webkit-tap-highlight-color:transparent;
      padding:0 7px; min-width:44px; height:44px; border-radius:12px;
      background:rgb(23 29 41 / 84%); border:1px solid #a6bad66e;
      color:white; font:bold 14px/1 system-ui,sans-serif;
      box-shadow:0 2px 6px #0004;
    }
    button:active,button.down { color:#101518; background:#ceff43; }
    button:focus-visible { outline:3px solid white; }
    #toggle { position:absolute; top:8px; right:8px; }
    #move,#actions { position:absolute; bottom:10px; display:grid; gap:4px; }
    #move { left:10px; grid-auto-flow:column; grid-auto-columns:44px; }
    #move :is([data-key=w],[data-key=ArrowUp]) { grid-column:2; grid-row:1; }
    #move :is([data-key=a],[data-key=ArrowLeft]) { grid-column:1; grid-row:2; }
    #move :is([data-key=s],[data-key=ArrowDown]) { grid-column:2; grid-row:2; }
    #move :is([data-key=d],[data-key=ArrowRight]) { grid-column:3; grid-row:2; }
    #move [data-key^=Arrow] { font-size:19px; }
    #actions { right:10px; grid-template-columns:repeat(2, auto); }
    #actions button:first-child:nth-last-child(odd) { grid-column:1 / -1; }
    [hidden] { display:none!important; }
  </style>
  <button id="toggle" type="button" aria-label="Hide touch keys" aria-expanded="true">
    <svg width="23" height="17" aria-hidden="true" viewBox="0 0 23 17" fill="none" stroke="currentColor">
      <rect x="1" y="1" width="21" height="15" rx="3"/>
      <path d="M4 5h15M4 8h15" stroke-width="2" stroke-dasharray="2 2"/>
      <path d="M6 12h11" stroke-width="2"/>
    </svg>
  </button>
  <div id="keys"><div id="move"></div><div id="actions"></div></div>`;
  const pressed = new Map();
  function send(key, down) {
    const post = key => frame.contentWindow?.postMessage({type:"turbogames:canvas-key",nonce,key,down}, "*");
    post(key);
    // Pizzeria Simulator uses arrows in its menu and WASD in Round 1.
    if (slug === "clfnafps") {
      const arrow = {w:"ArrowUp", a:"ArrowLeft", s:"ArrowDown", d:"ArrowRight"}[key];
      if (arrow) post(arrow);
    }
  }
  function release(id) {
    const held = pressed.get(id);
    if (!held) return;
    clearTimeout(held.timer);
    pressed.delete(id);
    if (![...pressed.values()].some(other => held.button === other.button)) {
      held.button.classList.remove("down");
      send(held.button.dataset.key, false);
    }
  }
  // A quick tap can begin and end between two game ticks. Keep it down
  // briefly. Cancellation, hiding the keys or leaving the game is immediate.
  function finish(id) {
    const held = pressed.get(id);
    if (!held) return;
    const delay = held.until - performance.now();
    if (delay > 0) held.timer = setTimeout(() => release(id), delay);
    else release(id);
  }
  const clear = () => pressed.forEach((_, id) => release(id));
  for (const key of keys[slug]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.key = key;
    button.textContent = ({Control:"Ctrl", ArrowLeft:"←", ArrowRight:"→", ArrowUp:"↑", ArrowDown:"↓"})[key] ||
      (key.length === 1 ? key.toUpperCase() : key);
    const start = slug === "clsonicandfallingstar" && key === "a";
    if (start) button.textContent = "Start";
    if (key.startsWith("Arrow")) button.setAttribute("aria-label", key.slice(5));
    button.onpointerdown = event => {
      event.preventDefault();
      if (document.activeElement !== frame) frame.focus({preventScroll:true});
      release(event.pointerId);
      button.setPointerCapture(event.pointerId);
      if (!button.classList.contains("down")) send(key, true);
      button.classList.add("down");
      pressed.set(event.pointerId, {button, until:performance.now() + 110});
    };
    button.onpointerup = event => finish(event.pointerId);
    button.onpointercancel = event => release(event.pointerId);
    button.onlostpointercapture = event => {
      if (!pressed.get(event.pointerId)?.timer) release(event.pointerId);
    };
    const movement = !start && /^[wasd]$|^Arrow/.test(key);
    root.getElementById(movement ? "move" : "actions").append(button);
  }
  const toggle = root.getElementById("toggle");
  const controls = root.getElementById("keys");
  toggle.onpointerdown = event => event.preventDefault();
  toggle.onclick = () => {
    clear();
    frame.focus({preventScroll:true});
    controls.hidden = !controls.hidden;
    toggle.setAttribute("aria-expanded", String(!controls.hidden));
    toggle.setAttribute("aria-label", (controls.hidden ? "Show" : "Hide") + " touch keys");
  };
  host.oncontextmenu = event => event.preventDefault();
  for (const type of ["blur","resize","pagehide"]) window.addEventListener(type, clear, {signal});
  document.addEventListener("visibilitychange", clear, {signal});
  signal.addEventListener("abort", clear, {once:true});
  stage.append(host);
}
