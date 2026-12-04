// Takvim eylemi testleri.
//
// Google Takvim linki ve .ics içeriği saf fonksiyonlarla üretiliyor, bu yüzden
// tamamı test edilebilir. Yalnızca "sekmeyi aç" ve "dosyayı indir" adımları
// tarayıcı gerektirdiği için elle doğrulanıyor.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  extractPlace,
  buildEventTitle,
  buildEvent,
  buildGoogleCalendarUrl,
  buildIcsContent,
  openInGoogleCalendar,
} from "../src/actions/calendar.js";

/** Salı, 1 Aralık 2026, 10:00 İstanbul. */
const SENT_AT = Date.parse("2026-12-01T10:00:00+03:00");

/**
 * Testlerin saat dilimi BİLEREK sabit.
 *
 * Etkinlikler artık tarayıcının dilimini kullanıyor. Dilimi burada açıkça
 * vermesek bu testler yalnızca makinesi İstanbul'a ayarlı olanlarda geçerdi:
 * tüm gün etkinliklerinin günü dilime göre değişiyor. Dilimin gerçekten
 * dışarıdan geldiğini datetime-tr.test.js'teki "saat dilimi" bölümü ve
 * aşağıdaki "dilim etkinlikle taşınıyor" testi doğruluyor.
 */
const ZONE = "Europe/Istanbul";

describe("extractPlace", () => {
  test("özel adı bulunma ekiyle birlikte yakalar", () => {
    assert.equal(
      extractPlace("Yarın saat 19:00'da Kadıköy'de buluşalım mı?"),
      "Kadıköy"
    );
  });

  test("kesme işareti olmayan eki de yakalar", () => {
    assert.equal(extractPlace("Yarın Beşiktaşta buluşalım"), "Beşiktaş");
  });

  test("Türkçe büyük İ harfini korur", () => {
    assert.equal(extractPlace("Yarın İstanbul'da buluşalım"), "İstanbul");
  });

  test("saati yer sanmaz", () => {
    assert.equal(extractPlace("Yarın 19:00'da buluşalım"), null);
  });

  test("gün adını yer sanmaz", () => {
    assert.equal(extractPlace("Salı'da buluşalım"), null);
  });

  test("küçük harfli sıradan kelimeyi yer saymaz", () => {
    // Özel ad değil; büyük harf şartı yanlış pozitifleri kesiyor.
    assert.equal(extractPlace("Yarın evde buluşalım"), null);
  });

  test("yer yoksa null döner", () => {
    assert.equal(extractPlace("Yarın 19:00'da buluşalım"), null);
    assert.equal(extractPlace(""), null);
    assert.equal(extractPlace(undefined), null);
  });
});

describe("buildEventTitle", () => {
  test("yer bulunduğunda başlığa ekler", () => {
    assert.equal(
      buildEventTitle("Yarın 19:00'da Kadıköy'de buluşalım mı?"),
      "Buluşma: Kadıköy"
    );
  });

  test("yer yoksa yalın başlık verir", () => {
    assert.equal(buildEventTitle("Yarın 19:00'da buluşalım"), "Buluşma");
  });

  test("başlık mesajın tamamını ASLA içermez", () => {
    // CLAUDE.md: etkinlik başlığı kısa ve nötr olmalı.
    const message = "Yarın 19:00'da Kadıköy'de buluşalım mı? Çok önemli bir şey var";

    const title = buildEventTitle(message);

    assert.ok(!title.includes("önemli"), `mesaj başlığa sızdı: ${title}`);
    assert.ok(title.length < 40, `başlık fazla uzun: ${title}`);
  });
});

describe("buildEvent", () => {
  test("metinden tam bir etkinlik kurar", () => {
    const event = buildEvent({
      text: "Yarın saat 19:00'da Kadıköy'de buluşalım mı?",
      sentAt: SENT_AT,
      timeZone: ZONE,
    });

    assert.equal(event.title, "Buluşma: Kadıköy");
    assert.equal(event.location, "Kadıköy");
    assert.equal(event.start, Date.parse("2026-12-02T19:00:00+03:00"));
    assert.equal(event.allDay, false);
    assert.equal(event.dayLabel, "Yarın");
    assert.equal(event.timeLabel, "19:00");
  });

  test("zaman çözümlenemezse null döner", () => {
    assert.equal(
      buildEvent({ text: "Bir ara buluşalım", sentAt: SENT_AT, timeZone: ZONE }),
      null
    );
  });

  test("saat belirsizse bunu etkinlikte işaretler", () => {
    const event = buildEvent({
      text: "Yarın 7'de buluşalım",
      sentAt: SENT_AT,
      timeZone: ZONE,
    });

    assert.equal(event.ambiguousHour, true);
  });
});

