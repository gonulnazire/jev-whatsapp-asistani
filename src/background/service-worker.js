// Service worker (arka plan).
//
// Sorumluluğu (CLAUDE.md mimarisi): Jev API çağrısı ve ayarlar.
// Jev çağrısının yalnızca burada yapılmasının iki nedeni var:
//  1) CORS — WhatsApp sayfasından yapılan istek engellenirdi.
//  2) Güvenlik — API anahtarı content script'e ya da WhatsApp sayfasına
//     hiç inmemeli (CLAUDE.md kural 5).
//
// Aşama 0'da yalnızca mesajlaşma kanalı var.

chrome.runtime.onInstalled.addListener((details) => {
  console.log("[Jev] Eklenti kuruldu/güncellendi:", details.reason);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "PING") {
    sendResponse({ type: "PONG", at: new Date().toISOString() });
    // Senkron yanıt verdiğimiz için kanalı açık tutmaya gerek yok.
    return false;
  }

  // Tanımadığımız mesaj tiplerine karışmıyoruz.
  return false;
});
