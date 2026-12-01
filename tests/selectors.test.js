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

import { queryFirst, SELECTORS } from "../src/content/selectors.js";

/** Verilen eşlemeye göre cevap veren sahte bir DOM kökü üretir. */
function fakeRoot(matches) {
  return {
    querySelector(selector) {
      return Object.prototype.hasOwnProperty.call(matches, selector)
        ? matches[selector]
        : null;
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
});
