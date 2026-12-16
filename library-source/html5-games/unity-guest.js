// Two Unity exports share the same optional host API. Never claim an
// authenticated account, purchase or reward. Save only inside this game.
const progressKey = document.currentScript.dataset.save;
const mobile = matchMedia("(pointer: coarse)").matches;
const language = /^ru\b/i.test(navigator.language) ? "ru" : "en";
const environmentData = JSON.stringify({
  language, browserLang: navigator.language || "en",
  deviceType: mobile ? "mobile" : "desktop", isMobile: mobile,
  isDesktop: !mobile, platform: navigator.platform
});

// The export expects a guest profile and optional host callbacks.
// Keep progress in the same isolated save as the game's local settings.
const playerData = JSON.stringify({
  playerAuth: "rejected", playerName: "unauthorized", playerId: "unauthorized",
  playerPhoto: "unknown", payingStatus: "unknown"
});
const paymentsData = "none";
const ysdk = {
  environment: { i18n: { lang: language } },
  features: { LoadingAPI: {
    ready() { document.getElementById("unity-canvas").setAttribute("aria-busy", "false"); }
  } }
};
const cloudSaves = localStorage.getItem(progressKey) || "noData";
function send(method, arg) {
  window.gameInstance?.SendMessage("YandexGame", method, arg);
}
function InitGame() {}
function InitPlayer(reply) { if (reply) send("SetInitializationSDK", playerData); }
function RequestingEnvironmentData(reply) { if (reply) send("SetEnvirData", environmentData); }
function OpenAuthDialog() { InitPlayer(true); }
function SaveCloud(data) { localStorage.setItem(progressKey, data); }
function LoadCloud(reply) {
  const data = localStorage.getItem(progressKey) || "noData";
  if (reply) send("SetLoadSaves", data);
  return Promise.resolve(data);
}
function InitLeaderboard() { return Promise.resolve("noData"); }
function GetLeaderboardScores() {}
function SetLeaderboardScores() {}
function GetPayments() { return Promise.resolve("none"); }
function BuyPayments(id) { send("OnPurchaseFailed", id); }
function ConsumePurchases() {}
function ConsumePurchase() {}
function StaticRBTDeactivate() {}
function StickyAdActivity() {}
function PromptShow() {}
function Review() {}
function PaintRBT() {}
function RewardedShow() { send("ErrorVideo"); }
function FullAdShow() { send("CloseFullAd", "false"); }
