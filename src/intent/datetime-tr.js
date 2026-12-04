// Türkçe tarih/saat çözümleyici.
//
// İşi: "Yarın saat 19:00'da buluşalım mı?" gibi bir metni somut bir ana
// çevirmek. Sınıflandırıcıdan BAĞIMSIZ çalışır:
//   - sınıflandırıcı "bu bir buluşma mı?" sorusunu cevaplar
//   - bu dosya "tam olarak ne zaman?" sorusunu cevaplar
// Bu ayrım bilinçli: Aşama 4'te Jev farklı bir entities şeması döndürse bile
// buradaki çözümleme hiç etkilenmiyor, çünkü girdisi ham metin.
//
// SAAT DİLİMİ — bu dosyanın en kritik noktası:
// Dilim TARAYICIDAN okunuyor (detectTimeZone), yani kullanıcının kendi dilimi.
// Önceden Europe/Istanbul sabitti ve yurt dışına çıkan kullanıcının
// etkinlikleri saat farkı kadar kayıyordu; sabit yalnızca yedek olarak kaldı.
// Takvim hesabı "sivil" (yıl, ay, gün) değerler üzerinde yapılıyor, ana
// çevirirken ofset Intl'den o AN için okunuyor. Hiçbir ofset sabit yazılmadığı
// için yaz saati uygulayan dilimler de (ve Türkiye'de yaz saati geri gelse de)
// doğru çalışıyor.
//
// Dilim fonksiyonlara parametre olarak geçiyor, modül düzeyinde tutulmuyor:
// testler makinenin ayarından bağımsız geçmeli ve çağıran taraf (calendar.js)
// aynı dilimi etkinliğe yazabilmeli. Tüm gün etkinliğinin GÜNÜ dilime bağlı
// olduğu için bu ikinci nokta sessiz bir hata kaynağıydı.
//
// GÖRELİ TARİHLER: "yarın" okunma zamanına göre değil, mesajın GÖNDERİLME
// zamanına göre çözülür (CLAUDE.md veri akışı madde 6).

/**
 * Dilim okunamazsa kullanılan yedek.
 *
 * CLAUDE.md'nin ilk kararı sabit `Europe/Istanbul`du ve bu bilinen bir eksik
 * olarak yazılıydı: yurt dışına çıkan kullanıcının etkinlikleri saat farkı
 * kadar kayıyordu. Dilim artık tarayıcıdan okunuyor; bu sabit yalnızca Intl
 * bir şey döndürmediğinde ya da verilen dilim tanınmadığında devreye giriyor.
 */
export const FALLBACK_TIME_ZONE = "Europe/Istanbul";

/** Saati belirli etkinliklerin varsayılan süresi. */
const DEFAULT_DURATION_MS = 60 * 60 * 1000;

/** Intl beklenmedik bir şey döndürürse kullanılacak ofset (bugünkü değer). */
const FALLBACK_OFFSET = "+03:00";

const MONTH_NAMES = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

/** getUTCDay() ile aynı sıra: 0 = pazar. */
const DAY_LABELS = [
  "Pazar",
  "Pazartesi",
  "Salı",
  "Çarşamba",
  "Perşembe",
  "Cuma",
  "Cumartesi",
];

// --- Saat dilimi yardımcıları -------------------------------------------

/**
 * Tarayıcının (işletim sisteminin) saat dilimi.
 *
 * Content script tarayıcıda çalıştığı için bu, kullanıcının kendi dilimi.
 * Intl bunu her zaman verir ama boş dizge ya da hata ihtimaline karşı
 * yedeğe düşüyoruz: dilimi olmayan bir çözümleme yapamayız.
 */
export function detectTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/**
 * Verilen dilimi doğrular; tanınmıyorsa yedeğe düşer.
 *
 * Neden gerekli: Intl geçersiz bir dilim adına RangeError atıyor. Hapın hiç
 * çıkmaması yerine bilinen bir dilimle devam etmek daha iyi — kullanıcı
 * yanlış bir dilim ayarıyla eklentiyi tamamen kaybetmesin.
 */
