// Sınıflandırıcı arayüzü (adaptör deseni).
//
// Bu dosya tek bir söz veriyor: çağıran taraf (content script) hangi
// sınıflandırıcının çalıştığını BİLMEZ. Aşama 1-3'te arkada mock var,
// Aşama 4'te Jev takılacak ve buradaki imza değişmeyecek.
//
// Neden ayrı bir arayüz dosyası, neden doğrudan mock'u import etmiyoruz:
// Doğrudan import etseydik Aşama 4'te hapı çizen kodun import satırını ve
// muhtemelen senkron/asenkron akışını değiştirmek gerekirdi. Tek bir yerde
// adaptör tutmak, o değişikliği tek satıra indiriyor.

import * as mockClassifier from "./mock-classifier.js";

/**
 * Hapın gösterilmesi için gereken en düşük güven skoru
 * (CLAUDE.md veri akışı, madde 5).
 *
 * Burada duruyor çünkü bu bir arayüz kararı: hangi sınıflandırıcı çalışıyor
 * olursa olsun eşik aynı.
 */
export const CONFIDENCE_THRESHOLD = 0.7;

/**
 * Bir adaptörün taşıması gereken şekil:
 *   { name: string, classify(message) => Classification | Promise<Classification> }
 *
 * @typedef {Object} ClassifierAdapter
 * @property {string} [name]
 * @property {(message: import("./mock-classifier.js").Message) => any} classify
 */

/** @type {ClassifierAdapter} */
let activeClassifier = mockClassifier;

/**
 * Etkin sınıflandırıcıyı değiştirir.
 *
 * Sözleşmeyi burada doğruluyoruz: bozuk bir adaptör sessizce takılırsa hata
 * çağrı anında, hap gösterilmesi gerektiği sırada ortaya çıkar ve nedenini
 * bulmak zor olur. Erken ve gürültülü başarısızlık tercih ediliyor.
 *
 * @param {ClassifierAdapter} adapter
 */
export function useClassifier(adapter) {
  if (typeof adapter?.classify !== "function") {
    throw new TypeError(
      "Geçersiz sınıflandırıcı: adaptörün classify(message) fonksiyonu olmalı."
    );
  }
  activeClassifier = adapter;
}

/** Etkin sınıflandırıcıyı varsayılana (mock) döndürür. */
export function resetClassifier() {
  activeClassifier = mockClassifier;
}

/** Günlük ve hata ayıklama için etkin sınıflandırıcının adı. */
export function activeClassifierName() {
  return activeClassifier?.name ?? "unknown";
}

/**
 * Mesajı etkin sınıflandırıcıya verir.
 *
 * Neden async: Jev uzak bir API (70-500 ms). Arayüz şimdiden Promise
 * döndürsün ki Aşama 4'te çağıran kodda hiçbir şey değişmesin. Senkron bir
 * adaptör (mock) takıldığında da await sorunsuz çalışır.
 *
 * @param {import("./mock-classifier.js").Message} message
 * @returns {Promise<import("./mock-classifier.js").Classification>}
 */
export async function classify(message) {
  return await activeClassifier.classify(message);
}

/**
 * Sonucun kullanıcıya gösterilmeye değer olup olmadığını söyler.
 *
 * Bu kontrolü tek bir yerde tutmak önemli: eşik mantığı hem content script'e
 * hem (ileride) başka çağıranlara dağılırsa, birinde güncellemeyi unutmak
 * kullanıcıya düşük güvenli hap göstermek demek olur.
 *
 * @param {import("./mock-classifier.js").Classification} [result]
 */
export function isActionable(result) {
  return result?.intent === "meeting" && result.confidence >= CONFIDENCE_THRESHOLD;
}