describe("buildGoogleCalendarUrl", () => {
  const event = {
    title: "Buluşma: Kadıköy",
    location: "Kadıköy",
    start: Date.parse("2026-12-02T19:00:00+03:00"),
    end: Date.parse("2026-12-02T20:00:00+03:00"),
    allDay: false,
    timeZone: ZONE,
  };

  test("şablon eylemini kullanır", () => {
    const url = new URL(buildGoogleCalendarUrl(event));

    assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
    assert.equal(url.searchParams.get("action"), "TEMPLATE");
  });

  test("başlığı ve yeri geçirir", () => {
    const url = new URL(buildGoogleCalendarUrl(event));

    assert.equal(url.searchParams.get("text"), "Buluşma: Kadıköy");
    assert.equal(url.searchParams.get("location"), "Kadıköy");
  });

  test("saatleri UTC olarak yazar", () => {
    // 19:00 İstanbul = 16:00 UTC.
    const url = new URL(buildGoogleCalendarUrl(event));

    assert.equal(
      url.searchParams.get("dates"),
      "20261202T160000Z/20261202T170000Z"
    );
  });

  test("tüm gün etkinliğinde yalnızca tarih yazar", () => {
    const allDayEvent = {
      title: "Buluşma",
      location: null,
      start: Date.parse("2026-12-02T00:00:00+03:00"),
      end: Date.parse("2026-12-03T00:00:00+03:00"),
      allDay: true,
      timeZone: ZONE,
    };

    const url = new URL(buildGoogleCalendarUrl(allDayEvent));

    // Tarihler İstanbul gününe göre yazılmalı. UTC'ye çevirip yazsaydık
    // 00:00 İstanbul = önceki günün 21:00'i olduğu için bir gün geriye kayardı.
    assert.equal(url.searchParams.get("dates"), "20261202/20261203");
  });

  test("yer yoksa location parametresi eklenmez", () => {
    const url = new URL(buildGoogleCalendarUrl({ ...event, location: null }));

    assert.equal(url.searchParams.get("location"), null);
  });

  test("mesaj metnini URL'ye KOYMAZ", () => {
    // Gizlilik: mesaj metni tarayıcı geçmişine ve Google'a gitmemeli.
    const built = buildEvent({
      text: "Yarın 19:00'da Kadıköy'de buluşalım mı? Çok önemli",
      sentAt: SENT_AT,
      timeZone: ZONE,
    });

    const url = buildGoogleCalendarUrl(built);

    assert.ok(!url.includes("önemli"), "mesaj metni URL'ye sızdı");
    assert.ok(!decodeURIComponent(url).includes("buluşalım mı"), "mesaj sızdı");
  });
});

describe("buildIcsContent", () => {
  const event = {
    title: "Buluşma: Kadıköy",
    location: "Kadıköy",
    start: Date.parse("2026-12-02T19:00:00+03:00"),
    end: Date.parse("2026-12-02T20:00:00+03:00"),
    allDay: false,
    timeZone: ZONE,
  };

  const options = {
    uid: "test-uid@jev.local",
    now: Date.parse("2026-12-01T10:00:00+03:00"),
  };

  test("geçerli bir takvim zarfı üretir", () => {
    const ics = buildIcsContent(event, options);

    assert.ok(ics.startsWith("BEGIN:VCALENDAR"));
    assert.ok(ics.includes("VERSION:2.0"));
    assert.ok(ics.includes("BEGIN:VEVENT"));
    assert.ok(ics.includes("END:VEVENT"));
    assert.ok(ics.trimEnd().endsWith("END:VCALENDAR"));
  });

  test("satırları CRLF ile ayırır", () => {
    // RFC 5545 şartı; bazı takvim uygulamaları LF ile dosyayı reddediyor.
    const ics = buildIcsContent(event, options);

    assert.ok(ics.includes("\r\n"), "CRLF yok");
    assert.ok(!/[^\r]\n/.test(ics), "yalnız LF içeren satır var");
  });

  test("saatleri UTC olarak yazar", () => {
    const ics = buildIcsContent(event, options);

    assert.ok(ics.includes("DTSTART:20261202T160000Z"), ics);
    assert.ok(ics.includes("DTEND:20261202T170000Z"), ics);
  });

  test("başlığı ve yeri yazar", () => {
    const ics = buildIcsContent(event, options);

    assert.ok(ics.includes("SUMMARY:Buluşma: Kadıköy"));
    assert.ok(ics.includes("LOCATION:Kadıköy"));
  });

  test("verilen uid ve zaman damgasını kullanır", () => {
    const ics = buildIcsContent(event, options);

    assert.ok(ics.includes("UID:test-uid@jev.local"));
    assert.ok(ics.includes("DTSTAMP:20261201T070000Z"));
  });

  test("tüm gün etkinliğini VALUE=DATE ile yazar", () => {
    const allDayEvent = {
      title: "Buluşma",
      location: null,
      start: Date.parse("2026-12-02T00:00:00+03:00"),
      end: Date.parse("2026-12-03T00:00:00+03:00"),
      allDay: true,
      timeZone: ZONE,
    };

    const ics = buildIcsContent(allDayEvent, options);

    assert.ok(ics.includes("DTSTART;VALUE=DATE:20261202"), ics);
    assert.ok(ics.includes("DTEND;VALUE=DATE:20261203"), ics);
  });

  test("metin alanlarındaki özel karakterleri kaçırır", () => {
    // RFC 5545: virgül, noktalı virgül ve ters eğik çizgi kaçırılmalı.
    const ics = buildIcsContent(
      { ...event, title: "Buluşma; yer: Kadıköy, Moda", location: null },
      options
    );

    assert.ok(ics.includes("SUMMARY:Buluşma\\; yer: Kadıköy\\, Moda"), ics);
  });

  test("yer yoksa LOCATION satırı yazılmaz", () => {
    const ics = buildIcsContent({ ...event, location: null }, options);

    assert.ok(!ics.includes("LOCATION:"));
  });
});

