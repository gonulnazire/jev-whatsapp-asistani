// Content script giriş noktası.
//
// Sorumluluğu (CLAUDE.md mimarisi): WhatsApp DOM'unu izlemek, gelen mesajı
// okumak, yerel ön filtreyi çalıştırmak ve hap çubuğunu çizmek.
// Aşama 0'da henüz hiçbiri yok; yalnızca yüklendiğini doğruluyoruz.

const VERSION = "0.1.0";

export async function start() {
  console.log(
    `[Jev] Content script yüklendi (v${VERSION}). Aşama 0: iskelet hazır.`
  );

  // Aşama 0'ın elle doğrulanabilmesi için: service worker ile mesajlaşma
  // kanalının gerçekten çalıştığını kontrol ediyoruz. Bu kanal Aşama 4'te
  // Jev çağrısının tek geçiş yolu olacak, bu yüzden en baştan test ediyoruz.
  try {
    const response = await chrome.runtime.sendMessage({ type: "PING" });
    console.log("[Jev] Service worker yanıtı:", response);
  } catch (error) {
    console.error("[Jev] Service worker'a ulaşılamadı:", error);
  }
}
