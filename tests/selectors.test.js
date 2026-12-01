// Seçici yedekleme zinciri testleri.
//
// WhatsApp DOM'u haber vermeden değişiyor. Bu yüzden her hedef için tek bir
// seçici değil, sırayla denenen bir aday listesi tutuyoruz. Buradaki testler
// o "sırayla dene, ilk tutanı kullan" mantığını doğruluyor.
//
// Not: gerçek DOM yerine querySelector'ı olan sahte bir kök veriyoruz.
// Bu bir mock değil, bağımlılık enjeksiyonu: fonksiyonun sözleşmesi
// "querySelector'ı olan bir şey ver" biçiminde tanımlı.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  queryFirst,
  queryAllFirst,
  SELECTORS,
  MESSAGE_DIRECTION_CLASSES,
} from "../src/content/selectors.js";

/** Verilen eşlemeye göre cevap veren sahte bir DOM kökü üretir. */
function fakeRoot(matches) {
  return {
    querySelector(selector) {
      return Object.prototype.hasOwnProperty.call(matches, selector)
        ? matches[selector]
        : null;
    },
    querySelectorAll(selector) {
      return Object.prototype.hasOwnProperty.call(matches, selector)
        ? matches[selector]
        : [];
    },
  };
}

describe("queryFirst", () => {
  test("eşleşen ilk seçicinin sonucunu döndürür", () => {
    const node = { id: "bulundu" };
    const root = fakeRoot({ ".ikinci": node });

    assert.equal(queryFirst([".birinci", ".ikinci"], root), node);
  });

  test("adayları verilen sırada dener", () => {
    const first = { id: "birinci" };
    const second = { id: "ikinci" };
    const root = fakeRoot({ ".birinci": first, ".ikinci": second });

    assert.equal(queryFirst([".birinci", ".ikinci"], root), first);
  });

  test("hiçbir aday tutmazsa null döndürür", () => {
    assert.equal(queryFirst([".yok", ".bu da yok"], fakeRoot({})), null);
  });

  test("boş aday listesinde null döndürür", () => {
    assert.equal(queryFirst([], fakeRoot({})), null);
  });

  test("kök yoksa hata vermez", () => {
    assert.equal(queryFirst([".bir"], null), null);
  });
});

describe("queryAllFirst", () => {
  test("boş olmayan ilk sonucu döndürür", () => {
    const nodes = [{ id: "a" }, { id: "b" }];
    const root = fakeRoot({ ".bos": [], ".dolu": nodes });

    assert.deepEqual(queryAllFirst([".bos", ".dolu"], root), nodes);
  });

  test("sonucu her zaman gerçek bir dizi olarak verir", () => {
    // Tarayıcıda querySelectorAll NodeList döndürür; çağıran taraf map/filter
    // kullanabilsin diye diziye çeviriyoruz.
    const root = fakeRoot({ ".dolu": [{ id: "a" }] });

    assert.ok(Array.isArray(queryAllFirst([".dolu"], root)));
  });

  test("hiçbir aday tutmazsa boş dizi döndürür", () => {
    assert.deepEqual(queryAllFirst([".yok"], fakeRoot({})), []);
  });

  test("kök yoksa boş dizi döndürür", () => {
    assert.deepEqual(queryAllFirst([".bir"], null), []);
  });
});

describe("MESSAGE_DIRECTION_CLASSES", () => {
  test("gelen ve giden için sınıf adları tanımlı", () => {
    // Yön ayrımı öncelikle data-id ile yapılıyor; bunlar yedek.
    assert.equal(typeof MESSAGE_DIRECTION_CLASSES.in, "string");
    assert.equal(typeof MESSAGE_DIRECTION_CLASSES.out, "string");
  });
});

describe("SELECTORS sözlüğü", () => {
  test("her hedef için en az bir aday seçici var", () => {
    for (const [target, candidates] of Object.entries(SELECTORS)) {
      assert.ok(
        Array.isArray(candidates) && candidates.length > 0,
        `${target} için aday seçici listesi boş`
      );
    }
  });

  test("hapın ihtiyaç duyduğu hedefler tanımlı", () => {
    // Aşama 1 hapı çizmek için bu üçüne muhtaç.
    for (const target of ["chatPanel", "composerFooter", "messageInput"]) {
      assert.ok(target in SELECTORS, `${target} tanımlı olmalı`);
    }
  });

  test("mesaj yakalamanın ihtiyaç duyduğu hedefler tanımlı", () => {
    // Aşama 2: observer ve okuyucu bunlara muhtaç.
    for (const target of ["messageList", "messageElement", "messageText", "prePlainText"]) {
      assert.ok(target in SELECTORS, `${target} tanımlı olmalı`);
    }
  });
});
