// Jev sınıflandırıcı adaptörü testleri.
//
// Bu adaptör content script tarafında çalışır ve Jev'i KENDİSİ çağırmaz;
// service worker'a sorar. Nedeni CLAUDE.md mimarisi: ağ isteği ve API
// anahtarı yalnızca service worker'da.
//
// Burada test edilen iki şey var:
//   1. Service worker'a yalnızca izin verilen alanların gitmesi (gizlilik).
//   2. Service worker'a ulaşılamadığında yerel mock'a düşülmesi (dayanıklılık).

import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";

import * as jevClassifier from "../src/intent/jev-classifier.js";

const MESSAGE = {
  text: "Yarın saat 19:00'da buluşalım mı?",
  sentAt: Date.parse("2026-12-01T10:00:00+03:00"),
  locale: "tr-TR",
};

/** chrome.runtime.sendMessage'ı taklit eder ve çağrıları kaydeder. */
function stubRuntime(handler) {
  const calls = [];

  globalThis.chrome = {
    runtime: {
      sendMessage: async (payload) => {
        calls.push(payload);
        return handler(payload);
      },
    },
  };

  return calls;
}

afterEach(() => {
  delete globalThis.chrome;
});

describe("sözleşme", () => {
  test("adaptör adı jev", () => {
    assert.equal(jevClassifier.name, "jev");
  });

  test("classify fonksiyonu var", () => {
    assert.equal(typeof jevClassifier.classify, "function");
  });
});

describe("service worker'a iletme", () => {
  test("CLASSIFY tipiyle mesaj gönderir", async () => {
    const calls = stubRuntime(() => ({
      ok: true,
      source: "jev",
      result: { intent: "meeting", confidence: 0.9, entities: {} },
    }));

    await jevClassifier.classify(MESSAGE);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].type, "CLASSIFY");
  });

  test("yalnızca metin, zaman ve dil gönderir", async () => {
    // Gizlilik kuralı 4: gönderen adı, numara, sohbet adı gönderilmez.
    const calls = stubRuntime(() => ({
      ok: true,
      result: { intent: "none", confidence: 0, entities: {} },
    }));

    await jevClassifier.classify({
      ...MESSAGE,
      senderName: "Ahmet",
      id: "3EB0AAAA",
      direction: "in",
    });

    assert.deepEqual(
      Object.keys(calls[0].message).sort(),
      ["locale", "sentAt", "text"]
    );
    assert.ok(
      !JSON.stringify(calls[0]).includes("Ahmet"),
      "gönderen adı service worker'a gitti"
    );
  });

  test("service worker'ın sonucunu döndürür", async () => {
    stubRuntime(() => ({
      ok: true,
      source: "jev",
      result: { intent: "meeting", confidence: 0.93, entities: { x: 1 } },
    }));

    const result = await jevClassifier.classify(MESSAGE);

    assert.equal(result.confidence, 0.93);
  });
});

describe("dayanıklılık: yerel mock'a düşme", () => {
  // Service worker zaten kendi içinde mock'a düşüyor. Buradaki ikinci katman
  // service worker'a HİÇ ulaşılamadığı durum için: eklenti güncellendiğinde
  // ya da devre dışı bırakıldığında sayfada kalan content script
  // "Extension context invalidated" hatası alır. Hap arayüzü ölmemeli.

  test("sendMessage hata verirse yerel mock kullanılır", async () => {
    stubRuntime(() => {
      throw new Error("Extension context invalidated");
    });

    const result = await jevClassifier.classify(MESSAGE);

    // Mock bu mesajı buluşma sayar.
    assert.equal(result.intent, "meeting");
    assert.ok(result.confidence >= 0.7);
  });

  test("yanıt beklenen şekilde değilse yerel mock kullanılır", async () => {
    stubRuntime(() => ({ ok: false, error: "bir şey ters gitti" }));

    const result = await jevClassifier.classify(MESSAGE);

    assert.equal(result.intent, "meeting");
  });

  test("yanıt hiç gelmezse yerel mock kullanılır", async () => {
    stubRuntime(() => undefined);

    const result = await jevClassifier.classify(MESSAGE);

    assert.equal(result.intent, "meeting");
  });

  test("chrome hiç yoksa yerel mock kullanılır", async () => {
    delete globalThis.chrome;

    const result = await jevClassifier.classify(MESSAGE);

    assert.equal(result.intent, "meeting");
  });
});
