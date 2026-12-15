/* Only loaded by the touch player for arcade and FBNeo games. */
(() => {
  "use strict";
  // Pac-Man and Donkey Kong miss a coin or Start tap when the emulator
  // sends the press and release in the same frame. Only extend short taps.
  function keepShortTaps(button) {
    let down = false;
    let start;
    let timer;
    function finish() {
      clearTimeout(timer);
      if (!down) return;
      down = false;
      // Let the emulator's own release handler clear the mapped input,
      // including the pressed state. Movement and action buttons are untouched.
      button.dispatchEvent(new Event("touchend", { cancelable: true }));
    }
    button.addEventListener("touchstart", () => {
      clearTimeout(timer);
      down = true;
      start = performance.now();
    }, { capture: true, passive: true });
    button.addEventListener("touchend", event => {
      if (!down) return;
      const remaining = 100 - (performance.now() - start);
      if (remaining <= 0) { down = false; return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      timer = setTimeout(finish, remaining);
    }, { capture: true, passive: false });
    button.addEventListener("touchcancel", () => {
      clearTimeout(timer);
      down = false;
    }, true);
    window.addEventListener("blur", finish);
    document.addEventListener("visibilitychange", () => { if (document.hidden) finish(); });
  }
  window.EJS_onGameStart = () => requestAnimationFrame(() => {
    const keys = document.querySelector(".ejs_virtualGamepad_bottom");
    if (!keys || keys.children.length !== 4 || keys.classList.contains("cabinet-keys")) return;
    const [start, select] = keys.children;
    // Legacy buttons have only a shared class. Newer builds label each key.
    if (!(start.classList.contains("b_start") && select.classList.contains("b_select"))
        && !(start.textContent === "Start" && select.textContent === "Select")) return;
    keepShortTaps(start);
    keepShortTaps(select);
    keys.classList.add("cabinet-keys");
    if (keys.offsetWidth) window.EJS_emulator?.menu?.close?.();
  });
})();
