// "Takvime Ekle" eylemi.
//
// İki yol sunuyor (CLAUDE.md):
//   1. Varsayılan: Google Takvim şablon linki — yeni sekmede açılır, kullanıcı
//      etkinliği görüp kaydeder. OAuth ve Calendar API YOK, yalnızca bir URL.
//   2. Yedek: .ics dosyası indirme — Google kullanmayanlar için ve sekme
//      açılamadığında.
//
// GİZLİLİK: Mesaj metni ne URL'ye ne .ics dosyasına giriyor. Etkinlik başlığı
// kısa ve nötr ("Buluşma: Kadıköy"), açıklama alanı sabit bir not. Mesajın
// tamamını URL'ye koymak onu tarayıcı geçmişine ve (kaydedilirse) Google'a
// taşırdı (CLAUDE.md kural 4 ve veri akışı madde 8).

import { resolveDateTime, formatCivilDate } from "../intent/datetime-tr.js";

const GOOGLE_CALENDAR_ENDPOINT = "https://calendar.google.com/calendar/render";

/** Etkinliğin açıklama alanı. Bilerek sabit: mesaj metni buraya girmiyor. */
const DETAILS_NOTE =
  "Jev WhatsApp eklentisi tarafından bir sohbetteki zaman önerisinden oluşturuldu.";

/** Yer bulunamadığında kullanılan yalın başlık. */
const DEFAULT_TITLE = "Buluşma";

/** Yer adı için en az bu kadar harf: "Ev" gibi kısa yanlış eşleşmeleri keser. */
const MIN_PLACE_LENGTH = 3;

/**
 * Büyük harfle başlayan bir kelime + bulunma eki.
 *
 * Türkçede özel adlara bulunma eki kesme işaretiyle eklenir ("Kadıköy'de"),
 * ama herkes kurallı yazmıyor ("Beşiktaşta"). İkisini de kabul ediyoruz.
 */
