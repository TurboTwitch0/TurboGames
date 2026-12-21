/* A touch-only control layer for keyboard games. Keep all input in the
   isolated game frame. The desktop player never requests this file. */
(() => {
  "use strict";
  const profile = document.currentScript.dataset.pad;
  if (profile !== "liquid-soccer") return;
  const defaults = {
    upk: "w", leftk: "a", downk: "s", rightk: "d",
    shootk: "j", passk: "m", chipk: "l", thruk: "i", R1: "p", pause: "Escape"
  };
  // Use the game's current key bindings, including changes made in Settings.
  function bindings() {
    const keys = { ...defaults };
    try {
      const file = JSON.parse(localStorage.getItem("__turbo_userfs_v1"))?.["slssettings.cfg"];
      if (!file) return keys;
      for (const [, action, value] of atob(file.bytes).matchAll(/^(\w+)=(\d+)$/gm)) {
        if (!Object.hasOwn(keys, action) || action === "pause") continue;
        const key = String.fromCharCode(Number(value)).toLowerCase();
        if (+value < 128 && /[a-z0-9 ]/.test(key)) keys[action] = key;
      }
    } catch { /* The game's original keys also work without stored settings. */ }
    return keys;
  }

  function install() {
    const canvas = document.getElementById("canvas");
    const sdk = window.PokiSDK;
    if (!canvas || !sdk?.gameplayStart || !sdk.gameplayStop) return;
    const host = document.createElement("div");
    host.id = "turbo-pad";
    host.hidden = true;
    const root = host.attachShadow({mode:"open"});
    root.innerHTML = `
      <style>
        :host { position:fixed; inset:0; z-index:10000; pointer-events:none;
          --bottom: max(10px, env(safe-area-inset-bottom)); --edge: clamp(8px, 2vw, 20px);
          --side: clamp(104px, min(35vw,42vh), 144px); --key: clamp(44px, 16vh, 56px);
          -webkit-touch-callout:none; -webkit-tap-highlight-color:transparent; user-select:none; }
        [hidden], :host([hidden]) { display:none!important; }
        button, #stick { pointer-events:auto; touch-action:none; box-sizing:border-box; margin:0;
          background:#141f30ed; color:#f4f7ff; border:1px solid #95adcb85;
          box-shadow:0 2px 5px #03071266, inset 0 2px 0 #ffffff0d;
          font:700 12px/1 system-ui,sans-serif; border-radius:15px; padding:0; }
        button { min-width:44px; min-height:44px; }
        button[data-held] { background:#f3fdca; border-color:white; color:#132008; transform:scale(.94); }
        #actions, #stick { position:absolute; bottom:var(--bottom); }
        #actions { right:var(--edge); display:grid; grid-template-columns:repeat(2, minmax(60px, var(--key)));
          grid-auto-rows:var(--key); gap:6px; }
        [data-action=R1] { grid-column:1/3; }
        [data-action=shootk] { background:#d7f977; border-color:#edffaf; color:#172709; }
        [data-action=passk] { background:#a9adff; border-color:#d4d6ff; color:#111633; }
        #stick { left:var(--edge); width:var(--side); height:var(--side); border-radius:50%;
          background:radial-gradient(circle, #34465ed9 0 42%,#1b2739d9 43% 65%,#121b2ad9 66%); }
        #stick svg { display:block; width:100%; height:100%; stroke:#e3edff; fill:none; stroke-width:3; }
        #thumb { position:absolute; inset:30%; border-radius:50%; background:#bbcbe0;
          box-shadow:inset 0 -3px 2px #3c4a5d63, 0 2px 6px #0006; }
        #stick[data-held] #thumb { background:#d7f977; }
        #tools { position:absolute; top:8px; left:var(--edge); display:flex; gap:6px; }
        #tools button { display:grid; place-items:center; width:44px; height:44px; border-radius:50%; }
        #tools svg { width:23px; height:23px; fill:none; stroke:currentColor; stroke-width:1.9; }
        #hide[aria-expanded=false] { color:#d7f977; }
        @media (max-aspect-ratio: 1/1) {
          /* Keep the top and bottom bars clear of the centered 16:9 field. */
          :host { --key:clamp(44px, min(16vw, 15.7vh - 9.4vw - 6px), 60px);
            --side:clamp(90px, min(38vw, 47vh - 29vw), 144px);
            --bottom:max(env(safe-area-inset-bottom), 2.8vh);
            --above:max(6px, 50vh - 28.125vw - 56px); }
          #tools { top:var(--above); }
        }
        @media (max-aspect-ratio:1/1) and (max-height:515px) {
          [data-action=R1] { position:fixed; top:var(--above); right:var(--edge); width:126px; }
        }
        @media (min-aspect-ratio:1/1) and (max-aspect-ratio:21/10) {
          button, #stick { opacity:.8; }
          #tools { flex-direction:column; }
          #actions { gap:4px; }
        }
        @media (max-height:245px) {
          #tools { flex-direction:row; }
          #actions { gap:3px; }
          :host { --bottom:5px; --side:92px; }
        }
      <\/style>
      <div id="tools">
        <button type="button" data-action="pause" aria-label="Pause">
          <svg viewBox="0 0 24 24" stroke-linecap="round"><path stroke-width="4" d="M8 5v14M16 5v14"/></svg>
        </button>
        <button type="button" id="hide" aria-label="Hide controls" aria-expanded="true">
          <svg viewBox="0 0 24 24" stroke-linecap="round"><path d="M6 6h12q3 0 4 10c.3 5-4 3-6 0H8c-2 3-6.3 5-6 0Q3 6 6 6Z M5.5 11h5 M8 8.5v5 M15 12h.1 M18 10h.1"/></svg>
        </button>
      </div>
      <div id="play">
        <div id="stick" role="group" aria-label="Drag to move">
          <svg viewBox="0 0 120 120"><path d="m52 18 8-8 8 8 M102 52l8 8-8 8 M52 102l8 8 8-8 M18 52l-8 8 8 8"/></svg>
          <div id="thumb"></div>
        </div>
        <div id="actions">
          <button type="button" data-action="R1">Sprint</button>
          <button type="button" data-action="thruk">Through</button>
          <button type="button" data-action="chipk" aria-label="Chip pass or slide">Chip</button>
          <button type="button" data-action="passk">Pass</button>
          <button type="button" data-action="shootk">Shoot</button>
        </div>
      </div>`;
    document.body.append(host);
    const stick = root.querySelector("#stick");
    const thumb = root.querySelector("#thumb");
    const play = root.querySelector("#play");
    const hide = root.querySelector("#hide");
    const pressed = new Map();
    let keys = bindings();
    let direction = [];
    let moving;

    function send(action, down) {
      const key = keys[action];
      const code = key === " " ? "Space" : key === "Escape" ? key :
        (/\d/.test(key) ? "Digit" : "Key") + key.toUpperCase();
      const keyCode = key === "Escape" ? 27 : key.toUpperCase().charCodeAt(0);
      canvas.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup",
        { key, code, keyCode, which:keyCode, bubbles:true, cancelable:true }));
    }
    function steer(next) {
      const previous = direction;
      direction = next;
      for (const key of previous) if (!next.includes(key)) send(key, false);
      for (const key of next) if (!previous.includes(key)) send(key, true);
    }
    function move(event) {
      if (moving !== event.pointerId) return;
      const rect = stick.getBoundingClientRect();
      const x = event.clientX - rect.left - rect.width/2;
      const y = event.clientY - rect.top - rect.height/2;
      const radius = Math.hypot(x,y);
      const scale = Math.min(1, rect.width*.30 / (radius || 1));
      thumb.style.transform = "translate(" + x*scale + "px," + y*scale + "px)";
      const next = [];
      if (radius > rect.width*.10) {
        if (Math.abs(x) > radius*.38) next.push(x > 0 ? "rightk" : "leftk");
        if (Math.abs(y) > radius*.38) next.push(y > 0 ? "downk" : "upk");
      }
      steer(next);
    }
    function release(id) {
      const press = pressed.get(id);
      if (!press) return;
      const { button, timer } = press;
      clearTimeout(timer);
      pressed.delete(id);
      button.removeAttribute("data-held");
      if (button === stick) {
        moving = undefined;
        thumb.style.transform = "";
        steer([]);
      } else send(button.dataset.action, false);
    }
    // Godot samples actions once per frame. A quick tap may otherwise go
    // down and up in one frame. Cancellations and direction changes stay instant.
    function finish(id) {
      const press = pressed.get(id);
      if (!press || press.timer) return;
      const remaining = press.until - performance.now();
      if (remaining <= 0 || press.button === stick) release(id);
      else press.timer = setTimeout(() => release(id), remaining);
    }
    function reset() { for (const id of pressed.keys()) release(id); }
    for (const button of [stick, ...root.querySelectorAll("[data-action]")]) {
      button.addEventListener("pointerdown", event => {
        event.preventDefault();
        if (host.hidden || button.hasAttribute("data-held") || event.button !== 0) return;
        button.setPointerCapture(event.pointerId);
        button.setAttribute("data-held","");
        pressed.set(event.pointerId, {button, until:performance.now() + 95});
        canvas.focus({preventScroll:true});
        if (button === stick) {
          moving = event.pointerId;
          move(event);
        } else send(button.dataset.action, true);
      });
      button.addEventListener("pointerup", event => finish(event.pointerId));
      button.addEventListener("pointercancel", event => release(event.pointerId));
      button.addEventListener("lostpointercapture", event => {
        if (!pressed.get(event.pointerId)?.timer) release(event.pointerId);
      });
    }
    stick.addEventListener("pointermove", move);
    hide.addEventListener("pointerdown", event => event.preventDefault());
    hide.addEventListener("click", () => {
      reset();
      canvas.focus({preventScroll:true});
      play.hidden = !play.hidden;
      hide.setAttribute("aria-expanded", String(!play.hidden));
      hide.setAttribute("aria-label", play.hidden ? "Show controls" : "Hide controls");
    });
    host.addEventListener("contextmenu", event => event.preventDefault());
    for (const type of ["blur","pagehide","resize"]) window.addEventListener(type, reset);
    document.addEventListener("visibilitychange", reset);
    // Keep the publisher's callbacks and their original return values intact.
    for (const name of ["gameplayStart", "gameplayStop"]) {
      const original = sdk[name];
      sdk[name] = function (...args) {
        reset();
        host.hidden = name === "gameplayStop";
        if (!host.hidden) keys = bindings();
        return original.apply(this, args);
      };
    }
  }
  document.addEventListener("DOMContentLoaded", install, {once:true});
})();
