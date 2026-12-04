// Türkçe tarih/saat çözümleyici testleri.
//
// Beklentilerin hepsi açık ofsetli ISO metinleriyle yazıldı
// ("2026-12-02T19:00:00+03:00"). Nedeni: testler makinenin saat diliminden
// BAĞIMSIZ geçmeli. Çözümleyici yerel Date aritmetiği kullansaydı bu testler
// yalnızca UTC+3'te geçerdi.
//
// Referans an: 1 Aralık 2026, SALI, 10:00 (İstanbul).

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  resolveDateTime,
  formatCivilDate,
  detectTimeZone,
  FALLBACK_TIME_ZONE,
} from "../src/intent/datetime-tr.js";

/** Salı, 1 Aralık 2026, 10:00 İstanbul. */
const SENT_AT = Date.parse("2026-12-01T10:00:00+03:00");

/**
 * Testlerin saat dilimi BİLEREK sabit.
 *
 * Çözümleyici artık tarayıcının saat dilimini kullanıyor; dilimi burada açıkça
 * vermesek testler çalıştıkları makinenin ayarına göre geçip kalırdı. Dilimin
 * gerçekten dışarıdan geldiğini "saat dilimi" bölümü ayrıca doğruluyor.
 */
const ZONE = "Europe/Istanbul";

/** Beklenen anı okunur biçimde yazmak için. */
const at = (iso) => Date.parse(iso);

/** Kısayol: metni referans anına göre, sabit dilimle çözümler. */
const resolve = (text, sentAt = SENT_AT, timeZone = ZONE) =>
  resolveDateTime(text, sentAt, { timeZone });

describe("göreli gün ifadeleri", () => {
  test("bugün", () => {
    const result = resolve("Bugün 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
    assert.equal(result.dayLabel, "Bugün");
  });

  test("yarın", () => {
    const result = resolve("Yarın saat 19:00'da Kadıköy'de buluşalım mı?");

    assert.equal(result.start, at("2026-12-02T19:00:00+03:00"));
    assert.equal(result.dayLabel, "Yarın");
    assert.equal(result.timeLabel, "19:00");
  });

  test("öbür gün", () => {
    const result = resolve("Öbür gün 14:00'te görüşelim");

    assert.equal(result.start, at("2026-12-03T14:00:00+03:00"));
  });

  test("göreli gün, OKUNMA değil GÖNDERİLME zamanına göre çözülür", () => {
    // Mesaj dün gönderilmiş, biz bugün okuyoruz. "Yarın" mesajın yarını.
    const yesterday = Date.parse("2026-11-30T21:00:00+03:00");

    const result = resolve("Yarın 19:00'da buluşalım", yesterday);

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
  });
});

describe("gün adları", () => {
  test("ileri bir gün adını bu haftada bulur", () => {
    // Referans salı; cuma 4 Aralık.
    const result = resolve("Cuma 20:00'de buluşalım");

    assert.equal(result.start, at("2026-12-04T20:00:00+03:00"));
    assert.equal(result.dayLabel, "Cuma");
  });

  test("bugünün adı verilip saat henüz gelmemişse bugünü seçer", () => {
    // Referans salı 10:00, istenen salı 19:00 → bugün.
    const result = resolve("Salı 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
  });

  test("bugünün adı verilip saat geçmişse haftaya kaydırır", () => {
    // Referans salı 10:00, istenen salı 09:00 → geçmiş, sonraki salı.
    const result = resolve("Salı 09:00'da buluşalım");

    assert.equal(result.start, at("2026-12-08T09:00:00+03:00"));
  });

  test("pazar ile pazartesiyi karıştırmaz", () => {
    // Referans salı 1 Aralık; pazar 6 Aralık, pazartesi 7 Aralık.
    assert.equal(
      resolve("Pazar 15:00'te buluşalım").start,
      at("2026-12-06T15:00:00+03:00")
    );
    assert.equal(
      resolve("Pazartesi 15:00'te buluşalım").start,
      at("2026-12-07T15:00:00+03:00")
    );
  });
});

describe("haftaya ve hafta sonu", () => {
  test("haftaya salı, gelecek haftanın salısıdır", () => {
    // Referans salı 1 Aralık → haftaya salı 8 Aralık (bugün DEĞİL).
    const result = resolve("Haftaya salı 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-08T19:00:00+03:00"));
  });

  test("haftaya pazartesi, gelecek haftanın ilk günüdür", () => {
    const result = resolve("Haftaya pazartesi 10:00'da görüşelim");

    assert.equal(result.start, at("2026-12-07T10:00:00+03:00"));
  });

  test("gün adı olmadan haftaya, yedi gün sonrasıdır", () => {
    const result = resolve("Haftaya 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-08T19:00:00+03:00"));
  });

  test("gelecek hafta da aynı şekilde çalışır", () => {
    const result = resolve("Gelecek hafta çarşamba 18:00'de buluşalım");

    assert.equal(result.start, at("2026-12-09T18:00:00+03:00"));
  });

  test("hafta sonu, yaklaşan cumartesidir", () => {
    const result = resolve("Hafta sonu 14:00'te buluşalım");

    assert.equal(result.start, at("2026-12-05T14:00:00+03:00"));
  });
});