describe("openInGoogleCalendar", () => {
  // Gerçek tarayıcıda şu görüldü: sekme AÇILDI ama .ics de indi.
  // Nedeni window.open'ın "noopener" verildiğinde HTML standardı gereği
  // her zaman null döndürmesi — kod bunu "açılamadı" sanıp yedeğe düşüyordu.

  const event = {
    title: "Buluşma",
    location: null,
    start: Date.parse("2026-12-02T19:00:00+03:00"),
    end: Date.parse("2026-12-02T20:00:00+03:00"),
    allDay: false,
    timeZone: ZONE,
  };

  /** window.open'ı taklit eder, çağrı argümanlarını kaydeder. */
  function stubWindow(returnValue) {
    const calls = [];
    globalThis.window = {
      open: (...args) => {
        calls.push(args);
        return returnValue;
      },
    };
    return calls;
  }

  test("açılan sekmede google yolunu bildirir", () => {
    stubWindow({});

    assert.equal(openInGoogleCalendar(event), "google");
  });

  test("window.open'a noopener VERİLMEZ", () => {
    // Verilirse dönüş değeri hep null olur ve başarı ayırt edilemez.
    const calls = stubWindow({});

    openInGoogleCalendar(event);

    const features = String(calls[0][2] ?? "");
    assert.ok(
      !features.includes("noopener"),
      `noopener verilirse açılış asla algılanamaz: "${features}"`
    );
  });

  test("doğru adresi yeni sekmede açar", () => {
    const calls = stubWindow({});

    openInGoogleCalendar(event);

    assert.ok(calls[0][0].startsWith("https://calendar.google.com/calendar/render"));
    assert.equal(calls[0][1], "_blank");
  });

  test("gerçekten açılamazsa .ics yedeğine düşer", () => {
    stubWindow(null);

    const downloads = [];
    globalThis.document = {
      createElement: () => ({ click: () => downloads.push(true), style: {} }),
    };
    // URL sınıfının kendisini EZMİYORUZ: buildGoogleCalendarUrl ona muhtaç.
    // Yalnızca nesne URL'si üreten iki yöntemi ekliyoruz.
    URL.createObjectURL = () => "blob:deneme";
    URL.revokeObjectURL = () => {};

    assert.equal(openInGoogleCalendar(event), "ics");
    assert.equal(downloads.length, 1, ".ics indirilmeliydi");

    delete globalThis.document;
    // URL yardımcıları bilerek silinmiyor: downloadIcs nesne URL'sini bir
    // saniye sonra serbest bırakıyor ve o çağrı test bittikten sonra geliyor.
  });
});

