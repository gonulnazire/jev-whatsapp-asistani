// Mock sınıflandırıcı birim testleri.
//
// Bu testler Jev'e hiç gitmeyen, tamamen yerel çalışan anahtar kelime
// mantığını doğrular. Amaç iki yanlışı da yakalamak:
//  - buluşma mesajını kaçırmak (yanlış negatif)
//  - buluşma olmayan mesajda hap göstermek (yanlış pozitif)

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { classify } from "../src/intent/mock-classifier.js";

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
