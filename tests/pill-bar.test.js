// Hap etiketi biçimlendirme testleri.
//
// Hapın çizimi (Shadow DOM, zamanlayıcılar) tarayıcı gerektirdiği için elle
// doğrulanıyor. Ama etiket METNİ saf bir fonksiyon ve kullanıcının gördüğü
// tek şey o; bu yüzden testi var.
//
// Aşama 1'de etiket, mock'un bulduğu ham ipuçlarından kuruluyor. Aşama 3'te
// datetime-tr.js gerçek tarihi çözdüğünde bu fonksiyon ona göre güncellenecek.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { formatPillLabel } from "../src/content/pill-bar.js";

describe("formatPillLabel", () => {
  test("tarih ve saat varsa ikisini birlikte gösterir", () => {
    const label = formatPillLabel({ dateHints: ["yarın"], timeHints: ["19:00"] });

    assert.equal(label, "Takvime Ekle (Yarın 19:00)");
  });

  test("yalnızca saat varsa saati gösterir", () => {
    const label = formatPillLabel({ dateHints: [], timeHints: ["19:00"] });

    assert.equal(label, "Takvime Ekle (19:00)");
  });

  test("saat belirsizse kullanıcıyı uyarır", () => {
    // CLAUDE.md Aşama 3: belirsiz saatte "saat?" uyarısı gösterilir.
    const label = formatPillLabel({ dateHints: ["salı"], timeHints: [] });

    assert.equal(label, "Takvime Ekle (Salı, saat?)");
  });

  test("hiç ipucu yoksa yalın etiket döner", () => {
    assert.equal(formatPillLabel({ dateHints: [], timeHints: [] }), "Takvime Ekle");
  });

  test("varlıklar eksikse çökmez", () => {
    assert.equal(formatPillLabel(undefined), "Takvime Ekle");
    assert.equal(formatPillLabel({}), "Takvime Ekle");
  });

  test("tarih ipucunu Türkçe kurallarıyla büyük harfe çevirir", () => {
    // "ı" harfinin büyüğü "I" değil; İngilizce dönüşüm "Islı" gibi hatalar yapar.
    const label = formatPillLabel({ dateHints: ["ılık gün"], timeHints: [] });

    assert.ok(label.startsWith("Takvime Ekle (I"), `gelen: ${label}`);
  });
});
