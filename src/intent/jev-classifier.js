// Jev sınıflandırıcı adaptörü.
//
// mock-classifier ile AYNI arayüzü uygular: classify(message) →
// { intent, confidence, entities }. Hapı çizen kod hangisinin çalıştığını
// bilmiyor (CLAUDE.md Aşama 4: "arayüz kodunda hiçbir şey değişmemeli").
//
// Bu dosya Jev'i KENDİSİ çağırmaz. Content script'te çalıştığı için:
//   - ağ isteği CORS'a takılırdı,
//   - API anahtarını okuması gerekirdi ki kural 5 bunu yasaklıyor.
// Bu yüzden service worker'a soruyor; gerçek çağrı orada yapılıyor.

import * as mockClassifier from "./mock-classifier.js";

/** Günlük ve hata ayıklama için adaptörü tanıtan ad. */
export const name = "jev";

/**
 * Service worker'a gönderilecek alanları SEÇEREK kopyalar.
 *
 * Spread (...) kullanmıyoruz: message nesnesine ileride gönderen adı gibi bir
 * alan eklenirse spread onu sessizce taşırdı. jev-client.js'teki toJevState
 * ile aynı mantık; iki katman da aynı kapıyı tutuyor (CLAUDE.md kural 4).
 */
function toRequestMessage(message) {
  return {
    text: message?.text ?? "",
    sentAt: message?.sentAt ?? null,
    locale: message?.locale ?? "tr-TR",
  };
}

/**
 * Sonucun kullanılabilir olup olmadığına bakar.
 *
 * Service worker normalde kendi içinde mock'a düşüyor, yani buraya hatalı bir
 * yanıt gelmemesi gerekir. Yine de kontrol ediyoruz: beklenmedik bir yanıtın
 * hapta saçma bir tarih göstermesi yerine mock'a düşmek daha iyi.
 */
function isUsableResponse(response) {
  return Boolean(
    response?.ok &&
      response.result &&
      typeof response.result === "object" &&
      typeof response.result.intent === "string"
  );
}

/**
 * Mesajı service worker üzerinden sınıflandırır.
 *
 * Service worker'a ulaşılamazsa yerel mock'a düşüyor. Bu ikinci katman şu
 * durum için: eklenti güncellendiğinde ya da devre dışı bırakıldığında
 * sayfada kalan content script "Extension context invalidated" hatası alır.
 * O anda hap arayüzünün ölmesi yerine yerelde çalışmaya devam etmesi
 * kullanıcı için daha iyi.
 *
 * @param {{ text: string, sentAt: number, locale?: string }} message
 * @returns {Promise<{ intent: string, confidence: number, entities: object }>}
 */
export async function classify(message) {
  try {
    const response = await chrome.runtime.sendMessage({
      type: "CLASSIFY",
      message: toRequestMessage(message),
    });

    if (isUsableResponse(response)) return response.result;

    console.warn(
      "[Jev] Service worker beklenen sonucu vermedi, yerel mock kullanılıyor:",
      response?.error ?? response
    );
  } catch (error) {
    console.warn(
      "[Jev] Service worker'a ulaşılamadı, yerel mock kullanılıyor:",
      error?.message ?? error
    );
  }

  return mockClassifier.classify(message);
}
