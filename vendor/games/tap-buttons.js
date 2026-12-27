(() => {
  "use strict";

  window.bindGameTouchButtons = selector => {
    // Some Chromium versions offset compatibility clicks inside the game frame.
    let pendingTap;
    function staysOnTap(touch, tap) {
      return touch?.identifier === tap.identifier
        && Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) <= 10;
    }
    document.addEventListener('touchstart', event => {
      const button = event.target.closest?.(selector);
      const touch = event.touches[0];
      pendingTap = button && event.touches.length === 1 ? {
        button,
        identifier: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
      } : undefined;
    }, { passive: true });
    document.addEventListener('touchmove', event => {
      if (pendingTap && (event.touches.length !== 1 || !staysOnTap(event.touches[0], pendingTap))) {
        pendingTap = undefined;
      }
    }, { passive: true });
    document.addEventListener('touchcancel', () => { pendingTap = undefined; }, { passive: true });
    document.addEventListener('touchend', event => {
      const tap = pendingTap;
      pendingTap = undefined;
      const touch = event.changedTouches[0];
      if (!tap || event.defaultPrevented || event.touches.length || !event.cancelable || !staysOnTap(touch, tap)) return;
      const button = tap.button;
      if (button.disabled || !button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;

      event.preventDefault();
      button.focus({ preventScroll: true });
      button.click();
    }, { passive: false });
  };
})();
