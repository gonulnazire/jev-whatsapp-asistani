// Hap etiketi biçimlendirme testleri.
//
// Hapın çizimi (Shadow DOM, zamanlayıcılar) tarayıcı gerektirdiği için
// pipeline.test.js ve elle doğrulanıyor. Ama etiket METNİ saf bir fonksiyon ve
// kullanıcının gördüğü tek şey o; bu yüzden ayrı testi var.
//
// Aşama 3'te imza değişti: artık ham ipuçları değil, datetime-tr'nin
// çözümlediği etkinlik veriliyor. Böylece etiket gerçek tarihi gösteriyor.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { formatPillLabel } from "../src/content/pill-bar.js";

describe("formatPillLabel: kesin zaman", () => {
  test("gün ve saati birlikte gösterir", () => {
    const label = formatPillLabel({
      dayLabel: "Yarın",
      timeLabel: "19:00",
      allDay: false,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (Yarın 19:00)");
  });

  test("tarih etiketini olduğu gibi kullanır", () => {
    const label = formatPillLabel({
      dayLabel: "8 Aralık",
      timeLabel: "20:30",
      allDay: false,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (8 Aralık 20:30)");
  });
});

describe("formatPillLabel: belirsizlik uyarıları", () => {
  test("saat hiç yoksa kullanıcıyı uyarır", () => {
    // CLAUDE.md Aşama 3: belirsiz saatte "saat?" uyarısı gösterilir.
    const label = formatPillLabel({
      dayLabel: "Cuma",
      timeLabel: null,
      allDay: true,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (Cuma, saat?)");
  });

  test("saat tahmin edildiyse tahmini soru işaretiyle gösterir", () => {
    // Tahmini saklamıyoruz: kullanıcı neyin önerildiğini görüp karar veriyor.
    const label = formatPillLabel({
      dayLabel: "Yarın",
      timeLabel: "19:00",
      allDay: false,
      ambiguousHour: true,
    });

    assert.equal(label, "Takvime Ekle (Yarın 19:00?)");
  });
});

describe("formatPillLabel: eksik veri", () => {
  test("etkinlik yoksa yalın etiket döner", () => {
    assert.equal(formatPillLabel(undefined), "Takvime Ekle");
    assert.equal(formatPillLabel(null), "Takvime Ekle");
    assert.equal(formatPillLabel({}), "Takvime Ekle");
  });

  test("gün etiketi yoksa yalnızca saati gösterir", () => {
    const label = formatPillLabel({
      dayLabel: null,
      timeLabel: "19:00",
      allDay: false,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (19:00)");
  });
});
