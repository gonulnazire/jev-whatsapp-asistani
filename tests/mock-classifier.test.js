// Mock sınıflandırıcı birim testleri.
//
// Bu testler Jev'e hiç gitmeyen, tamamen yerel çalışan anahtar kelime
// mantığını doğrular. Amaç iki yanlışı da yakalamak:
//  - buluşma mesajını kaçırmak (yanlış negatif)
//  - buluşma olmayan mesajda hap göstermek (yanlış pozitif)

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  classify,
  extractDateHints,
  normalizeText,
} from "../src/intent/mock-classifier.js";

// Mesajın gönderilme zamanı Aşama 3'te (datetime-tr) önemli olacak;
// burada sadece sözleşmeyi tamamlamak için sabit bir değer veriyoruz.
const SENT_AT = new Date("2026-12-01T10:00:00+03:00").getTime();

/** Test mesajı üretir, böylece her testte aynı nesneyi tekrar yazmıyoruz. */
function message(text) {
  return { text, sentAt: SENT_AT, locale: "tr-TR" };
}

describe("mock-classifier: buluşma niyetini tanıma", () => {
  test("fiil + tarih + saat içeren mesajı yüksek güvenle buluşma sayar", () => {
    const result = classify(message("Yarın saat 19:00'da Kadıköy'de buluşalım mı?"));

    assert.equal(result.intent, "meeting");
    assert.ok(
      result.confidence >= 0.7,
      `confidence 0.7 ve üstü olmalıydı, gelen: ${result.confidence}`
    );
  });

  test("saati nokta ile yazılmış mesajı tanır (20.30)", () => {
    const result = classify(message("Bugün 20.30'da görüşelim"));

    assert.equal(result.intent, "meeting");
    assert.ok(result.confidence >= 0.7, `gelen: ${result.confidence}`);
  });

  test("saat olmasa da tarih ipucu varsa buluşma sayar", () => {
    const result = classify(message("Haftaya salı buluşuruz"));

    assert.equal(result.intent, "meeting");
    assert.ok(result.confidence >= 0.7, `gelen: ${result.confidence}`);
  });

  test("gün bölümü + rakam biçimini tanır (akşam 7'de)", () => {
    const result = classify(message("Akşam 7'de buluşalım mı?"));

    assert.equal(result.intent, "meeting");
    assert.ok(result.confidence >= 0.7, `gelen: ${result.confidence}`);
  });

  test("Türkçe büyük harfle yazılmış mesajı da tanır", () => {
    const result = classify(message("YARIN SAAT 19:00'DA BULUŞALIM"));

    assert.equal(result.intent, "meeting");
    assert.ok(result.confidence >= 0.7, `gelen: ${result.confidence}`);
  });
});

describe("mock-classifier: yanlış pozitifleri engelleme", () => {
  test("nötr mesajda niyet bulmaz", () => {
    const result = classify(message("Tamam, teşekkürler"));

    assert.equal(result.intent, "none");
    assert.equal(result.confidence, 0);
  });

  test("buluşma fiili olmadan tarih+saat eşiği geçmez", () => {
    // Gerçek hayat örneği: "Yarın 19:00'da uçağım kalkıyor" hap göstermemeli.
    const result = classify(message("Yarın 19:00'da uçağım kalkıyor"));

    assert.ok(
      result.confidence < 0.7,
      `0.7 altında kalmalıydı, gelen: ${result.confidence}`
    );
  });

  test("tarih ve saat olmadan tek başına fiil eşiği geçmez", () => {
    // Takvim etkinliği kuramayacağımız için hap göstermek anlamsız.
    const result = classify(message("Bir ara buluşalım"));

    assert.ok(
      result.confidence < 0.7,
      `0.7 altında kalmalıydı, gelen: ${result.confidence}`
    );
  });

  test("ipucu kelimesi daha uzun bir kelimenin içinde geçerse saymaz", () => {
    // "bugünlerde" içinde "bugün" var ama bu bir tarih bildirimi değil.
    const result = classify(message("Bugünlerde çok yoğunum"));

    assert.equal(result.intent, "none");
  });
});

describe("mock-classifier: varlıklar (entities)", () => {
  test("bulduğu tarih ve saat ipuçlarını döndürür", () => {
    const result = classify(message("Yarın saat 19:00'da buluşalım"));

    assert.deepEqual(result.entities.dateHints, ["yarın"]);
    assert.deepEqual(result.entities.timeHints, ["19:00"]);
  });

  test("pazartesi ipucunu pazar ile karıştırmaz", () => {
    const result = classify(message("Pazartesi 10:00'da görüşelim"));

    assert.deepEqual(result.entities.dateHints, ["pazartesi"]);
  });

  test("niyet yoksa varlık listeleri boş gelir", () => {
    const result = classify(message("Tamam, teşekkürler"));

    assert.deepEqual(result.entities, { dateHints: [], timeHints: [] });
  });
});

