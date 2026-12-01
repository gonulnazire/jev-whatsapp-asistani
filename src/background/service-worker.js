// Service worker (arka plan).
//
// Sorumluluğu (CLAUDE.md mimarisi): Jev API çağrısı ve ayarlar.
//
// Jev çağrısının yalnızca burada yapılmasının iki nedeni var:
//  1) CORS — WhatsApp sayfasından yapılan istek engellenirdi.
//  2) Güvenlik — API anahtarı content script'e ya da WhatsApp sayfasına
//     hiç inmemeli (CLAUDE.md kural 5).
//
// Bu dosya AYARLARIN TEK SAHİBİ. Ne content script ne options sayfası
// chrome.storage'a dokunuyor; ikisi de mesajla soruyor. Böylece API
// anahtarının başka bir bağlama inmemesi kod yapısıyla garanti altında.
//
// NOT: Bu dosyanın birim testi yok, çünkü en üst düzeyinde chrome.runtime
// dinleyicileri var ve Node'da import edilemiyor. Test edilebilir mantığın
// tamamı settings.js ve jev-client.js'e taşındı; orada 44 testi var.

import {
  STORAGE_KEY,
  DEFAULT_SETTINGS,
  normalizeSettings,
  publicSettings,
  optionsSettings,
  isJevUsable,
} from "./settings.js";
import { createJevClient } from "./jev-client.js";
import * as mockClassifier from "../intent/mock-classifier.js";

/** Jev kapalıyken ya da eklenti kapalıyken dönen nötr sonuç. */
const NEUTRAL_RESULT = Object.freeze({
  intent: "none",
  confidence: 0,
  entities: { dateHints: [], timeHints: [] },
});

// --- Depolama ------------------------------------------------------------

async function readSettings() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return normalizeSettings(stored?.[STORAGE_KEY]);
}

async function writeSettings(patch) {
  const current = await readSettings();
  const next = normalizeSettings({ ...current, ...patch });

  await chrome.storage.local.set({ [STORAGE_KEY]: next });

  // Açık WhatsApp sekmelerine haber ver; kullanıcı sayfayı yenilemek
  // zorunda kalmasın.
  void broadcastSettings(next);

  return next;
}

/**
 * Ayar değişikliğini açık WhatsApp sekmelerine bildirir.
 *
 * chrome.tabs.query'yi URL deseniyle çağırmak için ek bir izin gerekmiyor:
 * web.whatsapp.com için host izni zaten var. Hata olursa sessiz geçiyoruz —
 * kullanıcı sayfayı yenilediğinde ayarları yine alacak, bu yüzden bu
 * bildirim bir kolaylık, zorunluluk değil.
 */
async function broadcastSettings(settings) {
  try {
    const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
    const payload = {
      type: "SETTINGS_CHANGED",
      settings: publicSettings(settings),
    };

    await Promise.all(
      tabs.map((tab) =>
        // Content script henüz yüklenmemiş olabilir; hatayı yutuyoruz.
        chrome.tabs.sendMessage(tab.id, payload).catch(() => {})
      )
    );
  } catch {
    // tabs API'si kullanılamıyor ya da açık sekme yok.
  }
}

// --- Sınıflandırma -------------------------------------------------------

/**
 * Mesajı sınıflandırır: Jev varsa Jev, yoksa ya da hata verirse mock.
 *
 * CLAUDE.md veri akışı madde 4: "Service worker Jev'i çağırır; Jev ayarlardan
 * kapalıysa ya da hata verirse mock kullanılır."
 *
 * Şu an Jev şeması yazılmadığı için jev-client her zaman
 * JevSchemaUnknownError atıyor, yani gerçek akış "mock-fallback" oluyor.
 * Bu beklenen durum; belgeler gelince buildJevRequest/parseJevResponse
 * doldurulduğunda bu fonksiyon değişmeyecek.
 */
async function handleClassify(request) {
  const settings = await readSettings();

  // Eklenti kapalıysa hiçbir şey sınıflandırmıyoruz.
  if (!settings.extensionEnabled) {
    return { ok: true, source: "disabled", result: NEUTRAL_RESULT };
  }

  // Jev kapalı, anahtar yok ya da uç nokta geçersiz → HİÇ AĞ İSTEĞİ YOK.
  if (!isJevUsable(settings)) {
    return {
      ok: true,
      source: "mock",
      result: mockClassifier.classify(request.message),
    };
  }

  try {
    const client = createJevClient({
      endpoint: settings.jevEndpoint,
      apiKey: settings.jevApiKey,
    });

    return {
      ok: true,
      source: "jev",
      result: await client.classify(request.message),
    };
  } catch (error) {
    // Hata adını ve mesajını yazıyoruz; jev-client bunlara API anahtarını
    // koymuyor (JevHttpError testine bakın).
    console.warn(
      `[Jev] Jev çağrısı başarısız (${error?.name}), mock'a düşülüyor: ${error?.message}`
    );

    return {
      ok: true,
      source: "mock-fallback",
      error: error?.name ?? "Error",
      result: mockClassifier.classify(request.message),
    };
  }
}

// --- Mesaj yönlendirme ---------------------------------------------------

const ROUTES = {
  /** Kanalın ayakta olduğunu doğrulamak için. */
  PING: async () => ({ ok: true, type: "PONG", at: new Date().toISOString() }),

  /** Content script için: API anahtarı ve tam uç nokta YOK. */
  GET_PUBLIC_SETTINGS: async () => ({
    ok: true,
    settings: publicSettings(await readSettings()),
  }),

  /** Options sayfası için: uç nokta var, anahtar yine yok. */
  GET_OPTIONS_SETTINGS: async () => ({
    ok: true,
    settings: optionsSettings(await readSettings()),
  }),

  /** Options sayfasından ayar yazma. */
  SET_SETTINGS: async (request) => ({
    ok: true,
    settings: optionsSettings(await writeSettings(request.patch ?? {})),
  }),

  /** Anahtarı silme. Ayrı bir yol: niyet açık olsun. */
  CLEAR_API_KEY: async () => ({
    ok: true,
    settings: optionsSettings(await writeSettings({ jevApiKey: "" })),
  }),

  CLASSIFY: handleClassify,
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = ROUTES[message?.type];

  // Tanımadığımız mesaj tiplerine karışmıyoruz.
  if (!handler) return false;

  Promise.resolve(handler(message))
    .then(sendResponse)
    .catch((error) => {
      console.error(`[Jev] ${message.type} işlenemedi:`, error);
      sendResponse({ ok: false, error: error?.name ?? "Error" });
    });

  // true: yanıt asenkron geleceği için kanalı açık tut.
  return true;
});

chrome.runtime.onInstalled.addListener(async (details) => {
  console.log("[Jev] Eklenti kuruldu/güncellendi:", details.reason);

  // Varsayılanları bir kez yazıyoruz ki options sayfası ilk açılışta boş
  // değil, varsayılan değerlerle açılsın.
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  if (!stored?.[STORAGE_KEY]) {
    await chrome.storage.local.set({ [STORAGE_KEY]: DEFAULT_SETTINGS });
    console.log("[Jev] Varsayılan ayarlar yazıldı. Jev analizi kapalı başlıyor.");
  }
});