describe("saat biçimleri", () => {
  test("iki nokta üst üste", () => {
    assert.equal(
      resolve("Yarın 19:00'da buluşalım").start,
      at("2026-12-02T19:00:00+03:00")
    );
  });

  test("nokta ile yazılmış saat", () => {
    assert.equal(
      resolve("Yarın 20.30'da buluşalım").start,
      at("2026-12-02T20:30:00+03:00")
    );
  });

  test("saat kelimesiyle verilen rakam", () => {
    const result = resolve("Yarın saat 15 civarı buluşalım");

    assert.equal(result.start, at("2026-12-02T15:00:00+03:00"));
    assert.equal(result.ambiguousHour, false, "15 belirsiz değil");
  });

  test("tek haneli saatler sıfırla gösterilir", () => {
    assert.equal(resolve("Yarın sabah 9:05'te buluşalım").timeLabel, "09:05");
  });
});

describe("gün bölümüyle belirsizliğin çözülmesi", () => {
  test("akşam 7, 19:00 demektir", () => {
    const result = resolve("Akşam 7'de buluşalım mı?");

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
    assert.equal(result.ambiguousHour, false, "gün bölümü belirsizliği çözdü");
  });

  test("sabah 7, 07:00 demektir", () => {
    // Bugünün 07:00'si geçmiş (referans 10:00), yarına kayar.
    const result = resolve("Sabah 7'de buluşalım");

    assert.equal(result.start, at("2026-12-02T07:00:00+03:00"));
    assert.equal(result.ambiguousHour, false);
  });

  test("gece 11, 23:00 demektir", () => {
    const result = resolve("Gece 11'de görüşelim");

    assert.equal(result.start, at("2026-12-01T23:00:00+03:00"));
  });

  test("gece 2, 02:00 demektir", () => {
    const result = resolve("Yarın gece 2'de görüşelim");

    assert.equal(result.start, at("2026-12-02T02:00:00+03:00"));
  });

  test("öğlen 1, 13:00 demektir", () => {
    const result = resolve("Yarın öğlen 1'de buluşalım");

    assert.equal(result.start, at("2026-12-02T13:00:00+03:00"));
  });

  test("öğleden sonra 3, 15:00 demektir", () => {
    const result = resolve("Yarın öğleden sonra 3'te buluşalım");

    assert.equal(result.start, at("2026-12-02T15:00:00+03:00"));
  });
});

describe("belirsiz saat", () => {
  test("tarih yoksa, bugünün geçmemiş en yakın yorumunu seçer", () => {
    // Referans 10:00. "7" → 07:00 geçmiş, 19:00 geleceğe en yakın.
    const result = resolve("7'de buluşalım");

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
    assert.equal(result.ambiguousHour, true);
  });

  test("sabah erken saatte gönderilmişse sabah yorumunu seçer", () => {
    const earlyMorning = Date.parse("2026-12-01T05:00:00+03:00");

    const result = resolve("7'de buluşalım", earlyMorning);

    assert.equal(result.start, at("2026-12-01T07:00:00+03:00"));
    assert.equal(result.ambiguousHour, true);
  });

  test("tarih açıkça verilmişse akşam yorumunu tercih eder", () => {
    // "Yarın 7'de" için iki yorum da gelecekte. Buluşmalar genelde akşam
    // olduğu için 19:00 seçiliyor; soru işareti kullanıcıyı uyarıyor.
    const result = resolve("Yarın 7'de buluşalım");

    assert.equal(result.start, at("2026-12-02T19:00:00+03:00"));
    assert.equal(result.ambiguousHour, true);
  });

  test("gün bölümü tek başına varsayılan saat verir ama belirsiz kalır", () => {
    const result = resolve("Yarın akşam buluşalım");

    assert.equal(result.start, at("2026-12-02T19:00:00+03:00"));
    assert.equal(result.ambiguousHour, true);
    assert.equal(result.allDay, false);
  });

  test("12 ve üstü saatler belirsiz değildir", () => {
    const result = resolve("Yarın 13'te buluşalım");

    assert.equal(result.start, at("2026-12-02T13:00:00+03:00"));
    assert.equal(result.ambiguousHour, false);
  });
});

