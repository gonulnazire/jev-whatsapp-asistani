// Content script giriş noktası.
//
// Sorumluluğu (CLAUDE.md mimarisi): WhatsApp DOM'unu izlemek, gelen mesajı
// okumak, yerel ön filtreyi çalıştırmak ve hap çubuğunu çizmek.
//
// Aşama 1'de bunlardan yalnızca SON ikisi var: sınıflandırma ve hap.
// DOM izleme (MutationObserver) Aşama 2'de ekleniyor. Bu yüzden şimdilik
// mesajlar elle, test tetikleyicisiyle besleniyor.

import {
  classify,
  isActionable,
  activeClassifierName,
  CONFIDENCE_THRESHOLD,
} from "../intent/classifier.js";
import { showPill, hidePill, formatPillLabel } from "./pill-bar.js";
import { findComposerFooter, findMessageInput } from "./selectors.js";

const VERSION = "0.1.0";

/**
 * Aşama 1'in boru hattı: mesaj → sınıflandırma → eşik → hap.
 *
 * Bu fonksiyon bilerek dışa açık: Aşama 2'de message-reader.js gelen mesajı
 * okuyup aynen bunu çağıracak. Yani observer eklendiğinde bu akış değişmeyecek,
 * yalnızca çağıran taraf değişecek.
 *
 * @param {{ text: string, sentAt: number, locale?: string }} message
 * @returns {Promise<boolean>} Hap gösterildi mi
 */
export async function handleIncomingMessage(message) {
  const result = await classify(message);

  // CLAUDE.md veri akışı madde 5: eşiğin altında HİÇBİR ŞEY gösterilmez.
  if (!isActionable(result)) {
    console.debug(
      `[Jev] Hap gösterilmedi. intent=${result.intent} ` +
        `confidence=${result.confidence} (eşik ${CONFIDENCE_THRESHOLD})`
    );
    return false;
  }

  console.debug(
    `[Jev] Buluşma niyeti bulundu (confidence=${result.confidence}):`,
    result.entities
  );

  return showPill({
    label: formatPillLabel(result.entities),
    onActivate: () => {
      // Aşama 3'te burada calendar.js devreye girip Google Takvim sekmesini
      // açacak. Şimdilik yalnızca eylemin tetiklendiğini doğruluyoruz.
      console.log(
        "[Jev] Hapa tıklandı. Aşama 3'te Google Takvim sekmesi açılacak.",
        result.entities
      );
    },
  });
}

/**
 * Seçicilerin tutup tutmadığını başlangıçta bir kez kontrol eder.
 *
 * Neden var: WhatsApp DOM'u değiştiğinde eklenti sessizce çalışmamaya başlar
 * ve nedeni belirsiz olur. Bu kontrol, bozulmayı ilk saniyede ve adıyla
 * söylüyor; düzeltilecek tek yer de selectors.js oluyor.
 */
function reportSelectorHealth() {
  const checks = {
    composerFooter: findComposerFooter(),
    messageInput: findMessageInput(),
  };

  const missing = Object.entries(checks)
    .filter(([, node]) => !node)
    .map(([target]) => target);

  if (missing.length === 0) {
    console.debug("[Jev] Seçiciler tutuyor:", Object.keys(checks).join(", "));
    return;
  }

  console.warn(
    `[Jev] Şu seçiciler tutmadı: ${missing.join(", ")}. ` +
      "WhatsApp DOM'u değişmiş olabilir; src/content/selectors.js güncellenmeli."
  );
}

/**
 * Geçici test tetikleyicisi (CLAUDE.md Aşama 1).
 *
 * İki yol sunuyor çünkü ikisinin de zayıf tarafı var:
 *  - Klavye kısayolu (Ctrl+Shift+Y): hızlı, ama metni değiştirmeye izin vermiyor.
 *  - window.jevTest: her metni denemek mümkün, ama DevTools'ta JavaScript
 *    bağlamını content script'e çevirmek gerekiyor (content script yalıtılmış
 *    bir dünyada çalışır, sayfanın window'u bizim window'umuz DEĞİLDİR).
 *
 * Aşama 2'de observer gelince bu bölüm kaldırılacak.
 */
function installTestTrigger() {
  const asMessage = (text) => ({
    text,
    sentAt: Date.now(),
    locale: "tr-TR",
  });

  const api = {
    /** Verilen metni tüm boru hattından geçirir. */
    try: (text) => handleIncomingMessage(asMessage(text)),
    /** Sınıflandırma sonucunu hap göstermeden görmek için. */
    classify: (text) => classify(asMessage(text)),
    /** Hapı elle kapatır. */
    hide: () => hidePill("test"),
    /** Seçicilerin durumunu tekrar yazdırır. */
    check: reportSelectorHealth,
  };

  // Yalıtılmış dünyanın window'u; WhatsApp sayfası bunu GÖRMEZ.
  window.jevTest = api;

  document.addEventListener(
    "keydown",
    (event) => {
      const isTrigger =
        event.ctrlKey &&
        event.shiftKey &&
        !event.altKey &&
        event.key?.toLocaleLowerCase("tr") === "y";

      if (!isTrigger) return;

      event.preventDefault();
      api.try("Yarın saat 19:00'da Kadıköy'de buluşalım mı?");
    },
    { capture: true }
  );
}

export async function start() {
  console.log(
    `[Jev] Content script yüklendi (v${VERSION}). ` +
      `Aşama 1: ${activeClassifierName()} sınıflandırıcı + hap arayüzü.`
  );

  reportSelectorHealth();
  installTestTrigger();

  console.log(
    "[Jev] Elle deneme: Ctrl+Shift+Y kısayolu, ya da konsolda " +
      "jevTest.try(\"Yarın 19:00'da buluşalım\")"
  );

  // Service worker kanalının ayakta olduğunu doğruluyoruz. Aşama 4'te Jev
  // çağrısının tek geçiş yolu bu kanal olacak; erken kırılırsa bilmek iyi.
  try {
    const response = await chrome.runtime.sendMessage({ type: "PING" });
    console.debug("[Jev] Service worker yanıtı:", response);
  } catch (error) {
    console.error("[Jev] Service worker'a ulaşılamadı:", error);
  }
}