const PLACE_REGEX =
  /(?<![\p{L}\p{N}])(\p{Lu}\p{L}+?)['’]?(?:de|da|te|ta)(?![\p{L}])/gu;

/**
 * Yer sanılmaması gereken kelimeler.
 *
 * Hepsi büyük harfle başlayıp bulunma eki alabiliyor: "Salı'da", "Aralık'ta",
 * "Akşamda". Bunlar zaman ifadesi, yer değil.
 */
const NOT_A_PLACE = new Set([
  "pazartesi",
  "salı",
  "çarşamba",
  "perşembe",
  "cuma",
  "cumartesi",
  "pazar",
  "ocak",
  "şubat",
  "mart",
  "nisan",
  "mayıs",
  "haziran",
  "temmuz",
  "ağustos",
  "eylül",
  "ekim",
  "kasım",
  "aralık",
  "bugün",
  "yarın",
  "sabah",
  "öğle",
  "öğlen",
  "akşam",
  "gece",
  "hafta",
  "haftaya",
  "saat",
  "buluşma",
]);

// --- Metinden etkinlik kurma --------------------------------------------

/**
 * Mesajdan buluşma yerini tahmin eder.
 *
 * Sezgisel bir yöntem ve yanlış pozitif üretebilir ("Okulda" → "Okul").
 * Bunu kabul ediyorum çünkü bedeli düşük: kullanıcı Google Takvim sayfasını
 * KAYDETMEDEN önce görüyor ve yanlışsa düzeltiyor. Karşılığında CLAUDE.md'nin
 * istediği "Buluşma: Kadıköy" gibi anlamlı bir başlık çıkıyor.
 *
 * Konum EYLEMİ (haritada açma) hâlâ ertelenmiş durumda; bu yalnızca başlık
 * ve takvim alanı için.
 *
 * @param {string} [text]
 * @returns {string|null}
 */
export function extractPlace(text) {
  if (typeof text !== "string" || text.length === 0) return null;

  // Global regex; lastIndex taşımaması için her çağrıda yenisini kuruyoruz.
  const regex = new RegExp(PLACE_REGEX.source, PLACE_REGEX.flags);

  for (const match of text.matchAll(regex)) {
    const candidate = match[1];

    if (candidate.length < MIN_PLACE_LENGTH) continue;
    if (NOT_A_PLACE.has(candidate.toLocaleLowerCase("tr"))) continue;

    return candidate;
  }

  return null;
}

/**
 * Kısa ve nötr etkinlik başlığı üretir.
 *
 * CLAUDE.md veri akışı madde 8: başlık mesajın tamamı DEĞİL.
 *
 * @param {string} [text]
 * @returns {string}
 */
export function buildEventTitle(text) {
  const place = extractPlace(text);
  return place ? `${DEFAULT_TITLE}: ${place}` : DEFAULT_TITLE;
}

/**
 * @typedef {Object} CalendarEvent
 * @property {string} title
 * @property {string|null} location
 * @property {number} start
 * @property {number} end
 * @property {boolean} allDay
 * @property {boolean} ambiguousHour
 * @property {string} dayLabel
 * @property {string|null} timeLabel
 * @property {string} timeZone   Çözümlemede kullanılan dilim; etkinlikle taşınıyor
 */

/**
 * Mesaj metninden takvim etkinliği kurar.
 *
 * Saat dilimi etkinliğin İÇİNDE taşınıyor. Nedeni: tüm gün etkinliklerinde
 * gün, etkinliği üreten dilimde yazılmak zorunda. Dilimi link/dosya üretirken
 * yeniden algılasaydık, kullanıcı o arada dilim değiştirirse (ya da test
 * farklı bir dilim verirse) hapın gösterdiği gün ile takvime yazılan gün
 * ayrışabilirdi.
 *
 * @param {{ text: string, sentAt: number, timeZone?: string }} message
 *   timeZone verilmezse tarayıcının dilimi kullanılıyor.
 * @returns {CalendarEvent|null} Zaman çözümlenemezse null
 */
export function buildEvent({ text, sentAt, timeZone }) {
  const resolved = resolveDateTime(text, sentAt, { timeZone });
  if (!resolved) return null;

  return {
    title: buildEventTitle(text),
    location: extractPlace(text),
    start: resolved.start,
    end: resolved.end,
    allDay: resolved.allDay,
    ambiguousHour: resolved.ambiguousHour,
    dayLabel: resolved.dayLabel,
    timeLabel: resolved.timeLabel,
    timeZone: resolved.timeZone,
  };
}

// --- Biçimlendirme -------------------------------------------------------

/** Anı "20261202T160000Z" biçiminde yazar. */
function formatUtcStamp(instant) {
  return new Date(instant)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** Google Takvim'in beklediği tarih aralığı. */
function formatDateRange(event) {
  if (event.allDay) {
    // Tüm gün: yalnızca tarih, bitiş hariç tutmalı (Google böyle istiyor).
    return (
      `${formatCivilDate(event.start, event.timeZone)}` +
      `/${formatCivilDate(event.end, event.timeZone)}`
    );
  }

  return `${formatUtcStamp(event.start)}/${formatUtcStamp(event.end)}`;
}

/**
 * Google Takvim şablon linkini kurar.
 *
 * @param {CalendarEvent} event
 * @returns {string}
 */
export function buildGoogleCalendarUrl(event) {
  const url = new URL(GOOGLE_CALENDAR_ENDPOINT);

  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", event.title);
  url.searchParams.set("dates", formatDateRange(event));
  url.searchParams.set("details", DETAILS_NOTE);

  if (event.location) url.searchParams.set("location", event.location);

  return url.toString();
}

/**
 * RFC 5545 TEXT alanı kaçırma.
 *
 * Sıra önemli: ters eğik çizgi ilk sırada olmalı, yoksa sonradan eklenen
 * kaçış karakterlerini de kaçırırdık.
 */
function escapeIcsText(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/**
 * RFC 5545 satır katlaması: fiziksel satır 75 OKTETİ geçemez.
 *
 * Üç ayrıntı, üçü de bir kez yanlış yapılırsa dosyayı bozuyor:
 *
 * 1. Ölçü karakter değil OKTET. Türkçe harfler UTF-8'de 2 bayt, yani
 *    karakter saymak 75'i aşan satırlar üretirdi.
 * 2. Çok baytlı bir harfin ORTASINDAN bölünemez. Bu yüzden dizgeyi kod
 *    noktalarına göre geziyoruz (for...of), bayt bayt değil.
 * 3. Devam satırları tek boşlukla başlıyor ve o boşluk da 75'e dahil, bu
 *    yüzden ilk satır 75, sonrakiler 74 oktet alıyor.
 *
 * Katlama bir kaçış dizisinin ortasına düşebilir; RFC'ye göre sorun değil,
 * çünkü okuyucu önce katlamayı açıp sonra ayrıştırıyor.
 *
 * @param {string} line Tek bir mantıksal satır
 * @returns {string} Gerekiyorsa CRLF + boşlukla katlanmış hali
 */
function foldIcsLine(line) {
  const encoder = new TextEncoder();
  const limit = 75;

  if (encoder.encode(line).length <= limit) return line;

  const parts = [];
  let current = "";
  let octets = 0;
  let budget = limit;

  for (const character of line) {
    const size = encoder.encode(character).length;

    if (octets + size > budget) {
      parts.push(current);
      current = "";
      octets = 0;
      // Devam satırının başındaki boşluk da 75'e sayılıyor.
      budget = limit - 1;
    }

    current += character;
    octets += size;
  }

  parts.push(current);

  return parts.join("\r\n ");
}

/**
 * .ics dosya içeriğini üretir.
 *
 * uid ve now parametre olarak alınıyor; böylece test edilebilir oluyor ve
 * üretim koduna test amaçlı bir kanca açmak gerekmiyor.
 *
 * Satırlar RFC 5545'in istediği gibi 75 oktette katlanıyor (foldIcsLine).
 * Daha önce katlanmıyordu: yaygın uygulamalar uzun satırları kabul ettiği için
 * bir arıza görülmemişti, ama DESCRIPTION alanı tek başına 75 okteti aştığı
 * için üretilen HER dosya standart dışıydı.
 *
 * @param {CalendarEvent} event
 * @param {{ uid?: string, now?: number }} [options]
 * @returns {string}
 */
export function buildIcsContent(event, options = {}) {
  const uid = options.uid ?? `jev-${event.start}-${Math.random().toString(36).slice(2, 10)}@jev.local`;
  const now = options.now ?? Date.now();

  const dateLines = event.allDay
    ? [
        `DTSTART;VALUE=DATE:${formatCivilDate(event.start, event.timeZone)}`,
        `DTEND;VALUE=DATE:${formatCivilDate(event.end, event.timeZone)}`,
      ]
    : [
        `DTSTART:${formatUtcStamp(event.start)}`,
        `DTEND:${formatUtcStamp(event.end)}`,
      ];

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Jev//WhatsApp Bulusma Asistani//TR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatUtcStamp(now)}`,
    ...dateLines,
    `SUMMARY:${escapeIcsText(event.title)}`,
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    `DESCRIPTION:${escapeIcsText(DETAILS_NOTE)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  // RFC 5545 satır sonu olarak CRLF şart; bazı uygulamalar LF'li dosyayı
  // reddediyor. Katlama satır başına uygulanıyor: her mantıksal satır kendi
  // içinde bölünüyor, araya giren CRLF'ler zarfı bozmuyor.
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

// --- Tarayıcı eylemleri (elle doğrulanıyor) ------------------------------

/**
 * Google Takvim sayfasını yeni sekmede açar.
 *
 * Açılamazsa (açılır pencere engelliyse) .ics yedeğine düşüyor.
 *
 * @param {CalendarEvent} event
 * @returns {"google"|"ics"} Hangi yolun kullanıldığı
 */
export function openInGoogleCalendar(event) {
  const url = buildGoogleCalendarUrl(event);

  // DİKKAT — "noopener" bilerek VERİLMİYOR.
  //
  // HTML standardı: noopener verildiğinde window.open HER ZAMAN null döner.
  // Önceden noopener veriyorduk ve bu null'ı "açılamadı" sanıp .ics yedeğine
  // düşüyorduk; sonuç olarak sekme açılıyor VE kullanıcının istemediği bir
  // dosya iniyordu. Gerçek tarayıcıda tam olarak bu görüldü.
  //
  // Bedeli: açılan sekme window.opener ile bu sayfaya referans tutabiliyor.
  // Burada kabul edilebilir, çünkü adresi biz kuruyoruz ve hedef sabit:
  // calendar.google.com. noopener'ın koruduğu senaryo (güvenilmeyen bir
  // siteyi açmak) burada yok.
  const opened = window.open(url, "_blank");

  if (opened) return "google";

  console.warn("[Jev] Sekme açılamadı (açılır pencere engeli?); .ics indiriliyor.");
  downloadIcs(event);
  return "ics";
}

/**
 * .ics dosyasını indirir.
 *
 * Bağlantı düğümü DOM'a HİÇ eklenmiyor: Chrome ayrık bir <a> üzerinde de
 * click() ile indirmeyi başlatıyor. Böylece WhatsApp'ın DOM'una geçici bile
 * olsa dokunmuyoruz (CLAUDE.md kural 1).
 *
 * @param {CalendarEvent} event
 */
export function downloadIcs(event) {
  const content = buildIcsContent(event);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "bulusma.ics";
  link.click();

  // Bellek sızıntısını önlemek için nesne URL'sini serbest bırakıyoruz.
  // İndirme başlaması için bir tur beklemek gerekiyor.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
