/* Mario Paint expects a relative SNES mouse, even when played on a touchscreen. */
(() => {
  "use strict";
  window.EJS_onGameStart = () => {
    const emulator = window.EJS_emulator;
    const canvas = emulator?.canvas;
    if (!canvas || !navigator.maxTouchPoints || canvas.dataset.trackpad
        || String(emulator.allSettings?.["controller-port-device-p1"]) !== "2") return;
    canvas.dataset.trackpad = "on";
    canvas.style.touchAction = "none";
    canvas.style.setProperty("pointer-events", "auto", "important");
    // A touch on the pad must not toggle the menu above the drawing area.
    canvas.addEventListener("touchstart", e => e.stopPropagation(), { passive: true });
    let finger = null;
    let timer;
    const mouse = (type, dx = 0, dy = 0) => {
      canvas.dispatchEvent(new PointerEvent(type, {
        pointerType: "touch", pointerId: finger.id, bubbles: true, cancelable: true,
        view: window, clientX: finger.x, clientY: finger.y, movementX: dx, movementY: dy,
        button: 0, buttons: finger.pressed ? 1 : 0
      }));
    };
    function finish() {
      clearTimeout(timer);
      if (finger?.pressed) {
        finger.pressed = false;
        mouse("mouseup");
      }
      finger = null;
    }
    function press() {
      finger.pressed = true;
      mouse("mousedown");
    }
    canvas.addEventListener("pointerdown", e => {
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      e.preventDefault();
      if (finger?.ending) finish();
      if (finger) return;
      canvas.setPointerCapture(e.pointerId);
      const bounds = canvas.getBoundingClientRect();
      finger = {
        id: e.pointerId, x: e.clientX, y: e.clientY, moving: false, pressed: false,
        scale: 256 / Math.max(1, Math.min(bounds.width, bounds.height * 4 / 3)),
        remainderX: 0, remainderY: 0
      };
      timer = setTimeout(press, 300);
    });
    canvas.addEventListener("pointermove", e => {
      if (finger?.id !== e.pointerId || finger.ending) return;
      const dx = e.clientX - finger.x, dy = e.clientY - finger.y;
      if (!finger.moving && !finger.pressed && Math.hypot(dx, dy) < 4) return;
      clearTimeout(timer);
      finger.moving = true;
      finger.x = e.clientX;
      finger.y = e.clientY;
      // Keep fractional deltas so short, precise strokes are not discarded.
      finger.remainderX += dx * finger.scale;
      finger.remainderY += dy * finger.scale;
      const mx = Math.round(finger.remainderX), my = Math.round(finger.remainderY);
      finger.remainderX -= mx;
      finger.remainderY -= my;
      if (mx || my) mouse("mousemove", mx, my);
    });
    canvas.addEventListener("pointerup", e => {
      if (finger?.id !== e.pointerId) return;
      clearTimeout(timer);
      if (finger.moving || finger.pressed) return finish();
      finger.ending = true;
      press();
      timer = setTimeout(finish, 100);
    });
    for (const type of ["pointercancel", "lostpointercapture"]) {
      canvas.addEventListener(type, e => {
        if (finger?.id === e.pointerId && !finger.ending) finish();
      });
    }
    window.addEventListener("blur", finish);
    document.addEventListener("visibilitychange", () => { if (document.hidden) finish(); });
  };
})();
