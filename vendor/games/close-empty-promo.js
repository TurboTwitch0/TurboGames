(() => {
  // Let the SDK dismiss a confirmed empty fallback on its next timer tick.
  function closeEmptyPromo(element) {
      const promo = element?.closest("#promo, #promo-new");
      const countdown = promo?.querySelector("#preroll_full_time, #preroll_full_time_new");
      if (countdown) countdown.textContent = "0";
  }

  window.googletag = window.googletag || { cmd: [] };
  window.googletag.cmd.push(function () {
      window.googletag.pubads().addEventListener("slotRenderEnded", function (event) {
          if (event.isEmpty) closeEmptyPromo(document.getElementById(event.slot.getSlotElementId()));
      });
  });
  document.addEventListener("error", function (event) {
      const script = event.target;
      if (!window.googletag.apiReady && script.tagName === "SCRIPT" && /^https:\/\/securepubads\.g\.doubleclick\.net\/tag\/js\/gpt\.js(?:[?#]|$)/.test(script.src)) {
          // jQuery can load the promo script through a separate node in the head.
          const promoScripts = [...document.querySelectorAll("#promo script[src], #promo-new script[src]")]
              .filter(promoScript => promoScript.src === script.src);
          if (promoScripts.length === 1) closeEmptyPromo(promoScripts[0]);
      }
  }, true);
})();
