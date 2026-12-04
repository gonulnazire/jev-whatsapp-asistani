// Yerel ön filtre testleri.
//
// Ön filtre bir GİZLİLİK KAPISI (CLAUDE.md kural 4): tarih, saat ya da
// buluşma ipucu taşımayan mesajlar cihazdan hiç çıkmaz. Jev'e giden yolun
// en başında duruyor.
//
// Buradaki en önemli test en sonda: ön filtre, sınıflandırıcıdan DAHA DAR
// olamaz. Daha dar olursa eklenti algılayabileceği mesajları sessizce
// kaçırırdı ve bunun fark edilmesi çok zor olurdu.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { prefilter, passesPrefilter } from "../src/content/prefilter.js";
import { classify } from "../src/intent/mock-classifier.js";

const SENT_AT = Date.parse("2026-12-01T10:00:00+03:00");

const message = (text) => ({ text, sentAt: SENT_AT, locale: "tr-TR" });

describe("geçmesi gerekenler", () => {
  test("tam bir buluşma mesajı geçer", () => {
    assert.equal(passesPrefilter(message("Yarın saat 19:00'da buluşalım mı?")), true);
  });

  test("yalnızca saat içeren mesaj geçer", () => {
    // Sınıflandırıcı bunu eşiğin altında bulacak ama filtre karar vermez;
    // filtrenin tek işi "zamanla ilgili olabilir mi" sorusu.
    assert.equal(passesPrefilter(message("19:00")), true);
  });

  test("yalnızca tarih içeren mesaj geçer", () => {
    assert.equal(passesPrefilter(message("Yarın müsait misin")), true);
  });

  test("yalnızca buluşma fiili içeren mesaj geçer", () => {
    assert.equal(passesPrefilter(message("Bir ara buluşalım")), true);
  });

  test("gün bölümü içeren mesaj geçer", () => {
    assert.equal(passesPrefilter(message("Akşam görüşürüz")), true);
  });

  test("gün adı içeren mesaj geçer", () => {
    assert.equal(passesPrefilter(message("Cumartesi ne yapıyorsun")), true);
  });
});

describe("durması gerekenler", () => {
  test("nötr mesaj durdurulur", () => {
    assert.equal(passesPrefilter(message("Tamam, teşekkürler")), false);
  });

  test("gündelik sohbet durdurulur", () => {
    assert.equal(
      passesPrefilter(message("Dün izlediğim film çok güzeldi, sana da öneririm")),
      false
    );
  });

  test("kelime içinde geçen ipucu durdurulur", () => {
    // "bugünlerde" içinde "bugün" var ama bu bir tarih bildirimi değil.
    assert.equal(passesPrefilter(message("Bugünlerde çok yoğunum")), false);
  });

  test("boş metin durdurulur", () => {
    assert.equal(passesPrefilter(message("")), false);
    assert.equal(passesPrefilter(message(undefined)), false);
  });

  test("mesaj verilmezse durdurulur", () => {
    assert.equal(passesPrefilter(undefined), false);
  });
});

describe("prefilter: ayrıntılı sonuç", () => {
  test("hangi kategorilerin tuttuğunu bildirir", () => {
    const result = prefilter(message("Yarın 19:00'da buluşalım"));

    assert.equal(result.pass, true);
    assert.deepEqual(result.matched.sort(), ["cue", "date", "time"]);
  });

  test("yalnızca tutan kategorileri listeler", () => {
    const result = prefilter(message("Cumartesi ne yapıyorsun"));

    assert.deepEqual(result.matched, ["date"]);
  });

  test("durdurulan mesajda kategori listesi boş", () => {
    const result = prefilter(message("Tamam, teşekkürler"));

    assert.equal(result.pass, false);
    assert.deepEqual(result.matched, []);
  });

  test("kategori adları mesaj metni İÇERMEZ", () => {
    // matched günlüğe yazılıyor. İçinde mesajın kendisi olmamalı.
    const result = prefilter(message("Yarın Kadıköy'de buluşalım, önemli"));

    const serialized = JSON.stringify(result);

    assert.ok(!serialized.includes("Kadıköy"), `metin sızdı: ${serialized}`);
    assert.ok(!serialized.includes("önemli"), `metin sızdı: ${serialized}`);
  });
});

describe("DEĞİŞMEZ KURAL: filtre sınıflandırıcıdan dar olamaz", () => {
  // Sınıflandırıcının sıfırdan büyük puan verdiği HER mesaj filtreden
  // geçmek zorunda. Aksi halde filtre, eklentinin algılayabileceği bir
  // mesajı susturmuş olur.
  //
  // Bu kural ikisinin aynı ipucu sözlüğünü paylaşmasıyla sağlanıyor;
  // bu test o paylaşımın bozulmasını yakalar.

  const samples = [
    "Yarın saat 19:00'da Kadıköy'de buluşalım mı?",
    "Bugün 20.30'da görüşelim",
    "Haftaya salı buluşuruz",
    "Akşam 7'de buluşalım mı?",
    "YARIN SAAT 19:00'DA BULUŞALIM",
    "Yarın 19:00'da uçağım kalkıyor",
    "Bir ara buluşalım",
    "19:00",
    "Cuma müsait misin",
    "Pazartesi 10:00'da görüşelim",
    "Gece 11'de uygun musun",
    "Öğleden sonra randevu alalım",
    // Davet kalıpları (4 Aralık 2026'da eklendi). Sözlük paylaşıldığı için
    // bunların filtreden de geçmesi ZORUNLU; geçmezse filtre
    // sınıflandırıcıdan dar kalır ve hap sessizce çıkmaz.
    "Yarın 17.30 da balık yemeye gidiyo muyuz?",
    "Cumartesi 14:00'te çıkalım mı?",
    "Haftaya salı 15:00'te toplantı var",
    "Hafta sonu ne yapıyorsun",
    "Gelecek hafta çarşamba",
    "saat 15 civarı",
    "Tamam, teşekkürler",
    "Dün izlediğim film çok güzeldi",
    "Bugünlerde çok yoğunum",
    "Nasılsın, ne yapıyorsun?",
  ];

  for (const text of samples) {
    test(`"${text.slice(0, 38)}"`, () => {
      const scored = classify(message(text)).confidence > 0;
      const passed = passesPrefilter(message(text));

      if (scored) {
        assert.equal(
          passed,
          true,
          "sınıflandırıcı puan verdi ama ön filtre durdurdu — kural ihlali"
        );
      }

      // Tersi serbest: filtre geçirip sınıflandırıcı sıfır verebilir.
      // Filtre kaba, sınıflandırıcı ince karar verir.
    });
  }
});
