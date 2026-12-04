// Yerel (mock) niyet sınıflandırıcı.
//
// Jev'e hiç gitmeden, yalnızca anahtar kelimelere bakarak çalışır.
// İki işi var:
//  1) Aşama 1-3 boyunca gerçek sınıflandırıcının yerini tutmak.
//  2) Aşama 4'ten sonra da yedek kalmak: Jev kapalıysa, hata verirse ya da
//     zaman aşımına uğrarsa buraya düşülür (CLAUDE.md veri akışı, madde 4).
//
// Tasarım notu — neden saf fonksiyon:
// Burada DOM, chrome API'si ya da ağ yok. Böylece node --test ile hiçbir
// tarayıcı taklidi (jsdom vb.) gerekmeden test edilebiliyor.

// Ay adı sözlüğü datetime-tr.js'te: tek kaynak. Çözümleyicinin anladığı bir
// tarih biçimini burada ipucu saymamak, hapın sessizce hiç çıkmaması demek
// olurdu (ön filtre de bu dosyadaki tarayıcıları kullanıyor).
import { MONTH_NAME_TO_NUMBER } from "./datetime-tr.js";

/**
 * @typedef {Object} Message
 * @property {string} text     Mesaj metni
 * @property {number} sentAt   Gönderilme zamanı (epoch ms)
 * @property {string} [locale] Örn. "tr-TR"
 */

/**
 * @typedef {Object} Classification
 * @property {"meeting"|"none"} intent
 * @property {number} confidence  0-1 arası
 * @property {{ dateHints: string[], timeHints: string[] }} entities
 */

// --- Puanlama ağırlıkları -------------------------------------------------
//
// Mantık: takvime etkinlik koyabilmek için hem "buluşma niyeti" hem de
// "zaman bilgisi" gerekir. Bu yüzden tek başına hiçbir ipucu 0.7 eşiğini
// geçmiyor; en az ikisinin birlikte bulunması gerekiyor.
//   fiil + saat   = 0.80 → gösterilir
//   fiil + tarih  = 0.75 → gösterilir (saat belirsiz; Aşama 3'te "saat?" uyarısı)
//   tarih + saat  = 0.65 → gösterilmez ("Yarın 19:00'da uçağım kalkıyor")
//   yalnız fiil   = 0.45 → gösterilmez (takvime ne yazacağımızı bilmiyoruz)
const WEIGHT_MEETING_CUE = 0.45;
const WEIGHT_TIME_HINT = 0.35;
const WEIGHT_DATE_HINT = 0.3;

// Mock asla "kesin" demez; kesin karar Jev'in işi.
const MAX_CONFIDENCE = 0.95;

// Bu puanın altında etiketi "none" veriyoruz. Bu, hapın gösterilme eşiği olan
// 0.7'den ayrı bir eşiktir: etiket ile güven skoru farklı şeylerdir.
const MEETING_LABEL_FLOOR = 0.6;

// --- İpucu sözlükleri ----------------------------------------------------

/**
 * Buluşma niyeti bildiren kalıplar.
 *
 * SEÇİM ÖLÇÜTÜ — sözlüğe eklerken buna uy: yalnızca İSTEK ya da SORU kipi.
 * "gidelim", "gidiyo muyuz", "çıkalım mı" bir öneri bildirir; düz haber kipi
 * ("annem gidiyor", "toplantıdan çıktım") bildirmez. Düz kipe açmak, zaman
 * taşıyan hemen her cümleyi buluşma sanmaya götürür ve hap gürültüye dönerdi.
 *
 * Bu sözlük prefilter.js ile PAYLAŞILIYOR, yani buraya eklenen kalıp aynı
 * zamanda gizlilik kapısını da genişletiyor. Bu bilinçli ve zorunlu: ön filtre
 * sınıflandırıcıdan dar olamaz (bkz. prefilter.js'teki tasarım notu ve
 * tests/prefilter.test.js'teki "DEĞİŞMEZ KURAL"). Genişleme yine de dar
 * tutuldu — eklenen kalıpların hepsi gerçekten buluşma önerisi cümleleri.
 *
 * "-iyo" yazımları (gidiyo, gidiyo muyuz) bilerek var: WhatsApp'ta konuşma
 * dili yazılıyor ve saha hatası tam bu biçimde geldi.
 */