describe("saat hiç yokken: tüm gün etkinliği", () => {
  test("yalnızca tarih varsa tüm gün etkinliği kurar", () => {
    const result = resolve("Yarın buluşalım mı?");

    assert.equal(result.allDay, true);
    assert.equal(result.timeLabel, null);
    assert.equal(result.start, at("2026-12-02T00:00:00+03:00"));
    assert.equal(result.end, at("2026-12-03T00:00:00+03:00"), "bitiş ertesi gün");
  });

  test("tüm gün etkinliğinde gün etiketi yine okunur", () => {
    assert.equal(resolve("Cuma buluşalım").dayLabel, "Cuma");
  });
});

describe("tarih yokken: bugün varsayılır", () => {
  test("saat henüz gelmemişse bugünü seçer", () => {
    const result = resolve("19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
    assert.equal(result.dayLabel, "Bugün");
  });

  test("saat geçmişse yarına kaydırır", () => {
    const result = resolve("09:00'da buluşalım");

    assert.equal(result.start, at("2026-12-02T09:00:00+03:00"));
    assert.equal(result.dayLabel, "Yarın");
  });
});

describe("çözümlenemeyen metinler", () => {
  test("ne tarih ne saat varsa null döner", () => {
    assert.equal(resolve("Bir ara buluşalım"), null);
  });

  test("boş metinde null döner", () => {
    assert.equal(resolve(""), null);
    assert.equal(resolve(undefined), null);
  });

  test("gönderilme zamanı geçersizse null döner", () => {
    assert.equal(resolveDateTime("Yarın 19:00'da buluşalım", NaN), null);
  });
});

describe("etkinlik süresi ve etiketler", () => {
  test("saatli etkinlik bir saat sürer", () => {
    const result = resolve("Yarın 19:00'da buluşalım");

    assert.equal(result.end - result.start, 60 * 60 * 1000);
  });

  test("bir haftadan uzak gün için tarih etiketi kullanılır", () => {
    // 8 Aralık, referanstan 7 gün sonra: gün adı yerine tarih daha anlaşılır.
    const result = resolve("Haftaya salı 19:00'da buluşalım");

    assert.equal(result.dayLabel, "8 Aralık");
  });

  test("iki ila altı gün arası için gün adı kullanılır", () => {
    assert.equal(resolve("Cuma 20:00'de buluşalım").dayLabel, "Cuma");
  });
});

describe("formatCivilDate", () => {
  // Tüm gün etkinlikleri için gerekli: takvim linki ve .ics dosyası günü
  // KULLANICININ dilimine göre yazmalı.

  test("anı verilen dilimin gününe göre YYYYMMDD yazar", () => {
    assert.equal(formatCivilDate(at("2026-12-02T00:00:00+03:00"), ZONE), "20261202");
  });

  test("gece yarısını bir gün geriye kaydırmaz", () => {
    // 00:00 İstanbul = önceki günün 21:00 UTC'si. UTC'ye çevirip yazsaydık
    // "20261201" çıkardı ve etkinlik yanlış güne düşerdi.
    const midnight = at("2026-12-02T00:00:00+03:00");

    assert.equal(new Date(midnight).toISOString().slice(0, 10), "2026-12-01");
    assert.equal(formatCivilDate(midnight, ZONE), "20261202");
  });

  test("günün son dakikasını doğru yazar", () => {
    assert.equal(formatCivilDate(at("2026-12-02T23:59:00+03:00"), ZONE), "20261202");
  });

  test("dilim değişince GÜN de değişebiliyor", () => {
    // Tüm gün etkinliklerinde saat diliminin önemi tam burada: 2 Aralık
    // 00:30 İstanbul, Londra'da hâlâ 1 Aralık. Sabit İstanbul ile yazsaydık
    // yurt dışındaki kullanıcının etkinliği yanlış güne düşerdi.
    const instant = at("2026-12-02T00:30:00+03:00");

    assert.equal(formatCivilDate(instant, "Europe/Istanbul"), "20261202");
    assert.equal(formatCivilDate(instant, "Europe/London"), "20261201");
  });
});

describe("saat dilimi tarayıcıdan geliyor", () => {
  // CLAUDE.md'deki ilk karar "Europe/Istanbul" sabitiydi ve bilinen eksik
  // olarak yazılıydı: yurt dışına çıkan kullanıcının etkinlikleri saat farkı
  // kadar kayıyordu. Dilim artık tarayıcıdan okunuyor, İstanbul yalnızca
  // Intl bir şey döndürmezse kullanılan yedek.

  const text = "Yarın 19:00'da buluşalım";

  test("duvar saati verilen dilimde yorumlanıyor", () => {
    // Aynı metin, aynı gönderilme anı; yalnızca dilim farklı. 19:00 Londra
    // saati, 19:00 İstanbul saatinden üç saat SONRA geliyor.
    const istanbul = resolveDateTime(text, SENT_AT, { timeZone: "Europe/Istanbul" });
    const london = resolveDateTime(text, SENT_AT, { timeZone: "Europe/London" });

    assert.equal(istanbul.start, at("2026-12-02T19:00:00+03:00"));
    assert.equal(london.start, at("2026-12-02T19:00:00+00:00"));
    assert.equal(london.start - istanbul.start, 3 * 60 * 60 * 1000);
  });

  test("çözümlenen dilim sonuçla birlikte dönüyor", () => {
    // calendar.js bunu etkinliğe yazıyor: tüm gün etkinliğinin günü, hapı
    // üreten dilimle aynı dilimde yazılmak zorunda.
    const result = resolveDateTime(text, SENT_AT, { timeZone: "Asia/Tokyo" });

    assert.equal(result.timeZone, "Asia/Tokyo");
    assert.equal(result.start, at("2026-12-02T19:00:00+09:00"));
  });

  test("dilim verilmezse tarayıcının dilimi kullanılıyor", () => {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const result = resolveDateTime(text, SENT_AT);

    assert.equal(result.timeZone, browserZone);
    assert.equal(
      result.start,
      resolveDateTime(text, SENT_AT, { timeZone: browserZone }).start
    );
  });

  test("detectTimeZone tarayıcının dilimini veriyor", () => {
    assert.equal(detectTimeZone(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  test("tanınmayan dilimde yedeğe düşülüyor, çökmüyor", () => {
    // Intl geçersiz dilimde hata atıyor. Hapın hiç çıkmaması yerine
    // bilinen bir dilime düşmek daha iyi.
    const result = resolveDateTime(text, SENT_AT, { timeZone: "Mars/Olympus" });

    assert.equal(result.timeZone, FALLBACK_TIME_ZONE);
    assert.equal(result.start, at("2026-12-02T19:00:00+03:00"));
  });

  test("yaz saati uygulayan dilimde ofset tarihe göre değişiyor", () => {
    // Londra aralıkta +00:00, temmuzda +01:00. Ofseti sabit yazmadığımız
    // için ikisi de doğru çıkıyor.
    const temmuz = Date.parse("2026-07-01T10:00:00+01:00");

    const kis = resolveDateTime(text, SENT_AT, { timeZone: "Europe/London" });
    const yaz = resolveDateTime(text, temmuz, { timeZone: "Europe/London" });

    assert.equal(kis.start, at("2026-12-02T19:00:00+00:00"));
    assert.equal(yaz.start, at("2026-07-02T19:00:00+01:00"));
  });

  test("gün etiketi de verilen dilimde hesaplanıyor", () => {
    // Gönderilme anı Tokyo'da ertesi güne denk geliyor: 1 Aralık 20:00
    // İstanbul = 2 Aralık 02:00 Tokyo. "Yarın" Tokyo'ya göre 3 Aralık.
    const gece = Date.parse("2026-12-01T20:00:00+03:00");
    const result = resolveDateTime(text, gece, { timeZone: "Asia/Tokyo" });

    assert.equal(result.dayLabel, "Yarın");
    assert.equal(result.start, at("2026-12-03T19:00:00+09:00"));
  });
});

describe("açık tarih biçimleri", () => {
  // Bu bölüm bir "bilinen eksik"i kapatıyor: "5.12'de buluşalım" önceden
  // 05:12 olarak okunuyordu, çünkü saat seçicisi noktayı ayırıcı sayıyor.
  //
  // VERİLEN KARAR: noktalı/eğik çizgili bir çift GEÇERLİ BİR TARİH
  // oluşturuyorsa tarih sayılıyor ("5.12" → 5 Aralık). "19.00" ya da "20.30"
  // gibi çiftlerde sağ taraf ay olamadığı için saat okuması sürüyor.
  // "saat" ya da bir gün bölümü sözcüğü öne gelirse yine saat kazanıyor
  // ("saat 5.12" → 05:12). Bu bir yorum tercihi, ikisi de doğru olabilirdi;
  // gerekçe: kimse buluşmayı 05:12'ye kurmuyor, ama ayın 5'i çok yazılıyor.

  test("ay adıyla: 5 Aralık", () => {
    const result = resolve("5 Aralık'ta buluşalım mı?");

    assert.equal(result.start, at("2026-12-05T00:00:00+03:00"));
    assert.equal(result.allDay, true);
  });

  test("ay adı + saat", () => {
    const result = resolve("12 Aralık 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-12T19:00:00+03:00"));
    assert.equal(result.timeLabel, "19:00");
    assert.equal(result.dayLabel, "12 Aralık");
  });

  test("ay adı diakritiksiz yazılabilir", () => {
    const result = resolve("5 aralik 20:00 olur mu");

    assert.equal(result.start, at("2026-12-05T20:00:00+03:00"));
  });

  test("tam tarih: 5.12.2026", () => {
    const result = resolve("5.12.2026 tarihinde 20:00'de görüşelim");

    assert.equal(result.start, at("2026-12-05T20:00:00+03:00"));
  });

  test("iki haneli yıl: 5.12.26", () => {
    const result = resolve("5.12.26 14:00'te buluşalım");

    assert.equal(result.start, at("2026-12-05T14:00:00+03:00"));
  });

  test("eğik çizgi: 5/12 + ayrı saat", () => {
    const result = resolve("5/12 saat 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-05T19:00:00+03:00"));
  });

  test("noktalı tarih tek başına: 25.12", () => {
    const result = resolve("25.12'de buluşalım");

    assert.equal(result.start, at("2026-12-25T00:00:00+03:00"));
    assert.equal(result.allDay, true);
  });

  test("ESKİ KUSUR: 5.12 artık saat değil tarih", () => {
    const result = resolve("5.12'de buluşalım");

    assert.equal(result.start, at("2026-12-05T00:00:00+03:00"));
    assert.equal(result.allDay, true);
    assert.equal(result.timeLabel, null);
  });

  test("geçmiş tarih gelecek yıla kayıyor", () => {
    // Referans an 1 Aralık 2026. "5.1" geçmiş değil, gelecek ocak.
    const result = resolve("5.1'de buluşalım");

    assert.equal(result.start, at("2027-01-05T00:00:00+03:00"));
  });

  test("'saat' öneki varsa saat okuması kazanır", () => {
    const result = resolve("saat 5.12'de buluşalım");

    assert.equal(result.timeLabel, "05:12");
    assert.equal(result.allDay, false);
  });

  test("gün bölümü öneki varsa saat okuması kazanır", () => {
    const result = resolve("sabah 8.10'da buluşalım");

    assert.equal(result.timeLabel, "08:10");
  });

  test("ay olamayan çiftler saat kalıyor: 19.00", () => {
    const result = resolve("19.00'da buluşalım");

    assert.equal(result.start, at("2026-12-01T19:00:00+03:00"));
    assert.equal(result.timeLabel, "19:00");
  });

  test("ay olamayan çiftler saat kalıyor: 20.30", () => {
    const result = resolve("Yarın 20.30'da buluşalım");

    assert.equal(result.start, at("2026-12-02T20:30:00+03:00"));
  });

  test("takvimde olmayan gün çözümlenmiyor", () => {
    // 31 Şubat yok; saat olarak da okunamaz (31 geçerli bir saat değil).
    assert.equal(resolve("31.02'de buluşalım"), null);
  });

  test("açık tarih, göreli ifadeye göre önceliklidir", () => {
    // "yarın" da geçiyor ama kullanıcı tarihi açıkça yazmış.
    const result = resolve("yarın değil 12 Aralık 19:00'da buluşalım");

    assert.equal(result.start, at("2026-12-12T19:00:00+03:00"));
  });
});