describe("mock-classifier: sözleşme", () => {
  test("her zaman intent, confidence ve entities alanlarını döndürür", () => {
    const result = classify(message("Merhaba"));

    assert.deepEqual(Object.keys(result).sort(), [
      "confidence",
      "entities",
      "intent",
    ]);
  });

  test("boş metin hata vermez", () => {
    const result = classify(message(""));

    assert.equal(result.intent, "none");
  });
});

describe("açık tarih biçimleri ipucu sayılıyor", () => {
  // datetime-tr.js artık "5 Aralık" ve "5.12" biçimlerini çözüyor. Mock
  // sınıflandırıcı bunları tarih ipucu SAYMAZSA güven skoru eşiğin altında
  // kalır ve hap hiç çıkmaz — çözümleyicinin doğru çalışması boşa gider.
  const at = Date.parse("2026-12-01T10:00:00+03:00");
  const classifyText = (text) => classify({ text, sentAt: at });

  test("ay adıyla yazılmış tarih buluşma sayılıyor", () => {
    const result = classifyText("5 Aralık'ta buluşalım mı?");

    assert.equal(result.intent, "meeting");
    assert.ok(result.confidence >= 0.7, `güven düşük: ${result.confidence}`);
  });

  test("noktalı tarih buluşma sayılıyor", () => {
    const result = classifyText("5.12'de buluşalım mı?");

    assert.equal(result.intent, "meeting");
  });

  test("eğik çizgili tarih buluşma sayılıyor", () => {
    assert.equal(classifyText("12/12 görüşelim mi?").intent, "meeting");
  });

  test("saat olan çiftler tarih ipucu SAYILMIYOR", () => {
    // "19.00" bir saat; ay 00 diye bir şey yok. Tarih sayılsaydı skor
    // gereksiz şişerdi ve entities yanlış bilgi taşırdı.
    const hints = extractDateHints(normalizeText("19.00'da buluşalım"));

    assert.deepEqual(hints, []);
  });

  test("ay adı tek başına tarih ipucu SAYILMIYOR", () => {
    // Gizlilik kapısı: "ocak", "aralık", "ekim" günlük sözcükler. Ay adını
    // yalnızca önünde gün sayısı varken tarih sayıyoruz, yoksa ön filtre
    // gereksiz genişler ve alakasız mesajlar cihazdan çıkar.
    assert.deepEqual(extractDateHints(normalizeText("ocakta görüşürüz")), []);
    assert.deepEqual(
      extractDateHints(normalizeText("iki ev arasındaki aralık dar")),
      []
    );
  });

  test("takvimde olmayan gün tarih ipucu SAYILMIYOR", () => {
    assert.deepEqual(extractDateHints(normalizeText("31.02 buluşalım")), []);
  });
});

describe("davet kalıpları (4 Aralık 2026 saha hatası)", () => {
  // GERÇEK OLAY: tarayıcıda "Yarın 17.30 da balık yemeye gidiyo muyuz?"
  // mesajı geldi ve hap ÇIKMADI. Nedeni ölçüldü: tarih (0.3) + saat (0.35)
  // = 0.65, hapın eşiği 0.7. Eksik olan 0.45'lik buluşma ipucuydu —
  // sözlükte yalnızca "buluşalım/görüşelim" ailesi vardı, Türkçede en sık
  // kullanılan davet biçimi olan "…-elim mi / …-iyo muyuz" yoktu.
  //
  // Eklenen kalıplar bilerek İSTEK/SORU kipinde: "gidelim", "gidiyo muyuz"
  // davet bildirir, ama düz haber kipi ("annem gidiyor") bildirmez. Sözlüğü
  // düz kipe açmak, zaman taşıyan her cümleyi buluşma sanmaya götürürdü.

  const ornekler = [
    "Yarın 17.30 da  balık yemeye gidiyo muyuz?",
    "Yarın 17.30 da balık yemeye gidiyor muyuz?",
    "Yarın 19:00'da yemeye gidelim mi?",
    "Cumartesi 14:00'te çıkalım mı?",
    "Yarın 20:00'de kahve içelim mi?",
    "Haftaya salı 15:00'te toplantı var",
  ];

  for (const text of ornekler) {
    test(`eşiği geçiyor: ${text}`, () => {
      const result = classify({ text });

      assert.equal(result.intent, "meeting");
      assert.ok(
        result.confidence >= 0.7,
        `confidence 0.7'nin altında kaldı: ${result.confidence}`
      );
    });
  }

  test("düz haber kipi davet sayılmıyor", () => {
    // Sınırı burada çiziyoruz: "gidiyor" tek başına ipucu DEĞİL. Olsaydı
    // "annem yarın 17:00'de gidiyor" cümlesi hap çıkarırdı.
    const result = classify({ text: "Annem yarın 17:00'de gidiyor" });

    assert.ok(
      result.confidence < 0.7,
      `düz haber cümlesi eşiği geçti: ${result.confidence}`
    );
  });
});