const MEETING_CUES = [
  "buluşalım",
  "buluşuruz",
  "buluşsak",
  "buluşmak",
  "buluşayım",
  "buluşabilir",
  "görüşelim",
  "görüşürüz",
  "görüşsek",
  "görüşmek",
  "görüşebilir",
  "uğrarım",
  "uğrasam",
  "uğrayalım",
  "randevu",
  "toplantı",
  "toplantıya",
  "davet",
  "müsait misin",
  "uygun musun",
  "gelebilir misin",
  // Davet kipi: "…-elim / …-alım" (istek) ve "…-iyo muyuz" (soru).
  // 4 Aralık 2026'da gerçek bir mesaj bu boşluğa düştü ve hap çıkmadı.
  "gidelim",
  "gidiyo muyuz",
  "gidiyor muyuz",
  "gidecek miyiz",
  "gelelim",
  "gelsene",
  "çıkalım",
  "yiyelim",
  "içelim",
  "takılalım",
  "oturalım",
  "toplanalım",
];

/** Tarih bildiren kalıplar. Sıra önemsiz; eşleşmeler konuma göre sıralanır. */
const DATE_HINTS = [
  "bugün",
  "yarın",
  "öbür gün",
  "haftaya",
  "gelecek hafta",
  "bu hafta",
  "hafta sonu",
  "pazartesi",
  "salı",
  "çarşamba",
  "perşembe",
  "cuma",
  "cumartesi",
  "pazar",
];

/** Günün bölümünü bildiren, saat yerine geçen kaba ipuçları. */
const DAYPART_HINTS = [
  "sabah",
  "öğleden sonra",
  "öğlen",
  "öğle",
  "akşamüstü",
  "akşam",
  "gece",
];

// --- Yardımcılar ---------------------------------------------------------

/**
 * İpucu metnini, kelime sınırlarına saygılı bir regex'e çevirir.
 *
 * Neden \b kullanmıyoruz: JavaScript'te \b yalnızca ASCII harfleri bilir.
 * "salı" kelimesindeki ı harfi \w sayılmadığı için \b beklendiği gibi
 * çalışmaz. Bu yüzden Unicode kategorileriyle (\p{L}, \p{N}) negatif
 * lookaround kullanıyoruz. Sonuç: "bugün" ipucu "bugünlerde" içinde
 * eşleşmiyor, "pazar" ipucu "pazartesi" içinde eşleşmiyor.
 */
function toWordRegex(hint) {
  const escaped = hint
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu");
}

const MEETING_CUE_REGEXES = MEETING_CUES.map(toWordRegex);
const DATE_HINT_REGEXES = DATE_HINTS.map((hint) => [hint, toWordRegex(hint)]);
const DAYPART_REGEXES = DAYPART_HINTS.map((hint) => [hint, toWordRegex(hint)]);

/**
 * Açık tarih biçimleri: "5.12", "5/12", "5.12.2026".
 *
 * Eşleşmenin gün.ay olarak GEÇERLİ olup olmadığı extractDateHints içinde
 * denetleniyor; "19.00" (ay 00 yok) ve "31.02" (şubatın 31'i yok) tarih
 * sayılmıyor. Böylece saat biçimleri ikinci kez tarih olarak puanlanmıyor.
 */
const NUMERIC_DATE_REGEX =
  /(?<![\p{L}\p{N}])([0-3]?\d)[.\/]([01]?\d)(?:[.\/]\d{2,4})?(?![\p{N}])/gu;

/**
 * "5 Aralık", "12 aralik 2026".
 *
 * Gün sayısı ŞART. Ay adını tek başına ipucu saymak ön filtreyi gereksiz
 * genişletirdi: "ocak", "aralık" ve "ekim" aynı zamanda günlük sözcükler
 * ("ocakta görüşürüz", "iki ev arasındaki aralık dar"). Ön filtre bir
 * gizlilik kapısı olduğu için her yanlış pozitif, cihazdan çıkmaması gereken
 * bir mesajın Jev'e gitmesi anlamına gelir.
 */
