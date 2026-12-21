/* One display placement per page load; games never depend on an ad loading. */
(() => {
  "use strict";
  const config = window.TURBO_ADS_CONFIG;
  const placement = document.querySelector("#catalog-ad");
  const connection = navigator.connection;
  // Google Sites is a separate publisher context. Only serve on the approved
  // top-level site, never inside its embed or an unapproved iframe.
  if (!placement || !config?.enabled || window.self !== window.top ||
      new URLSearchParams(location.search).get("embed") === "1") return;
  if (!/^ca-pub-\d{16}$/.test(config.publisherId) || !/^\d+$/.test(config.slotId)) return;
  // Data Saver visitors keep the page light; the placement stays hidden.
  if (connection?.saveData) return;
  let loaded = false;
  function loadAd() {
    if (loaded) return;
    loaded = true;
    const ad = document.createElement("ins");
    ad.className = "adsbygoogle";
    ad.style.display = "block";
    ad.dataset.adClient = config.publisherId;
    ad.dataset.adSlot = config.slotId;
    ad.dataset.adFormat = "auto";
    ad.dataset.fullWidthResponsive = "true";
    placement.append(ad);
    placement.hidden = false;
    const observer = new MutationObserver(() => {
      if (ad.dataset.adStatus === "unfilled") {
        placement.hidden = true;
        observer.disconnect();
      }
    });
    observer.observe(ad, { attributes: true, attributeFilter: ["data-ad-status"] });
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(config.publisherId);
    script.onload = () => {
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); }
      catch { placement.hidden = true; observer.disconnect(); }
    };
    script.onerror = () => { placement.hidden = true; observer.disconnect(); };
    document.head.append(script);
  }
  // Wait until the catalog area is near the viewport so the ad script never
  // competes with the first screen, styles or cover art.
  if (typeof IntersectionObserver === "function") {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      loadAd();
    }, { rootMargin: "250px 0px" });
    observer.observe(placement);
  } else {
    if (document.readyState === "complete") loadAd();
    else window.addEventListener("load", loadAd, { once: true });
  }
})();
