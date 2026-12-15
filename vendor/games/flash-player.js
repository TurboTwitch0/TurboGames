/* Use the SWF from the launcher and let Ruffle fit its own stage to the player. */
(() => {
  "use strict";
  const ruffle = window.RufflePlayer?.newest?.();
  if (!ruffle || typeof SWF_URL !== "string") {
    document.body.style.color = "white";
    document.body.textContent = "Flash could not start. Use Restart game to try again.";
    return;
  }
  const player = ruffle.createPlayer();
  document.body.append(player);
  // Nested movies, language packs and level data live beside the movie,
  // which can be on a different host from the launcher.
  player.ruffle().load({
    url: SWF_URL,
    base: new URL(".", SWF_URL).href,
    scale: "showAll",
    letterbox: "on"
  });
})();
