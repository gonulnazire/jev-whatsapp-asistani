// Jev istemcisi testleri.
//
// Jev API belgeleri henüz elimizde yok. Bu yüzden istemci iki parçaya ayrıldı:
//
//   BİLİNEN (yazıldı ve test edildi): zaman aşımı, HTTP hata yönetimi,
//     yanıtın şekil doğrulaması, ve Jev'e giden alanların kısıtlanması.
//   BİLİNMEYEN (belgeler gelince doldurulacak): buildJevRequest ve
//     parseJevResponse. İkisi de şimdilik JevSchemaUnknownError atıyor.
//
// Testler bilinmeyen parçaları enjekte ederek bilinen boru hattını
// doğruluyor. Bu bir mock değil, bağımlılık enjeksiyonu: istemcinin sözleşmesi
// "bana istek kurucu ve yanıt ayrıştırıcı ver" biçiminde tanımlı.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  createJevClient,
  buildJevRequest,
  parseJevResponse,
  assertClassification,
  toJevState,
  JevSchemaUnknownError,
  JevTimeoutError,
  JevHttpError,
  JevResponseError,
  DEFAULT_TIMEOUT_MS,
} from "../src/background/jev-client.js";

const MESSAGE = {
  text: "Yarın saat 19:00'da buluşalım mı?",
  sentAt: Date.parse("2026-12-01T10:00:00+03:00"),
  locale: "tr-TR",
};

const CONFIG = {
  endpoint: "https://api.ornek.com/v1/ask",
  apiKey: "test-anahtari",
};

/** Çalışan bir sahte şema: gerçek şema gelene kadar testlerin ihtiyacı. */
const workingSchema = {
  buildRequest: ({ state, endpoint, apiKey }) => ({
    url: endpoint,
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ state }),
  }),
  parseResponse: () => ({
    intent: "meeting",
    confidence: 0.91,
    entities: { dateHints: [], timeHints: [] },
  }),
};

/** Verilen yanıtı döndüren sahte fetch. */
function fakeFetch(response) {
  return async () => response;
}

function jsonResponse(payload, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => payload };
}

describe("şema bilinmiyor sınırı", () => {
  test("buildJevRequest açıkça JevSchemaUnknownError atar", () => {
    assert.throws(
      () => buildJevRequest({ state: {}, endpoint: CONFIG.endpoint, apiKey: "x" }),
      JevSchemaUnknownError
    );
  });

  test("hata mesajı ne yapılması gerektiğini söyler", () => {
    // Bu hata konsolda görülecek; ne eksik olduğunu anlatmalı.
    try {
      buildJevRequest({ state: {}, endpoint: CONFIG.endpoint, apiKey: "x" });
      assert.fail("hata atmalıydı");
    } catch (error) {
      assert.match(error.message, /belge/i, error.message);
    }
  });

  test("parseJevResponse de JevSchemaUnknownError atar", () => {
    assert.throws(() => parseJevResponse({}), JevSchemaUnknownError);
  });

  test("varsayılan istemci şema hatası verir, yani mock'a düşülür", async () => {
    const client = createJevClient({ ...CONFIG, fetchImpl: fakeFetch(jsonResponse({})) });

    await assert.rejects(() => client.classify(MESSAGE), JevSchemaUnknownError);
  });
});

describe("toJevState: Jev'e ne gönderiliyor", () => {
  test("yalnızca metin, gönderilme zamanı ve dil gönderilir", () => {
    const state = toJevState(MESSAGE);

    assert.deepEqual(Object.keys(state).sort(), ["locale", "sentAt", "text"]);
  });

  test("fazladan alanlar atılır", () => {
    // Gizlilik kuralı 4: gönderen adı, numara, sohbet adı ASLA gönderilmez.
    // İleride message nesnesine böyle bir alan eklenirse burada durur.
    const state = toJevState({
      ...MESSAGE,
      senderName: "Ahmet",
      phone: "905551112233",
      chatName: "Aile",
      id: "3EB0AAAA",
    });

    assert.deepEqual(Object.keys(state).sort(), ["locale", "sentAt", "text"]);
    assert.ok(!JSON.stringify(state).includes("Ahmet"), "gönderen adı sızdı");
    assert.ok(!JSON.stringify(state).includes("905551112233"), "numara sızdı");
    assert.ok(!JSON.stringify(state).includes("Aile"), "sohbet adı sızdı");
  });

  test("dil verilmezse tr-TR varsayılır", () => {
    assert.equal(toJevState({ text: "x", sentAt: 1 }).locale, "tr-TR");
  });
});

describe("zaman aşımı", () => {
  test("varsayılan zaman aşımı bir saniye", () => {
    // CLAUDE.md: jev-client 1 sn zaman aşımı.
    assert.equal(DEFAULT_TIMEOUT_MS, 1000);
  });

  test("yanıt gelmezse JevTimeoutError atar", async () => {
    // Hiç çözülmeyen fetch: yalnızca abort sinyaliyle sonlanır.
    const hangingFetch = (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError"))
        );
      });

    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      timeoutMs: 50,
      fetchImpl: hangingFetch,
    });

    await assert.rejects(() => client.classify(MESSAGE), JevTimeoutError);
  });

  test("zaman aşımı süresinde biten istek başarılı olur", async () => {
    const slowButFine = async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return jsonResponse({});
    };

    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      timeoutMs: 200,
      fetchImpl: slowButFine,
    });

    const result = await client.classify(MESSAGE);

    assert.equal(result.intent, "meeting");
  });
});