describe("buildIcsContent: RFC 5545 satır katlaması", () => {
  const options = {
    uid: "test-uid@jev.local",
    now: Date.parse("2026-12-01T10:00:00+03:00"),
  };

  const uzunEvent = {
    title:
      "Buluşma: Kadıköy İskele Meydanı'ndaki büyük kahvecinin üst katı, " +
      "köşedeki masa",
    // Bilerek virgülsüz: escapeIcsText virgülü kaçırıyor ve bu test yalnızca
    // katlamayı ölçmeli. Kaçırmanın kendi testleri ayrıca var.
    location:
      "Kadıköy İskele Meydanı yakınındaki büyük kahvecinin üst katındaki köşe masa",
    start: Date.parse("2026-12-02T19:00:00+03:00"),
    end: Date.parse("2026-12-02T20:00:00+03:00"),
    allDay: false,
    timeZone: ZONE,
  };

  /** Fiziksel satırın RFC ölçüsü oktet (bayt), karakter değil. */
  const oktet = (value) => Buffer.byteLength(value, "utf8");

  /** RFC 5545 katlama açma: CRLF + tek boşluk silinir. */
  const unfold = (ics) => ics.replace(/\r\n[ \t]/g, "");

  test("hiçbir fiziksel satır 75 okteti geçmiyor", () => {
    // Türkçe harfler 2 bayt olduğu için karakter saymak yetmez.
    const ics = buildIcsContent(uzunEvent, options);

    for (const line of ics.split("\r\n")) {
      assert.ok(
        oktet(line) <= 75,
        `satır ${oktet(line)} oktet: ${line.slice(0, 40)}…`
      );
    }
  });

  test("uzun alanlar gerçekten katlanıyor", () => {
    // RFC 5545'te katlama işareti TEK boşluk. İkinci bir boşluk görülürse o
    // artık veridir (katlama bir kelime boşluğuna denk gelmişse olur) ve
    // katlama açılınca geri gelmesi gerekir — onu aşağıdaki test ölçüyor.
    const ics = buildIcsContent(uzunEvent, options);
    const katlanmis = ics.split("\r\n").filter((line) => line.startsWith(" "));

    assert.ok(katlanmis.length > 0, "uzun alanlar katlanmalıydı");
  });

  test("katlama açıldığında alanlar bozulmadan geri geliyor", () => {
    // Asıl ölçüt bu: katlama bir biçim detayı, veri kaybı olmamalı.
    const ics = buildIcsContent(uzunEvent, options);
    const acilmis = unfold(ics);

    assert.ok(
      acilmis.includes(`LOCATION:${uzunEvent.location}`),
      "yer adı katlama açılınca harfi harfine geri gelmeliydi"
    );
    assert.ok(
      acilmis.includes("SUMMARY:Buluşma: Kadıköy İskele Meydanı'ndaki"),
      "başlık katlama açılınca birleşmeliydi"
    );
  });

  test("kısa alanlar katlanmıyor", () => {
    const ics = buildIcsContent(
      {
        title: "Buluşma",
        location: null,
        start: Date.parse("2026-12-02T19:00:00+03:00"),
        end: Date.parse("2026-12-02T20:00:00+03:00"),
        allDay: false,
        timeZone: ZONE,
      },
      options
    );

    assert.ok(ics.includes("\r\nSUMMARY:Buluşma\r\n"));
  });

  test("çok baytlı karakter satır sonunda ikiye bölünmüyor", () => {
    // 75. oktete bir Türkçe harfin ortası denk gelirse dosya bozulur.
    const ics = buildIcsContent(
      { ...uzunEvent, title: `Buluşma: ${"ğ".repeat(60)}` },
      options
    );

    for (const line of ics.split("\r\n")) {
      assert.ok(
        !line.includes("\uFFFD"),
        "bozuk karakter: çok baytlı harf bölünmüş"
      );
      assert.equal(
        Buffer.from(line, "utf8").toString("utf8"),
        line,
        "satır kendi başına geçerli UTF-8 olmalı"
      );
    }
  });
});

describe("saat dilimi etkinlikle taşınıyor", () => {
  // Dilim artık tarayıcıdan geliyor. Buradaki soru şu: buildEvent'in
  // çözümlediği dilim, link ve .ics üretilirken AYNI dilim mi kalıyor?
  // Kalmazsa hapın yazdığı gün ile takvime düşen gün ayrışır — hem de
  // yalnızca yurt dışındaki kullanıcıda, yani fark edilmesi en zor yerde.

  const text = "5 Aralık'ta buluşalım mı?";

  test("buildEvent çözümlediği dilimi etkinliğe yazıyor", () => {
    const event = buildEvent({ text, sentAt: SENT_AT, timeZone: "Asia/Tokyo" });

    assert.equal(event.timeZone, "Asia/Tokyo");
    assert.equal(event.allDay, true);
  });

  test("tüm gün etkinliğinin günü etkinliğin diliminden geliyor", () => {
    // 5 Aralık 00:00 Tokyo = 4 Aralık 15:00 UTC. Gün sabit İstanbul ile
    // yazılsaydı "20261204" çıkar ve etkinlik bir gün geriye kayardı.
    const tokyo = buildEvent({ text, sentAt: SENT_AT, timeZone: "Asia/Tokyo" });
    const ics = buildIcsContent(tokyo, {
      uid: "test-uid@jev.local",
      now: SENT_AT,
    });

    assert.ok(ics.includes("DTSTART;VALUE=DATE:20261205"), ics);

    const url = new URL(buildGoogleCalendarUrl(tokyo));
    assert.equal(url.searchParams.get("dates"), "20261205/20261206");
  });

  test("dilim verilmezse tarayıcının dilimi etkinliğe yazılıyor", () => {
    const event = buildEvent({ text, sentAt: SENT_AT });

    assert.equal(event.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
