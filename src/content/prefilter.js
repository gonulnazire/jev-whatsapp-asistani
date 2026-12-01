// Yerel ön filtre — GİZLİLİK KAPISI.
//
// CLAUDE.md kural 4: "Jev'e gitmeden önce mesaj yerel bir ön filtreden geçer.
// Tarih, saat ya da buluşma ipucu taşımayan mesajlar cihazdan hiç çıkmaz."
//
// Bu dosya o cümlenin koddaki karşılığı. Gelen her mesaj buradan geçiyor;
// ipucu yoksa işlem burada bitiyor ve mesaj ne service worker'a ne Jev'e
// gidiyor. Sohbetlerin büyük kısmı ("tamam", "görüşürüz canım", bir fotoğraf)
// burada duruyor.
//
// ────────────────────────────────────────────────────────────────────────
//  TASARIM KARARI: Sözlük KOPYALANMIYOR, paylaşılıyor.
//
//  İpucu çıkarıcıları mock-classifier.js'ten import ediliyor. Nedeni bir
//  değişmez kural: ön filtre sınıflandırıcıdan DAHA DAR olamaz. Daha dar
//  olsaydı, eklentinin algılayabileceği bir mesajı sessizce susturur ve bu
//  hatanın fark edilmesi çok zor olurdu — hap "bazen çıkmıyor" gibi görünürdü.
//
//  İki ayrı kelime listesi tutmak, birini güncelleyip diğerini unutmaya
//  davetiye. Aynı kaynağı kullanınca bu imkânsız hale geliyor.
//  tests/prefilter.test.js içindeki "DEĞİŞMEZ KURAL" bloğu bunu doğruluyor.
//
//  mock-classifier'a bağlı olmak sorun değil: CLAUDE.md'ye göre mock,
//  Jev geldikten sonra da yedek olarak kalıyor, yani kalıcı bir modül.
//  Ayrıca buradan kullanılan kısım puanlama POLİTİKASI değil, Türkçe zaman
//  ve buluşma SÖZLÜĞÜ — ikisi farklı şeyler.
// ────────────────────────────────────────────────────────────────────────

import {
  normalizeText,
  extractDateHints,
  extractTimeHints,
  hasMeetingCue,
} from "../intent/mock-classifier.js";

/**
 * @typedef {Object} PrefilterResult
 * @property {boolean} pass    Mesaj işlenmeye devam edecek mi
 * @property {string[]} matched Tutan kategoriler: "date", "time", "cue"
 */

/**
 * Mesajı yerelde süzer.
 *
 * matched yalnızca KATEGORİ adları içeriyor, mesaj metninden hiçbir parça
 * içermiyor. Bunun bir önemi var: bu değer günlüğe (console) yazılıyor ve
 * tanılama arayüzünden okunabiliyor; mesaj içeriğinin oraya düşmemesi gerek.
 *
 * @param {{ text?: string }} [message]
 * @returns {PrefilterResult}
 */
export function prefilter(message) {
  const text = normalizeText(message?.text);

  if (text.length === 0) return { pass: false, matched: [] };

  const matched = [];

  if (extractDateHints(text).length > 0) matched.push("date");
  if (extractTimeHints(text).length > 0) matched.push("time");
  if (hasMeetingCue(text)) matched.push("cue");

  return { pass: matched.length > 0, matched };
}

/**
 * Ön filtrenin kısa hali.
 *
 * @param {{ text?: string }} [message]
 * @returns {boolean}
 */
export function passesPrefilter(message) {
  return prefilter(message).pass;
}
