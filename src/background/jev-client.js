// Jev API istemcisi — İSKELET.
//
// ════════════════════════════════════════════════════════════════════════
//  BELGELER HENÜZ ELİMİZDE YOK. Doldurulacak tek iki yer:
//     buildJevRequest()   → istek nasıl kurulur (adres, başlıklar, gövde)
//     parseJevResponse()  → yanıt Classification'a nasıl çevrilir
//  İkisi de şu an JevSchemaUnknownError atıyor. Service worker bu hatayı
//  yakalayıp mock'a düştüğü için eklenti çalışmaya devam ediyor.
// ════════════════════════════════════════════════════════════════════════
//
// Bu dosya neden yalnızca service worker'da çalışır (CLAUDE.md mimarisi):
//   1. CORS — WhatsApp sayfasından yapılan istek engellenirdi.
//   2. Güvenlik — API anahtarı content script'e hiç inmemeli (kural 5).
//
// Şema dışındaki her şey yazıldı ve test edildi: zaman aşımı, HTTP hataları,
// yanıtın şekil doğrulaması ve Jev'e giden alanların kısıtlanması.

/** CLAUDE.md: Jev çağrısı 1 saniyede zaman aşımına uğrar. */
export const DEFAULT_TIMEOUT_MS = 1000;

// --- Hata türleri --------------------------------------------------------
//
// Ayrı türler olması önemli: service worker hangi hatada ne yapacağını
// (mock'a düş, kullanıcıyı uyar, sessiz geç) türe bakarak ayırt edebilsin.

/** Şema henüz yazılmadı. Beklenen durum, bir arıza değil. */
export class JevSchemaUnknownError extends Error {
  constructor(message) {
    super(message);
    this.name = "JevSchemaUnknownError";
  }
}