describe("HTTP hataları", () => {
  test("200 olmayan yanıtta JevHttpError atar", async () => {
    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      fetchImpl: fakeFetch(jsonResponse({}, { ok: false, status: 401 })),
    });

    await assert.rejects(() => client.classify(MESSAGE), JevHttpError);
  });

  test("hata, durum kodunu taşır", async () => {
    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      fetchImpl: fakeFetch(jsonResponse({}, { ok: false, status: 429 })),
    });

    await assert.rejects(
      () => client.classify(MESSAGE),
      (error) => error.status === 429
    );
  });

  test("hata mesajı API anahtarını içermez", async () => {
    // Hatalar konsola yazılıyor; anahtar oraya düşmemeli.
    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      fetchImpl: fakeFetch(jsonResponse({}, { ok: false, status: 401 })),
    });

    try {
      await client.classify(MESSAGE);
      assert.fail("hata atmalıydı");
    } catch (error) {
      assert.ok(
        !`${error.message}${error.stack}`.includes("test-anahtari"),
        "anahtar hata mesajına sızdı"
      );
    }
  });

  test("ağ hatası olduğu gibi yükselir", async () => {
    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    });

    await assert.rejects(() => client.classify(MESSAGE), TypeError);
  });
});

describe("assertClassification: yanıtın şekli", () => {
  test("geçerli sonucu kabul eder", () => {
    const valid = { intent: "meeting", confidence: 0.8, entities: {} };

    assert.equal(assertClassification(valid), valid);
  });

  test("none niyetini de kabul eder", () => {
    assert.doesNotThrow(() =>
      assertClassification({ intent: "none", confidence: 0, entities: {} })
    );
  });

  test("tanınmayan niyeti reddeder", () => {
    assert.throws(
      () => assertClassification({ intent: "payment", confidence: 1, entities: {} }),
      JevResponseError
    );
  });

  test("aralık dışı güven skorunu reddeder", () => {
    assert.throws(
      () => assertClassification({ intent: "meeting", confidence: 1.5, entities: {} }),
      JevResponseError
    );
    assert.throws(
      () => assertClassification({ intent: "meeting", confidence: -1, entities: {} }),
      JevResponseError
    );
  });

  test("eksik alanları reddeder", () => {
    assert.throws(() => assertClassification({ intent: "meeting" }), JevResponseError);
    assert.throws(() => assertClassification(null), JevResponseError);
  });

  test("entities yoksa boş nesneye tamamlar", () => {
    // Jev varlık döndürmezse bu bir hata değil; hap yine gösterilebilir.
    const result = assertClassification({
      intent: "meeting",
      confidence: 0.8,
      entities: {},
    });

    assert.deepEqual(result.entities, {});
  });
});

describe("istemci boru hattı", () => {
  test("şema doğruysa sınıflandırmayı döndürür", async () => {
    const client = createJevClient({
      ...CONFIG,
      ...workingSchema,
      fetchImpl: fakeFetch(jsonResponse({ herhangi: "sey" })),
    });

    const result = await client.classify(MESSAGE);

    assert.equal(result.intent, "meeting");
    assert.equal(result.confidence, 0.91);
  });

  test("istek kurucuya yalnızca sınırlanmış durum verilir", async () => {
    const seen = [];

    const client = createJevClient({
      ...CONFIG,
      buildRequest: (args) => {
        seen.push(args);
        return workingSchema.buildRequest(args);
      },
      parseResponse: workingSchema.parseResponse,
      fetchImpl: fakeFetch(jsonResponse({})),
    });

    await client.classify({ ...MESSAGE, senderName: "Ahmet" });

    assert.deepEqual(Object.keys(seen[0].state).sort(), ["locale", "sentAt", "text"]);
  });

  test("bozuk yanıtı ayrıştırıcı geçirse bile şekil kontrolü yakalar", async () => {
    const client = createJevClient({
      ...CONFIG,
      buildRequest: workingSchema.buildRequest,
      parseResponse: () => ({ intent: "evet", confidence: "yuksek" }),
      fetchImpl: fakeFetch(jsonResponse({})),
    });

    await assert.rejects(() => client.classify(MESSAGE), JevResponseError);
  });

  test("istek kurucunun verdiği url, yöntem ve başlıklar kullanılır", async () => {
    const calls = [];

    const client = createJevClient({
      ...CONFIG,
      buildRequest: () => ({
        url: "https://api.ornek.com/v2/sor",
        method: "PUT",
        headers: { "x-ozel": "1" },
        body: "{}",
      }),
      parseResponse: workingSchema.parseResponse,
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return jsonResponse({});
      },
    });

    await client.classify(MESSAGE);

    assert.equal(calls[0].url, "https://api.ornek.com/v2/sor");
    assert.equal(calls[0].options.method, "PUT");
    assert.equal(calls[0].options.headers["x-ozel"], "1");
  });
});
