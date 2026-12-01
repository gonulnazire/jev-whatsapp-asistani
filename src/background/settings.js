// Ayarlar.
//
// Neden ayrı bir dosya (CLAUDE.md klasör listesinde yok):
// service-worker.js'in en üst düzeyinde chrome.runtime dinleyicileri var, bu
// yüzden o dosya Node'da import edilemiyor ve içindeki mantık test edilemiyor.
// Ayarların saf kısmını buraya alınca hem test edilebiliyor hem de service
// worker yalnızca "mesajı al, işi yap" işine odaklanıyor.
//
// GİZLİLİK SINIRI — bu dosyanın en önemli parçası publicSettings():
// API anahtarı yalnızca service worker'da kalır (CLAUDE.md kural 5). Content
// script ayarları mesajla ister ve publicSettings()'in döndürdüğünü alır.
// Yani anahtarın content script'e inmemesi kod yapısıyla garanti; kimsenin
// "unutmamaya dikkat etmesi" gerekmiyor.

/** chrome.storage.local içinde ayarların tutulduğu anahtar. */
export const STORAGE_KEY = "settings";

/**
 * Varsayılanlar.
 *
 * jevEnabled neden false: CLAUDE.md kural 4, bu anahtar kapalıyken eklenti
 * hiçbir ağ isteği yapmaz. Kurulumdan hemen sonra kullanıcıya sormadan veri
 * dışarıya çıkmasın diye varsayılan kapalı.
 */
export const DEFAULT_SETTINGS = Object.freeze({
  /** Eklenti bütünüyle açık mı. */
  extensionEnabled: true,
  /** Jev analizi açık mı (kapalıysa yalnızca yerel mock çalışır). */
  jevEnabled: false,
  /** Jev API uç noktası. Belgeler elimizde olmadığı için kullanıcı giriyor. */
  jevEndpoint: "",
  /** API anahtarı. ASLA content script'e gönderilmez. */
  jevApiKey: "",
});

/**
 * Depolamadan okunan ham değeri güvenli bir ayar nesnesine çevirir.
 *
 * Neden gerekli: depolama elle düzenlenebilir, eski bir sürümden kalmış
 * olabilir ya da hiç yazılmamış olabilir. Tip zorlaması ve bilinmeyen
 * alanların atılması, bozuk verinin akışa girmesini engelliyor.
 *
 * @param {unknown} raw
 * @returns {typeof DEFAULT_SETTINGS}
 */
export function normalizeSettings(raw) {
  const source = raw && typeof raw === "object" ? raw : {};

  return {
    extensionEnabled:
      "extensionEnabled" in source
        ? Boolean(source.extensionEnabled)
        : DEFAULT_SETTINGS.extensionEnabled,
    jevEnabled:
      "jevEnabled" in source
        ? Boolean(source.jevEnabled)
        : DEFAULT_SETTINGS.jevEnabled,
    jevEndpoint: trimString(source.jevEndpoint),
    jevApiKey: trimString(source.jevApiKey),
  };
}

function trimString(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Adresin kaynağını (origin) döndürür; https değilse null.
 *
 * Neden yalnızca https: API anahtarı istek başlığında gidiyor, şifrelenmemiş
 * bir bağlantıda bu anahtarı ağdaki herkese vermek olurdu.
 *
 * @param {string} [endpoint]
 * @returns {string|null}
 */
export function originOf(endpoint) {
  if (typeof endpoint !== "string" || endpoint.trim() === "") return null;

  try {
    const url = new URL(endpoint.trim());
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    // URL ayrıştırılamadı (ör. şema yazılmamış).
    return null;
  }
}

/**
 * Jev gerçekten çağrılabilir durumda mı.
 *
 * Üç şartın hepsi gerekli: kullanıcı açmış olmalı, geçerli bir https uç nokta
 * ve bir anahtar girilmiş olmalı. Biri eksikse mock ile çalışıyoruz ve hiçbir
 * ağ isteği yapmıyoruz.
 *
 * @param {typeof DEFAULT_SETTINGS} settings
 * @returns {boolean}
 */
export function isJevUsable(settings) {
  return Boolean(
    settings?.jevEnabled &&
      settings.jevApiKey?.length > 0 &&
      originOf(settings.jevEndpoint)
  );
}

/**
 * Content script ve options sayfasıyla paylaşılabilir ayar özeti.
 *
 * API anahtarı ve tam uç nokta adresi DIŞARIDA bırakılır:
 *   - anahtar: kural 5.
 *   - tam adres: yol ve sorgu dizesi hesap/kiracı bilgisi taşıyabilir;
 *     karşı tarafın bilmesi gereken tek şey hangi kaynağa gidildiği.
 *
 * @param {typeof DEFAULT_SETTINGS} settings
 */
export function publicSettings(settings) {
  const normalized = normalizeSettings(settings);

  return {
    extensionEnabled: normalized.extensionEnabled,
    jevEnabled: normalized.jevEnabled,
    hasApiKey: normalized.jevApiKey.length > 0,
    jevOrigin: originOf(normalized.jevEndpoint),
    jevUsable: isJevUsable(normalized),
  };
}

/**
 * Options sayfasıyla paylaşılan ayar özeti.
 *
 * publicSettings'ten tek farkı tam uç nokta adresini içermesi: kullanıcı
 * adresi düzeltebilmek için yolunu da görmek zorunda. API anahtarı yine
 * paylaşılmıyor — options sayfası anahtarı YAZAR, hiç OKUMAZ. Böylece
 * anahtar service worker dışına hiçbir yere çıkmıyor (CLAUDE.md kural 5).
 *
 * @param {typeof DEFAULT_SETTINGS} settings
 */
export function optionsSettings(settings) {
  const normalized = normalizeSettings(settings);

  return {
    ...publicSettings(normalized),
    jevEndpoint: normalized.jevEndpoint,
  };
}