/** Jev zamanında cevap vermedi. */
export class JevTimeoutError extends Error {
  constructor(timeoutMs) {
    super(`Jev ${timeoutMs} ms içinde yanıt vermedi.`);
    this.name = "JevTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

/** Jev 2xx dışında bir durum kodu döndürdü. */
export class JevHttpError extends Error {
  constructor(status) {
    // DİKKAT: mesaja API anahtarı ya da uç nokta adresi yazılmıyor.
    // Bu hata konsola düşecek.
    super(`Jev isteği başarısız (HTTP ${status}).`);
    this.name = "JevHttpError";
    this.status = status;
  }
}

/** Jev'in yanıtı beklenen şekilde değil. */
export class JevResponseError extends Error {
  constructor(message) {
    super(message);
    this.name = "JevResponseError";
  }
}

// --- Jev'e gönderilen veri ----------------------------------------------

/**
 * Mesajdan Jev'e gönderilecek durumu (state) kurar.
 *
 * GİZLİLİK — bu fonksiyon bir kapıdır (CLAUDE.md kural 4):
 * Jev'e yalnızca mesaj metni, gönderilme zamanı ve dil gider. Gönderen adı,
 * telefon numarası ve sohbet adı ASLA gönderilmez.
 *
 * Alanları tek tek seçerek kopyalıyoruz, spread (...) kullanmıyoruz. Nedeni:
 * ileride biri message nesnesine yeni bir alan eklerse (ör. gönderen adı),
 * spread onu sessizce Jev'e taşırdı. Bu haliyle yeni alanlar burada durur.
 *
 * @param {{ text: string, sentAt: number, locale?: string }} message
 */
export function toJevState(message) {
  return {
    text: message?.text ?? "",
    sentAt: message?.sentAt ?? null,
    locale: message?.locale ?? "tr-TR",
  };
}

// --- ŞEMA: doldurulacak iki fonksiyon -----------------------------------

/**
 * Jev isteğini kurar.
 *
 * ŞEMA BİLİNMİYOR. Belgeler geldiğinde burada şunlar netleşecek:
 *   - uç nokta yolu ve HTTP yöntemi
 *   - kimlik doğrulama (Authorization başlığı mı, x-api-key mi, sorgu mu)
 *   - state ve questions gövdede nasıl kodlanıyor
 *
 * CLAUDE.md'deki tasarım taslağı (gerçek şemaya göre uyarlanacak):
 *   state     = { text, sent_at, locale: "tr-TR" }
 *   questions = [
 *     { id: "intent",            options: ["meeting", "none"] },
 *     { id: "has_specific_time", options: ["yes", "no"] },
 *   ]
 *
 * @param {{ state: object, endpoint: string, apiKey: string }} args
 * @returns {{ url: string, method: string, headers: object, body: string }}
 */
export function buildJevRequest(_args) {
  throw new JevSchemaUnknownError(
    "Jev istek şeması yazılmadı. Doldurmak için gereken belgeler: uç nokta " +
      "adresi, kimlik doğrulama yöntemi, state/questions şeması ve kota. " +
      "src/background/jev-client.js içindeki buildJevRequest() doldurulacak."
  );
}

/**
 * Jev yanıtını ortak Classification biçimine çevirir.
 *
 * ŞEMA BİLİNMİYOR. Jev serbest metin üretmiyor; olasılık dağılımı, puan ya da
 * seçeneklerden biri dönüyor. Belgeler geldiğinde burada şunlar netleşecek:
 *   - intent sorusunun cevabı nerede duruyor
 *   - güven skoru olasılık dağılımından mı okunuyor, ayrı bir alan mı
 *   - varlıklar (tarih/saat) Jev'den geliyor mu, yoksa datetime-tr mi çözecek
 *
 * @param {unknown} _payload Jev'in JSON yanıtı
 * @returns {{ intent: "meeting"|"none", confidence: number, entities: object }}
 */
export function parseJevResponse(_payload) {
  throw new JevSchemaUnknownError(
    "Jev yanıt şeması yazılmadı. src/background/jev-client.js içindeki " +
      "parseJevResponse() doldurulacak."
  );
}

// --- Yanıt doğrulama ----------------------------------------------------

/**
 * Sonucun ortak sözleşmeye uyduğunu doğrular.
 *
 * Neden ayrı bir kontrol: parseJevResponse yazıldıktan sonra bile Jev
 * beklenmedik bir şey döndürebilir (sürüm değişikliği, kota hatası gövdesi).
 * Bozuk bir sonucun arayüze kadar gidip hapta saçma bir tarih göstermesi
 * yerine burada durup mock'a düşmek daha iyi.
 *
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function assertClassification(value) {
  if (!value || typeof value !== "object") {
    throw new JevResponseError("Jev yanıtı bir nesne değil.");
  }

  if (value.intent !== "meeting" && value.intent !== "none") {
    throw new JevResponseError(
      `Tanınmayan intent değeri: ${JSON.stringify(value.intent)}`
    );
  }

  if (
    typeof value.confidence !== "number" ||
    !Number.isFinite(value.confidence) ||
    value.confidence < 0 ||
    value.confidence > 1
  ) {
    throw new JevResponseError(
      `confidence 0 ile 1 arasında bir sayı olmalı: ${JSON.stringify(value.confidence)}`
    );
  }

  if (!value.entities || typeof value.entities !== "object") {
    return { ...value, entities: {} };
  }

  return value;
}

// --- İstemci -------------------------------------------------------------

/**
 * Jev istemcisi kurar.
 *
 * fetchImpl, buildRequest ve parseResponse enjekte edilebilir. Bu test için
 * açılmış bir kanca değil, gerçek bir ihtiyaç: şema bilinmediği için
 * varsayılan kurucu/ayrıştırıcı hata atıyor ve boru hattının geri kalanını
 * ancak çalışan birer örnek vererek doğrulayabiliyoruz.
 *
 * @param {Object} config
 * @param {string} config.endpoint
 * @param {string} config.apiKey
 * @param {number} [config.timeoutMs]
 * @param {typeof fetch} [config.fetchImpl]
 * @param {typeof buildJevRequest} [config.buildRequest]
 * @param {typeof parseJevResponse} [config.parseResponse]
 */
export function createJevClient({
  endpoint,
  apiKey,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  buildRequest = buildJevRequest,
  parseResponse = parseJevResponse,
}) {
  return {
    /**
     * Mesajı Jev'e sorar.
     *
     * @param {{ text: string, sentAt: number, locale?: string }} message
     * @returns {Promise<{ intent: "meeting"|"none", confidence: number, entities: object }>}
     */
    async classify(message) {
      const state = toJevState(message);

      // Şema hatası buradan yükselir ve service worker mock'a düşer.
      const request = buildRequest({ state, endpoint, apiKey });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response;
      try {
        response = await fetchImpl(request.url, {
          method: request.method,
          headers: request.headers,
          body: request.body,
          signal: controller.signal,
        });
      } catch (error) {
        // Abort ile biten istek zaman aşımıdır; başka hatalar olduğu gibi
        // yükselir ki service worker gerçek nedeni görebilsin.
        if (controller.signal.aborted) throw new JevTimeoutError(timeoutMs);
        throw error;
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) throw new JevHttpError(response.status);

      const payload = await response.json();

      return assertClassification(parseResponse(payload));
    },
  };
}