const MONTH_NAME_DATE_REGEX = new RegExp(
  "(?<![\\p{L}\\p{N}])([0-3]?\\d)\\s+(" +
    Object.keys(MONTH_NAME_TO_NUMBER).join("|") +
    ")(?![\\p{L}])",
  "gu"
);

/** Ayın gün sayısı — "31.02" gibi takvimde olmayan günleri elemek için. */
const MONTH_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Gün.ay çifti takvimde olabilir mi?
 *
 * Şubat için 29 kabul ediliyor: burada yıl bilgisi yok ve ipucu taramasının
 * işi ayıklamak değil "bu bir tarih olabilir" demek. Artık yıl denetimini
 * datetime-tr.js yapıyor.
 */
function isPlausibleDayMonth(day, month) {
  if (!(month >= 1 && month <= 12)) return false;

  return day >= 1 && day <= MONTH_LENGTHS[month - 1];
}

/** "19:00" ve "20.30" biçimleri. */
const CLOCK_REGEX = /(?<![\p{L}\p{N}])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\p{N}])/gu;

/** "saat 7" biçimi. */
const HOUR_AFTER_SAAT_REGEX = /saat\s*([01]?\d|2[0-3])(?![\p{N}])/gu;

/** "7'de", "19'da", "8 de" biçimleri (bulunma eki ile). */
const HOUR_WITH_SUFFIX_REGEX =
  /(?<![\p{L}\p{N}])([01]?\d|2[0-3])\s*['’]?\s*(?:de|da|te|ta)(?![\p{L}])/gu;

// --- Paylaşılan ipucu sözlüğü -------------------------------------------
//
// Aşağıdaki dört fonksiyon dışa açık çünkü content/prefilter.js de onları
// kullanıyor. Bu bilinçli: ön filtre ile sınıflandırıcının AYNI sözlüğü
// paylaşması, ön filtrenin sınıflandırıcıdan dar kalmasını imkânsız kılıyor.
// İki ayrı liste tutsaydık birini güncelleyip diğerini unutmak, eklentinin
// algılayabileceği mesajları sessizce kaçırması demek olurdu.
// (tests/prefilter.test.js içindeki "DEĞİŞMEZ KURAL" bloğu bunu doğruluyor.)
//
// Bu fonksiyonları daraltmadan önce o testlere bakın.

/**
 * Metni Türkçe kurallarına göre küçük harfe çevirir.
 *
 * toLowerCase() yerine toLocaleLowerCase("tr") şart: varsayılan dönüşüm
 * "I" harfini "i" yapar, oysa Türkçede "YARIN" → "yarın" olmalı.
 */
export function normalizeText(text) {
  return String(text ?? "").toLocaleLowerCase("tr");
}

/** Konuma göre sıralar ve aynı değeri yalnızca bir kez bırakır. */
function dedupeByPosition(matches) {
  const seen = new Set();
  return matches
    .sort((a, b) => a.start - b.start)
    .map((match) => match.value)
    .filter((value) => {
      if (seen.has(value)) return false;
      seen.add(value);
      return true;
    });
}

/**
 * Metindeki aralıkları "sahiplenerek" çakışan eşleşmeleri engelleyen
 * küçük bir yardımcı.
 *
 * Neden gerekli: "saat 19:00" ifadesinde hem "19:00" hem "saat 19" eşleşir.
 * Daha belirgin olan (tam saat) önce sahiplenirse, ikincisi elenir ve aynı
 * bilgi entities içine iki kez girmez.
 */
function createClaimList() {
  const claimed = [];
  const matches = [];

  return {
    matches,
    claim(value, start, end) {
      const overlaps = claimed.some(([from, to]) => start < to && from < end);
      if (overlaps) return;
      claimed.push([start, end]);
      matches.push({ value, start });
    },
  };
}

/** Saat ipuçlarını, metindeki konumlarına göre sıralı ve tekrarsız döndürür. */
export function extractTimeHints(text) {
  const list = createClaimList();

  // 1) En belirgin biçim: tam saat. Nokta ile yazılmışsa iki nokta üst üste
  //    biçimine normalleştiriyoruz; Aşama 3'teki ayrıştırıcının işi kolaylaşsın.
  for (const match of text.matchAll(CLOCK_REGEX)) {
    list.claim(
      `${match[1]}:${match[2]}`,
      match.index,
      match.index + match[0].length
    );
  }

  // 2) Yalnızca saat veren biçimler: "saat 7", "7'de".
  for (const regex of [HOUR_AFTER_SAAT_REGEX, HOUR_WITH_SUFFIX_REGEX]) {
    for (const match of text.matchAll(regex)) {
      list.claim(match[1], match.index, match.index + match[0].length);
    }
  }

  // 3) En kaba biçim: günün bölümü.
  for (const [hint, regex] of DAYPART_REGEXES) {
    for (const match of text.matchAll(regex)) {
      list.claim(hint, match.index, match.index + match[0].length);
    }
  }

  return dedupeByPosition(list.matches);
}

/** Tarih ipuçlarını konum sırasıyla, tekrarsız döndürür. */
export function extractDateHints(text) {
  const list = createClaimList();

  // 1) Açık tarihler önce sahiplenilsin ki "5 aralık" ifadesindeki gün
  //    sayısı başka bir tarayıcıya kapılmasın.
  for (const match of text.matchAll(MONTH_NAME_DATE_REGEX)) {
    const day = Number(match[1]);
    const month = MONTH_NAME_TO_NUMBER[match[2]];

    if (!isPlausibleDayMonth(day, month)) continue;

    list.claim(`${day}.${month}`, match.index, match.index + match[0].length);
  }

  for (const match of text.matchAll(NUMERIC_DATE_REGEX)) {
    const day = Number(match[1]);
    const month = Number(match[2]);

    if (!isPlausibleDayMonth(day, month)) continue;

    list.claim(`${day}.${month}`, match.index, match.index + match[0].length);
  }

  // 2) Göreli ifadeler: "yarın", "cuma", "hafta sonu".
  for (const [hint, regex] of DATE_HINT_REGEXES) {
    for (const match of text.matchAll(regex)) {
      list.claim(hint, match.index, match.index + match[0].length);
    }
  }

  return dedupeByPosition(list.matches);
}

export function hasMeetingCue(text) {
  return MEETING_CUE_REGEXES.some((regex) => {
    // Global regex'ler lastIndex taşır; her çağrıda sıfırlıyoruz.
    regex.lastIndex = 0;
    return regex.test(text);
  });
}

// --- Genel arayüz --------------------------------------------------------

/**
 * Mesajı yerel kurallarla sınıflandırır.
 *
 * @param {Message} message
 * @returns {Classification}
 */
export function classify(message) {
  const text = normalizeText(message?.text);

  const dateHints = extractDateHints(text);
  const timeHints = extractTimeHints(text);
  const meetingCue = hasMeetingCue(text);

  let score = 0;
  if (meetingCue) score += WEIGHT_MEETING_CUE;
  if (timeHints.length > 0) score += WEIGHT_TIME_HINT;
  if (dateHints.length > 0) score += WEIGHT_DATE_HINT;

  // Kayan nokta toplamasını yuvarlıyoruz: 0.45 + 0.35 tam olarak 0.8 vermiyor.
  const confidence = Math.min(MAX_CONFIDENCE, Math.round(score * 100) / 100);
  const intent = confidence >= MEETING_LABEL_FLOOR ? "meeting" : "none";

  // Niyet yoksa varlıkları taşımıyoruz: çağıran taraf yanlışlıkla kullanmasın
  // ve gereksiz veri dolaşmasın.
  if (intent === "none") {
    return {
      intent: "none",
      confidence,
      entities: { dateHints: [], timeHints: [] },
    };
  }

  return { intent, confidence, entities: { dateHints, timeHints } };
}

/** Günlük ve hata ayıklama için sınıflandırıcıyı tanıtan ad. */
export const name = "mock";
