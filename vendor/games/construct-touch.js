// Only loaded by the exports that need these particular input workarounds.
(() => {
  const mode = document.currentScript.dataset.control;
  if (mode === "fullscreen") {
    // Baby Chicco requests fullscreen on startup without a user gesture and
    // handles fullscreenerror, but doesn't handle the rejected promise.
    const root = document.documentElement;
    const request = root.requestFullscreen;
    if (window.parent !== window && request && navigator.userActivation) {
      root.requestFullscreen = function (...args) {
        const inactive = !navigator.userActivation.isActive;
        const result = request.apply(this, args);
        if (inactive) result.catch(error => {
          if (error.name !== "TypeError" && error.name !== "NotAllowedError") throw error;
        });
        return result;
      };
    }
    return;
  }

  // Only replace a single stationary tap on the canvas. Leave the game's
  // native drags, multi-touch, keyboard and mouse controls alone.
  let start;
  const listen = (name, handler, passive = true) =>
    window.addEventListener(name, handler, { capture: true, passive });
  listen("touchstart", event => {
    start = event.target.tagName === "CANVAS" && event.touches.length === 1
      ? event.touches[0] : null;
  });
  const matches = point => start && point && point.identifier === start.identifier &&
    Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY) <= 10;
  listen("touchcancel", () => { start = null; });
  listen("touchmove", event => {
    if (!matches(event.touches[0])) start = null;
  });
  listen("touchend", event => {
    const point = event.changedTouches[0];
    const tap = matches(point) && !event.touches.length;
    start = null;
    if (!tap) return;
    const { target } = event;
    const init = { bubbles: true, cancelable: true };
    if (mode === "intro") {
      // Super Oliver World's touch menu works after the Enter-only intro.
      const runtime = window.c3_runtimeInterface?._localRuntime;
      if (runtime?.GetCurrentLayout()?.GetName() !== "loading") return;
      event.preventDefault();
      const key = { ...init, key: "Enter", code: "Enter", keyCode: 13, which: 13 };
      target.dispatchEvent(new KeyboardEvent("keydown", key));
      target.dispatchEvent(new KeyboardEvent("keyup", key));
    } else if (mode === "mouse" && window.PointerEvent) {
      // Shot Out 4 only accepts mouse pointers for fighter/arena selection.
      event.preventDefault();
      for (const type of ["pointermove", "pointerdown", "pointerup"]) {
        target.dispatchEvent(new PointerEvent(type, {
          ...init, clientX: point.clientX, clientY: point.clientY,
          pointerType: "mouse", pointerId: 1, isPrimary: true,
          button: type === "pointermove" ? -1 : 0, buttons: type === "pointerdown" ? 1 : 0
        }));
      }
    }
  }, false);
})();
