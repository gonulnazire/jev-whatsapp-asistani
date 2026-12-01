// Sınıflandırıcı arayüzü (adaptör deseni) birim testleri.
//
// Bu dosyanın asıl amacı bir sözleşmeyi kilitlemek: Aşama 4'te mock'un yerine
// Jev takıldığında arayüzü çağıran kod (content script) hiç değişmemeli.
// Testler bu yüzden davranışa değil, sözleşmeye odaklanıyor.

import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";

import {
  classify,
  useClassifier,
  resetClassifier,
  activeClassifierName,
  isActionable,
  CONFIDENCE_THRESHOLD,
} from "../src/intent/classifier.js";

const SENT_AT = new Date("2026-12-01T10:00:00+03:00").getTime();

function message(text) {
  return { text, sentAt: SENT_AT, locale: "tr-TR" };
}

// Her testten sonra varsayılana dönüyoruz; aksi halde bir testte takılan
// sahte adaptör diğer testlere sızar.
afterEach(() => {
  resetClassifier();
});

describe("classifier: varsayılan adaptör", () => {
  test("hiçbir şey takılmadığında mock sınıflandırıcıyı kullanır", async () => {
    const result = await classify(message("Yarın saat 19:00'da buluşalım"));

    assert.equal(result.intent, "meeting");
  });

  test("etkin adaptörün adını bildirir", () => {
    assert.equal(activeClassifierName(), "mock");
  });
});

describe("classifier: adaptör değiştirme", () => {
  test("takılan adaptöre delege eder", async () => {
    const calls = [];
    useClassifier({
      name: "fake",
      classify(input) {
        calls.push(input.text);
        return { intent: "meeting", confidence: 0.91, entities: {} };
      },
    });

    const result = await classify(message("merhaba"));

    assert.equal(result.confidence, 0.91);
    assert.deepEqual(calls, ["merhaba"]);
    assert.equal(activeClassifierName(), "fake");
  });

  test("asenkron adaptörü de bekler", async () => {
    // Jev uzak bir API olduğu için gerçek adaptör Promise dönecek.
    useClassifier({
      name: "async-fake",
      async classify() {
        return { intent: "none", confidence: 0.1, entities: {} };
      },
    });

    const result = await classify(message("merhaba"));

    assert.equal(result.intent, "none");
  });

  test("classify fonksiyonu olmayan adaptörü reddeder", () => {
    assert.throws(
      () => useClassifier({ name: "bozuk" }),
      /classify/,
      "sözleşmeyi karşılamayan adaptör kabul edilmemeli"
    );
  });

  test("resetClassifier varsayılana döndürür", async () => {
    useClassifier({ name: "fake", classify: () => ({ intent: "meeting", confidence: 1, entities: {} }) });
    resetClassifier();

    assert.equal(activeClassifierName(), "mock");
  });
});

describe("classifier: gösterim eşiği", () => {
  test("eşik 0.7", () => {
    assert.equal(CONFIDENCE_THRESHOLD, 0.7);
  });

  test("eşiği geçen buluşma sonucu eyleme dönüştürülebilir", () => {
    assert.equal(
      isActionable({ intent: "meeting", confidence: 0.8, entities: {} }),
      true
    );
  });

  test("eşiğin tam üstündeki değeri kabul eder", () => {
    assert.equal(
      isActionable({ intent: "meeting", confidence: 0.7, entities: {} }),
      true
    );
  });

  test("eşiğin altındaki buluşma sonucunu reddeder", () => {
    assert.equal(
      isActionable({ intent: "meeting", confidence: 0.69, entities: {} }),
      false
    );
  });

  test("niyet yoksa güven skoru yüksek olsa da reddeder", () => {
    assert.equal(
      isActionable({ intent: "none", confidence: 0.99, entities: {} }),
      false
    );
  });

  test("tanımsız sonucu reddeder", () => {
    assert.equal(isActionable(undefined), false);
  });
});