function resolveTimeZone(zone) {
  const candidate = zone ?? detectTimeZone();

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate });
    return candidate;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/**
 * Dilim başına Intl biçimlendiricileri — önbellekli.
 *
 * Intl.DateTimeFormat kurmak pahalı ve her mesajda iki kez çağrılıyordu.
 * Önceden modül düzeyinde bir kez kuruluyordu; dilim artık değişken olduğu
 * için önbellek o kazancı koruyor. Pratikte önbellekte tek giriş olur:
 * kullanıcının dilimi.
 */
const formatterCache = new Map();

function formattersFor(timeZone) {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;

  const formatters = {
    civil: new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      // h23: gece yarısı "24" değil "00" olarak gelsin.
      hourCycle: "h23",
    }),
    offset: new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    }),
  };

  formatterCache.set(timeZone, formatters);
  return formatters;
}

const pad2 = (value) => String(value).padStart(2, "0");

/** Bir anın verilen dilimdeki sivil (duvar saati) karşılığı. */
function civilPartsOf(instant, timeZone) {
  const parts = {};
  const { civil } = formattersFor(timeZone);

  for (const { type, value } of civil.formatToParts(new Date(instant))) {
    if (type !== "literal") parts[type] = value;
  }

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** Verilen andaki dilim ofseti, "+03:00" biçiminde. */
function offsetAt(instant, timeZone) {
  const formatted = formattersFor(timeZone).offset.format(new Date(instant));
  const match = formatted.match(/GMT([+-]\d{2}:\d{2})/);

  if (match) return match[1];
  // "GMT" tek başına geldiyse ofset sıfır demektir.
  if (/GMT(?![+-])/.test(formatted)) return "+00:00";

  return FALLBACK_OFFSET;
}

/**
 * Sivil değerleri (kullanıcının duvar saati) bir ana çevirir.
 *
 * İki aşamalı, çünkü ofset tam olarak çevirmek istediğimiz ana bağlı:
 *   1. Duvar saatini UTC sayıp o günün ofsetini okuyoruz (en fazla ~14 saat
 *      şaşar, yani aynı ya da komşu güne denk gelir — ofset için yeterli).
 *   2. Bulduğumuz ofsetle anı kurup o anda geçerli GERÇEK ofseti okuyoruz;
 *      farklıysa yeniden hesaplıyoruz.
 *
 * Böylece yaz saati uygulayan dilimler ve İstanbul'da yaz saati geri gelse
 * bile doğru çalışıyor: hiçbir ofset sabit yazılmıyor.
 */
function toInstant({ year, month, day }, hour = 0, minute = 0, timeZone) {
  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00`;

  const asUtc = Date.parse(`${iso}Z`);
  if (Number.isNaN(asUtc)) return NaN;

  const guessOffset = offsetAt(asUtc, timeZone);
  const provisional = Date.parse(`${iso}${guessOffset}`);
  if (Number.isNaN(provisional)) return NaN;

  const actualOffset = offsetAt(provisional, timeZone);
  if (actualOffset === guessOffset) return provisional;

  return Date.parse(`${iso}${actualOffset}`);
}

/**
 * Sivil tarihe gün ekler.
 *
 * UTC üzerinden hesaplıyoruz: ay sonları ve artık yıllar için Date'in kendi
 * takvim mantığını kullanmak, elle gün sayısı tutmaktan güvenli.
 */
function addDays({ year, month, day }, amount) {
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + amount);

  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/** Sivil tarihin haftanın hangi günü olduğu (0 = pazar). */
function dayOfWeek({ year, month, day }) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** İki sivil tarih arasındaki gün farkı. */
function dayDifference(from, to) {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);

  return Math.round((toUtc - fromUtc) / 86_400_000);
}

// --- Metin yardımcıları --------------------------------------------------

/**
 * İpucunu kelime sınırlarına saygılı bir regex'e çevirir.
 *
 * mock-classifier.js'te neredeyse aynı yardımcı var. Bilerek tekrar ettim:
 * oradan import etmek, çözümleyiciyi Aşama 4'te yerini Jev'e bırakacak bir
 * modüle bağlardı. Beş satırlık tekrar, yanlış bağımlılıktan iyi.
 *
 * \b yerine Unicode lookaround: JavaScript'te \b yalnızca ASCII bilir,
 * "salı" ya da "öğle" gibi kelimelerde yanlış çalışır.
 */
function toWordRegex(hint) {
  const escaped = hint
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");

  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
}

/** Türkçe kurallarıyla küçük harfe çevirir ("YARIN" → "yarın"). */
function normalize(text) {
  return String(text ?? "").toLocaleLowerCase("tr");
}

/**
 * Verilen ipuçlarından metinde EN ÖNCE geçeni bulur.
 *
 * Liste sırası değil konum önemli: "yarın sabah" ifadesinde hangi ipucunun
 * sözlükte önce yazıldığı sonucu değiştirmemeli.
 */
function findEarliest(text, entries) {
  let best = null;

  for (const [key, regex] of entries) {
    const match = text.match(regex);
    if (!match) continue;
    if (best === null || match.index < best.index) {
      best = { key, index: match.index };
    }
  }

  return best;
}

// --- Sözlükler -----------------------------------------------------------

const DAY_NAME_TO_DOW = {
  pazartesi: 1,
  salı: 2,
  çarşamba: 3,
  perşembe: 4,
  cuma: 5,
  cumartesi: 6,
  pazar: 0,
};

const DAY_NAME_ENTRIES = Object.keys(DAY_NAME_TO_DOW).map((name) => [
  name,
  toWordRegex(name),
]);

const NEXT_WEEK_REGEXES = [
  toWordRegex("haftaya"),
  toWordRegex("gelecek hafta"),
  toWordRegex("önümüzdeki hafta"),
];

const TODAY_REGEX = toWordRegex("bugün");
const TOMORROW_REGEX = toWordRegex("yarın");
const DAY_AFTER_TOMORROW_REGEX = toWordRegex("öbür gün");
const WEEKEND_REGEX = toWordRegex("hafta sonu");

/**
 * Gün bölümleri: rakamı nasıl yorumlayacağımızı ve rakam yoksa hangi saati
 * varsayacağımızı belirler.
 *
 * shift(hour): verilen 1-12 arası rakamı 24 saatlik düzene çevirir.
 */
const DAYPARTS = {
  sabah: { defaultHour: 9, shift: (h) => (h === 12 ? 0 : h) },
  "öğleden sonra": { defaultHour: 15, shift: (h) => (h === 12 ? 12 : h + 12) },
  öğlen: { defaultHour: 12, shift: (h) => (h === 12 ? 12 : h + 12) },
  öğle: { defaultHour: 12, shift: (h) => (h === 12 ? 12 : h + 12) },
  akşamüstü: { defaultHour: 17, shift: (h) => (h === 12 ? 12 : h + 12) },
  akşam: { defaultHour: 19, shift: (h) => (h === 12 ? 12 : h + 12) },
  // "gece 11" → 23:00 ama "gece 2" → 02:00.
  gece: { defaultHour: 21, shift: (h) => (h >= 7 && h <= 11 ? h + 12 : h) },
};

const DAYPART_ENTRIES = Object.keys(DAYPARTS).map((name) => [
  name,
  toWordRegex(name),
]);

/** "19:00" ve "20.30". */
const CLOCK_REGEX = /(?<![\p{L}\p{N}])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\p{N}])/u;

/** "saat 7", "saat 15". */
const HOUR_AFTER_SAAT_REGEX = /saat\s*([01]?\d|2[0-3])(?![\p{N}])/u;

/** "7'de", "19'da", "8 te". */
const HOUR_WITH_SUFFIX_REGEX =
  /(?<![\p{L}\p{N}])([01]?\d|2[0-3])\s*['’]?\s*(?:de|da|te|ta)(?![\p{L}])/u;

// --- Açık tarih çözümleme -----------------------------------------------
//
// "5.12'de buluşalım" önceden 05:12 olarak okunuyordu: CLOCK_REGEX noktayı
// saat ayırıcısı sayıyor ve metinde ondan önce bakılan bir tarih biçimi yoktu.
//
// VERİLEN KARAR (yorum tercihi, tersi de savunulabilirdi):
//   - Noktalı/eğik çizgili çift GEÇERLİ bir gün.ay oluşturuyorsa TARİH sayılır
//     ("5.12" → 5 Aralık, "5/12" → 5 Aralık).
//   - Sağ taraf ay olamıyorsa saat okuması sürüyor ("19.00", "20.30", "9.45").
//   - Önünde "saat" ya da bir gün bölümü sözcüğü varsa saat kazanır
//     ("saat 5.12" → 05:12, "sabah 8.10" → 08:10).
// Gerekçe: kimse buluşmayı 05:12'ye kurmuyor, ama ayın 5'i çok yazılıyor.
// Maliyeti: "19.05'te" gibi bir metin 19 Mayıs sanılır. Hap çözümlenen günü
// ve saati YAZDIĞI için kullanıcı tıklamadan önce yanlışı görebiliyor.

/**
 * Ay adı → ay numarası. Diakritiksiz yazımlar da kabul ediliyor.
 *
 * Dışa açık çünkü mock-classifier.js aynı listeyi ipucu taraması için
 * kullanıyor. İki ayrı liste tutmak, birini güncelleyip diğerini unutmaya
 * davetiye olurdu: çözümleyici anladığı halde sınıflandırıcının ipucu
 * saymadığı bir tarih biçimi, hapın sessizce hiç çıkmaması demek.
 */
export const MONTH_NAME_TO_NUMBER = {
  ocak: 1,
  şubat: 2,
  subat: 2,
  mart: 3,
  nisan: 4,
  mayıs: 5,
  mayis: 5,
  haziran: 6,
  temmuz: 7,
  ağustos: 8,
  agustos: 8,
  eylül: 9,
  eylul: 9,
  ekim: 10,
  kasım: 11,
  kasim: 11,
  aralık: 12,
  aralik: 12,
};

/** "5 Aralık", "12 aralik 2026". */
const MONTH_NAME_DATE_REGEX = new RegExp(
  "(?<![\\p{L}\\p{N}])([0-3]?\\d)\\s+(" +
    Object.keys(MONTH_NAME_TO_NUMBER).join("|") +
    ")(?![\\p{L}])(?:\\s+(\\d{4}))?",
  "u"
);

/** "5.12", "5/12", "5.12.2026", "5.12.26". */
const NUMERIC_DATE_REGEX =
  /(?<![\p{L}\p{N}])([0-3]?\d)[.\/]([01]?\d)(?:[.\/](\d{2,4}))?(?![\p{N}])/u;

/**
 * Tarihin ÖNÜNDE saat işareti var mı ("saat 5.12", "sabah 8.10").
 *
 * DAYPARTS'tan türetiliyor: gün bölümü sözcükleri tek yerde dursun.
 */
const TIME_MARKER_BEFORE_REGEX = new RegExp(
  "(?:saat|" +
    // "öğleden sonra" gibi iki sözcüklü bölümlerde araya birden çok boşluk
    // girebiliyor; desende esnek bırakıyoruz.
    Object.keys(DAYPARTS)
      .map((name) => name.replace(/\s+/g, "\\s+"))
      .join("|") +
    ")[\\s'’]*$",
  "u"
);

/** Ayın gün sayısı. Şubat için artık yıl kuralı tam olarak uygulanıyor. */
function daysInMonth(year, month) {
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (month === 2 && (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))) {
    return 29;
  }

  return lengths[month - 1] ?? 0;
}

/** İki haneli yılı 2000'li yıllara taşır. */
function expandYear(raw) {
  const year = Number(raw);
  return year < 100 ? 2000 + year : year;
}

/**
 * Metindeki AÇIK tarihi bulur.
 *
 * @param {string} text normalize edilmiş metin
 * @param {{year:number, month:number, day:number}} sentCivil
 * @returns {{ date: object, span: [number, number] }|null}
 *   span, saat çözümlenirken bu aralığın maskelenmesi için gerekiyor:
 *   maskelenmezse "5/12 saat 19:00" ifadesinde saat olarak 5.12 okunurdu.
 */
function findExplicitDate(text, sentCivil) {
  const byName = text.match(MONTH_NAME_DATE_REGEX);

  if (byName) {
    const day = Number(byName[1]);
    const month = MONTH_NAME_TO_NUMBER[byName[2]];
    const year = byName[3] ? expandYear(byName[3]) : null;
    const built = buildExplicitDate(day, month, year, sentCivil);

    if (built) {
      return { date: built, span: [byName.index, byName.index + byName[0].length] };
    }
    // Ay adı yazılmış ama gün geçersiz ("31 Şubat"): tarih yok, ama o
    // aralıktaki sayıyı saat sanmamak için maskeliyoruz.
    return { date: null, span: [byName.index, byName.index + byName[0].length] };
  }

  const byNumber = text.match(NUMERIC_DATE_REGEX);
  if (!byNumber) return null;

  const day = Number(byNumber[1]);
  const month = Number(byNumber[2]);
  const year = byNumber[3] ? expandYear(byNumber[3]) : null;
  const span = [byNumber.index, byNumber.index + byNumber[0].length];

  // Yıl yazılmamışsa ve önünde saat işareti varsa, kullanıcı saat demek
  // istiyor. Yıl yazılmışsa tartışma yok: bu bir tarih.
  if (year === null && TIME_MARKER_BEFORE_REGEX.test(text.slice(0, byNumber.index))) {
    return null;
  }

  const built = buildExplicitDate(day, month, year, sentCivil);

  if (!built) {
    // Desen tuttu ama takvimde böyle bir gün yok ("31.02"). Saat olarak
    // okunabiliyorsa ("19.00" → ay 00 geçersiz) dokunmuyoruz. Okunamıyorsa
    // aralığı maskeliyoruz: yoksa "31.02'de" ifadesindeki "02'de" çıplak
    // saat kuralına yakalanıp 02:00 olurdu — sessiz ve tamamen yanlış.
    if (couldBeClock(byNumber[1], byNumber[2])) return null;

    return { date: null, span };
  }

  return { date: built, span };
}

/**
 * Çift, saat olarak da okunabilir mi ("19.00" → 19:00)?
 *
 * CLOCK_REGEX ile aynı ölçüt: saat 0-23, dakika İKİ haneli ve 0-59.
 * Dakikanın iki haneli olması şart, çünkü "5.1" hiçbir zaman saat değildir.
 */
function couldBeClock(rawHour, rawMinute) {
  const hour = Number(rawHour);
  const minute = Number(rawMinute);

  return (
    rawMinute.length === 2 && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
  );
}

/**
 * Gün/ay/yıl üçlüsünü sivil tarihe çevirir; geçersizse null.
 *
 * Yıl verilmediyse ve tarih gönderilme gününden ÖNCEYSE gelecek yıla
 * kaydırılıyor: buluşma niyeti geleceğe bakıyor, "5.1" aralık ayında
 * yazıldığında geçen ocağı değil gelecek ocağı anlatıyor.
 */
function buildExplicitDate(day, month, year, sentCivil) {
  if (!(month >= 1 && month <= 12)) return null;
  if (!(day >= 1)) return null;

  const resolvedYear = year ?? sentCivil.year;
  if (day > daysInMonth(resolvedYear, month)) return null;

  const candidate = { year: resolvedYear, month, day };

  if (year === null && dayDifference(sentCivil, candidate) < 0) {
    const nextYear = { year: resolvedYear + 1, month, day };
    if (day > daysInMonth(nextYear.year, month)) return null;

    return nextYear;
  }

  return candidate;
}

/** Tarihin kapladığı aralığı boşlukla doldurur; saat arayan onu görmesin. */
function maskSpan(text, [start, end]) {
  return text.slice(0, start) + " ".repeat(end - start) + text.slice(end);
}

// --- Tarih çözümleme ----------------------------------------------------

/**
 * Metindeki tarih ipucunu sivil bir tarihe çevirir.
 *
 * @returns {{ date: object, shift: "none"|"nextWeekIfPast" }|null}
 *   shift, saat hesaplandıktan SONRA tarihi kaydırma kuralını söyler.
 */
function resolveDate(text, sentCivil) {
  const dayName = findEarliest(text, DAY_NAME_ENTRIES);
  const mentionsNextWeek = NEXT_WEEK_REGEXES.some((regex) => regex.test(text));

  // "haftaya salı" → gelecek haftanın salısı. Türkçede hafta pazartesi başlar.
  if (mentionsNextWeek) {
    if (dayName) {
      const currentIso = dayOfWeek(sentCivil) === 0 ? 7 : dayOfWeek(sentCivil);
      const targetIso =
        DAY_NAME_TO_DOW[dayName.key] === 0 ? 7 : DAY_NAME_TO_DOW[dayName.key];

      const daysToNextMonday = 8 - currentIso;

      return {
        date: addDays(sentCivil, daysToNextMonday + targetIso - 1),
        shift: "none",
      };
    }

    return { date: addDays(sentCivil, 7), shift: "none" };
  }

  if (TODAY_REGEX.test(text)) return { date: sentCivil, shift: "none" };
  if (TOMORROW_REGEX.test(text)) {
    return { date: addDays(sentCivil, 1), shift: "none" };
  }
  if (DAY_AFTER_TOMORROW_REGEX.test(text)) {
    return { date: addDays(sentCivil, 2), shift: "none" };
  }

  if (WEEKEND_REGEX.test(text)) {
    return { date: nextDayOfWeek(sentCivil, 6), shift: "none" };
  }

  if (dayName) {
    // Gün adı tek başına: bu haftadaki ilk denk gelen gün (bugün dahil).
    // Saat geçmişse haftaya kaydırılacak; kararı resolveDateTime veriyor.
    return {
      date: nextDayOfWeek(sentCivil, DAY_NAME_TO_DOW[dayName.key]),
      shift: "nextWeekIfPast",
    };
  }

  return null;
}

/** Verilen günden itibaren (bugün dahil) ilk denk gelen haftanın günü. */
function nextDayOfWeek(fromCivil, targetDow) {
  const delta = (targetDow - dayOfWeek(fromCivil) + 7) % 7;
  return addDays(fromCivil, delta);
}

// --- Saat çözümleme -----------------------------------------------------

/**
 * Metindeki saat ipucunu okur.
 *
 * @returns {{ hour: number, minute: number, ambiguous: boolean }|null}
 *   ambiguous: rakam var ama sabah/akşam belirsiz. Böyle durumlarda hour
 *   henüz SEÇİLMEMİŞTİR; seçimi resolveDateTime yapar çünkü karar tarihe
 *   ve gönderilme zamanına bağlı.
 */
function resolveTime(text) {
  // 1) En belirgin biçim: tam saat. Gün bölümü yazılmış olsa bile buna
  //    güveniyoruz ("sabah 9:05" → 09:05).
  const clock = text.match(CLOCK_REGEX);
  if (clock) {
    return {
      hour: Number(clock[1]),
      minute: Number(clock[2]),
      ambiguous: false,
    };
  }

  const daypart = findEarliest(text, DAYPART_ENTRIES);

  // 2) Yalnızca rakam veren biçimler.
  const bareHourMatch =
    text.match(HOUR_AFTER_SAAT_REGEX) ?? text.match(HOUR_WITH_SUFFIX_REGEX);

  if (bareHourMatch) {
    const rawHour = Number(bareHourMatch[1]);

    // Gün bölümü varsa belirsizlik kalmaz: "akşam 7" kesin 19:00.
    if (daypart) {
      return {
        hour: DAYPARTS[daypart.key].shift(rawHour),
        minute: 0,
        ambiguous: false,
      };
    }

    // 0 ve 12-23 zaten 24 saatlik düzende; belirsizlik yok.
    if (rawHour === 0 || rawHour >= 12) {
      return { hour: rawHour, minute: 0, ambiguous: false };
    }

    // 1-11 arası: sabah mı akşam mı belli değil. Kararı çağıran veriyor.
    return { hour: rawHour, minute: 0, ambiguous: true };
  }

  // 3) Rakam yok, yalnızca gün bölümü: varsayılan saat ama belirsiz.
  if (daypart) {
    return {
      hour: DAYPARTS[daypart.key].defaultHour,
      minute: 0,
      ambiguous: true,
    };
  }

  return null;
}

// --- Genel arayüz --------------------------------------------------------

/**
 * @typedef {Object} ResolvedDateTime
 * @property {number} start          Başlangıç anı (epoch ms)
 * @property {number} end            Bitiş anı (epoch ms)
 * @property {boolean} allDay        Saat bilinmiyor; tüm gün etkinliği
 * @property {boolean} ambiguousHour Saat tahmin edildi (sabah/akşam belirsizdi)
 * @property {string} timeZone      Çözümlemede kullanılan saat dilimi
 * @property {string} dayLabel       "Bugün", "Yarın", "Cuma", "8 Aralık"
 * @property {string|null} timeLabel "19:00" ya da allDay ise null
 */

/**
 * Metindeki buluşma zamanını çözümler.
 *
 * @param {string} text   Mesaj metni
 * @param {number} sentAt Mesajın gönderilme anı (epoch ms)
 * @param {{ timeZone?: string }} [options]
 *   timeZone verilmezse tarayıcının dilimi kullanılıyor. Parametre olarak
 *   açılmasının iki nedeni var: testler makinenin ayarından bağımsız geçmeli
 *   ve çağıran taraf (calendar.js) aynı dilimi etkinliğe yazabilmeli.
 * @returns {ResolvedDateTime|null} Çözümlenemezse null
 */
export function resolveDateTime(text, sentAt, options = {}) {
  if (!Number.isFinite(sentAt)) return null;

  const normalized = normalize(text);
  if (!normalized) return null;

  const timeZone = resolveTimeZone(options.timeZone);
  const sentCivil = civilPartsOf(sentAt, timeZone);

  // Açık tarih önce aranıyor ve bulunursa göreli ifadelerin önüne geçiyor:
  // kullanıcı günü yazdıysa niyeti o. Ayrıca tarihin kapladığı aralık saat
  // aramasından önce maskeleniyor, yoksa "5/12" saat olarak okunurdu.
  const explicit = findExplicitDate(normalized, sentCivil);
  const textForTime = explicit ? maskSpan(normalized, explicit.span) : normalized;

  const dateHint = explicit?.date
    ? { date: explicit.date, shift: "none" }
    : resolveDate(normalized, sentCivil);

  const timeHint = resolveTime(textForTime);

  // Ne tarih ne saat: takvime koyacak bir şey yok.
  if (!dateHint && !timeHint) return null;

  // Saat yok, tarih var → tüm gün etkinliği.
  if (!timeHint) {
    const start = toInstant(dateHint.date, 0, 0, timeZone);
    const end = toInstant(addDays(dateHint.date, 1), 0, 0, timeZone);

    return {
      start,
      end,
      allDay: true,
      ambiguousHour: false,
      timeZone,
      dayLabel: buildDayLabel(sentCivil, dateHint.date),
      timeLabel: null,
    };
  }

  // Tarih yoksa bugünü varsayıyoruz, ama "geçmişse yarına kaydır" kuralıyla.
  const baseDate = dateHint?.date ?? sentCivil;
  const dateWasExplicit = dateHint !== null;

  const chosen = chooseInstant({
    baseDate,
    timeHint,
    sentAt,
    dateWasExplicit,
    shiftRule: dateHint?.shift ?? "tomorrowIfPast",
    timeZone,
  });

  return {
    start: chosen.start,
    end: chosen.start + DEFAULT_DURATION_MS,
    allDay: false,
    ambiguousHour: timeHint.ambiguous,
    timeZone,
    dayLabel: buildDayLabel(sentCivil, chosen.date),
    timeLabel: `${pad2(chosen.hour)}:${pad2(timeHint.minute)}`,
  };
}

/**
 * Saati ve gerekiyorsa tarihi kesinleştirir.
 *
 * Belirsiz saatlerde (1-11 arası, gün bölümü yok) iki farklı kural var ve
 * bu asimetri bilinçli:
 *
 *  - Tarih AÇIKÇA verilmişse ("yarın 7'de") akşam yorumunu seçiyoruz, çünkü
 *    buluşmalar ağırlıklı olarak akşam oluyor ve iki yorum da gelecekte.
 *  - Tarih verilmemişse ("7'de") gönderilme anından sonraki EN YAKIN yorumu
 *    seçiyoruz. Sabah 05:00'te gelen "7'de" mesajı 07:00 demektir; aynı
 *    mesaj 10:00'da gelirse 19:00 demektir.
 *
 * Her iki durumda da ambiguousHour true kalıyor ve hap soru işareti
 * gösteriyor; yani tahmin kullanıcıdan saklanmıyor.
 */
function chooseInstant({
  baseDate,
  timeHint,
  sentAt,
  dateWasExplicit,
  shiftRule,
  timeZone,
}) {
  if (timeHint.ambiguous && timeHint.hour >= 1 && timeHint.hour <= 11) {
    const morning = toInstant(baseDate, timeHint.hour, timeHint.minute, timeZone);
    const evening = toInstant(baseDate, timeHint.hour + 12, timeHint.minute, timeZone);

    if (dateWasExplicit) {
      return { start: evening, hour: timeHint.hour + 12, date: baseDate };
    }

    const upcoming = [
      { start: morning, hour: timeHint.hour },
      { start: evening, hour: timeHint.hour + 12 },
    ]
      .filter((candidate) => candidate.start > sentAt)
      .sort((a, b) => a.start - b.start)[0];

    if (upcoming) return { ...upcoming, date: baseDate };

    // İki yorum da geçmişte: yarının akşamına taşı.
    const tomorrow = addDays(baseDate, 1);
    return {
      start: toInstant(tomorrow, timeHint.hour + 12, timeHint.minute, timeZone),
      hour: timeHint.hour + 12,
      date: tomorrow,
    };
  }

  const start = toInstant(baseDate, timeHint.hour, timeHint.minute, timeZone);

  if (start > sentAt) {
    return { start, hour: timeHint.hour, date: baseDate };
  }

  // Geçmiş bir an çıktı. Ne kadar kaydıracağımız tarihin nasıl verildiğine bağlı.
  if (shiftRule === "nextWeekIfPast") {
    // "salı 09:00" salı sabahı 10:00'da geldiyse: sonraki salı.
    const nextWeek = addDays(baseDate, 7);
    return {
      start: toInstant(nextWeek, timeHint.hour, timeHint.minute, timeZone),
      hour: timeHint.hour,
      date: nextWeek,
    };
  }

  if (shiftRule === "tomorrowIfPast") {
    const tomorrow = addDays(baseDate, 1);
    return {
      start: toInstant(tomorrow, timeHint.hour, timeHint.minute, timeZone),
      hour: timeHint.hour,
      date: tomorrow,
    };
  }

  // Tarih açıkça verilmişti ("bugün 09:00"). Kullanıcının dediğini
  // değiştirmiyoruz; geçmiş bir etkinlik de olsa onun kararı.
  return { start, hour: timeHint.hour, date: baseDate };
}

/**
 * Bir anı verilen dilimin gününe göre "YYYYMMDD" olarak yazar.
 *
 * Neden burada: saat dilimi bilgisi bu dosyada toplanıyor. Tüm gün
 * etkinliklerinde (Google Takvim linki ve .ics) gün, UTC'ye çevrilerek
 * yazılamaz — 00:00 İstanbul, UTC'de önceki günün 21:00'i olduğu için
 * etkinlik bir gün geriye kayardı. Aynı sebeple gün, etkinliği üreten
 * dilimde yazılmak zorunda: 00:30 İstanbul, Londra'da hâlâ önceki gün.
 *
 * @param {number} instant epoch ms
 * @param {string} [timeZone] Verilmezse tarayıcının dilimi
 * @returns {string}
 */
export function formatCivilDate(instant, timeZone) {
  const { year, month, day } = civilPartsOf(instant, resolveTimeZone(timeZone));
  return `${year}${pad2(month)}${pad2(day)}`;
}

/**
 * Gün için insan okunur etiket.
 *
 * Neden 7 günden sonra gün adı yerine tarih: "Salı" dediğimizde kullanıcı
 * hangi salı olduğunu anlamaz. "8 Aralık" belirsizlik bırakmıyor.
 */
function buildDayLabel(sentCivil, targetCivil) {
  const offset = dayDifference(sentCivil, targetCivil);

  if (offset === 0) return "Bugün";
  if (offset === 1) return "Yarın";
  if (offset >= 2 && offset <= 6) return DAY_LABELS[dayOfWeek(targetCivil)];

  return `${targetCivil.day} ${MONTH_NAMES[targetCivil.month - 1]}`;
}
