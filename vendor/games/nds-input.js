/* The browser builds of the DS cores read the stylus from mouse coordinates.
   Keep this bridge in the DS player only, after the core loads its settings. */
(() => {
  "use strict";
  function bindStylus(canvas) {
    let active = null;
    let pending;
    canvas.style.touchAction = "none";

    const mouse = (type, point, buttons) => {
      // Keep the touch pointer type. Sending an ordinary mousemove opens
      // the emulator's floating menu in the middle of a drag on phones.
      canvas.dispatchEvent(new PointerEvent(type, {
        pointerType: "touch", pointerId: point.pointerId,
        view: window, bubbles: true, cancelable: true, button: 0, buttons,
        clientX: point.clientX, clientY: point.clientY
      }));
    };
    function release() {
      clearTimeout(pending);
      if (active) mouse("mouseup", active.point, 0);
      active = null;
    }
    canvas.addEventListener("pointerdown", event => {
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
      event.preventDefault();
      if (active?.ending) release();
      if (active) return;
      active = { id: event.pointerId, point: event, start: performance.now() };
      canvas.setPointerCapture(event.pointerId);
      mouse("mousemove", event, 0);
      mouse("mousedown", event, 1);
    });
    canvas.addEventListener("pointermove", event => {
      if (event.pointerId !== active?.id || active.ending) return;
      active.point = event;
      mouse("mousemove", event, 1);
    });
    canvas.addEventListener("pointerup", event => {
      if (event.pointerId !== active?.id) return;
      active.point = event;
      active.ending = true;
      // A real tap can begin and end between two emulator frames.
      const remaining = 80 - (performance.now() - active.start);
      if (remaining > 0) pending = setTimeout(release, remaining);
      else release();
    });
    for (const type of ["pointercancel", "lostpointercapture"]) {
      canvas.addEventListener(type, event => {
        if (event.pointerId === active?.id && !active.ending) release();
      });
    }
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
  }

  function addGamepadButton(emulator, pad) {
    // A keyboard, puzzle or map may need every pixel of the lower screen.
    // Use the emulator's own setting so the choice survives a restart.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ds-gamepad";
    button.innerHTML = '<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M8 5h8a5 5 0 0 1 5 4l1 7a2.6 2.6 0 0 1-4.4 2.2L15 15H9l-2.6 3.2A2.6 2.6 0 0 1 2 16l1-7a5 5 0 0 1 5-4Z"/><path d="M6 10h4m-2-2v4m7-1h.1m2.8-2h.1"/></svg>';
    const visible = () => pad.style.display !== "none";
    const update = () => {
      button.title = visible() ? "Hide gamepad" : "Show gamepad";
      button.setAttribute("aria-label", button.title);
      button.classList.toggle("is-on", visible());
    };
    update();
    new MutationObserver(update).observe(pad, { attributes: true, attributeFilter: ["style"] });
    // The emulator normally opens its menu when a touch bubbles up from
    // the player. Keep the button under the finger until click is delivered.
    button.addEventListener("touchstart", event => event.stopPropagation(), { passive: true });
    button.addEventListener("click", event => {
      event.stopPropagation();
      emulator.changeSettingOption("virtual-gamepad", visible() ? "disabled" : "enabled");
      emulator.canvas.focus({ preventScroll: true });
    });
    pad.parentElement.append(button);
  }

  window.EJS_onGameStart = () => {
    const emulator = window.EJS_emulator;
    const canvas = emulator?.canvas;
    if (!canvas || canvas.dataset.dsInput) return;
    // Explicit joystick or relative-mouse preferences still take precedence.
    const options = emulator.gameManager?.getCoreOptions?.() || "";
    if (!/^(?:melonds_touch_mode|desmume_pointer_type)\|touch;/im.test(options)) return;
    canvas.dataset.dsInput = "true";
    emulator.enableMouseLock = false;
    const style = document.createElement("style");
    style.textContent = `
      /* Let taps outside controls reach the bottom row of the lower screen. */
      .ejs_parent .ejs_menu_bar, .ejs_parent .ejs_menu_bar_spacer { pointer-events: none }
      .ejs_menu_bar:not(.ejs_menu_bar_hidden)>button,
      .ejs_menu_bar:not(.ejs_menu_bar_hidden)>div { pointer-events: auto }
      .ejs_parent .ds-gamepad {
        position: absolute; z-index: 3; right: 46px; top: 3px; display: grid; place-items: center;
        width: 44px; height: 42px; margin: 0; padding: 0; cursor: pointer;
        border: 1px solid #ffffff52; border-radius: 10px; background: #101525c9;
        color: #fff; touch-action: manipulation;
      }
      .ejs_parent .ds-gamepad.is-on { color: #d5ff70; border-color: #d5ff7099 }
      .ejs_parent .ds-gamepad:focus-visible { outline: 2px solid #fff; outline-offset: 1px }
      .ds-gamepad svg { pointer-events: none }
      .ejs_canvas[data-ds-input].ejs-canvas-no-pointer { pointer-events: auto }
    `;
    document.head.append(style);
    bindStylus(canvas);
    const pad = emulator.virtualGamepad;
    if (navigator.maxTouchPoints && pad?.parentElement && emulator.changeSettingOption) {
      addGamepadButton(emulator, pad);
    }
  };
})();
