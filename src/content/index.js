// Content script giriş noktası.
//
// Sorumluluğu (CLAUDE.md mimarisi): WhatsApp DOM'unu izlemek, gelen mesajı
// okumak, yerel ön filtreyi çalıştırmak ve hap çubuğunu çizmek.
//
// Aşama 2 itibarıyla boru hattı tam:
//   MutationObserver → message-reader → classifier (mock) → eşik → pill-bar
// Eksik olan tek halka ön filtre (prefilter.js); o ancak ağ isteği devreye
// girdiğinde (Aşama 4) bir işe yarayacak, çünkü şu an mock zaten yerelde
// çalışıyor ve cihazdan hiçbir veri çıkmıyor.

import {
  classify,
  isActionable,
  activeClassifierName,
  CONFIDENCE_THRESHOLD,
} from "../intent/classifier.js";
import { showPill, hidePill, formatPillLabel } from "./pill-bar.js";
import {
  findComposerFooter,
  findMessageInput,
  findMessageList,
} from "./selectors.js";
import {
  readMessage,
  findMessageElements,
  collectMessageElements,
  createProcessedTracker,
} from "./message-reader.js";
import {
  buildEvent,
  buildGoogleCalendarUrl,
  openInGoogleCalendar,
  downloadIcs,
} from "../actions/calendar.js";

const VERSION = "0.3.0";

/**
 * Bekçi (watchdog) aralığı.
 *
 * Neden var: CLAUDE.md observer'ın yalnızca sohbet paneline bağlanmasını
 * istiyor, tüm document'a değil. Ama sohbet değiştiğinde panel yeniden
 * oluşuyor ve bunu birinin fark etmesi gerekiyor. document'ı subtree ile
 * izlemek WhatsApp'ta saniyede yüzlerce mutation demek olurdu; bunun yerine
 * saniyede bir tek querySelector çalıştırıp hedefin değişip değişmediğine
 * bakıyoruz. Maliyeti ihmal edilebilir, davranışı öngörülebilir.
 */
const WATCHDOG_INTERVAL_MS = 1000;

/**
 * İşlenmiş mesaj kimlikleri — yalnızca bellekte, yalnızca kimlik.
 * (CLAUDE.md kural 4)
 */
const processed = createProcessedTracker();

const watcher = {
  /** @type {MutationObserver|null} */
  observer: null,
  /** Şu an izlenen mesaj listesi düğümü. @type {Element|null} */
  target: null,
  /** @type {ReturnType<typeof setInterval>|null} */
  watchdog: null,
};

// --- Boru hattı ----------------------------------------------------------

/**
 * Aşama 1'den beri değişmeyen akış: mesaj → sınıflandırma → eşik → hap.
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

  // Niyet var ama zamanı somutlaştıramıyorsak hap göstermiyoruz: tıklandığında
  // takvime yazacak bir tarih olmazdı. Sınıflandırıcı eşiği zaten tarih ya da
  // saat ipucu olmadan geçilemiyor, yani buraya düşmek beklenmeyen bir durum.
  const event = buildEvent({ text: message.text, sentAt: message.sentAt });

  if (!event) {
    console.debug(
      "[Jev] Niyet bulundu ama zaman çözümlenemedi, hap gösterilmiyor:",
      result.entities
    );
    return false;
  }

  console.debug(
    `[Jev] Buluşma niyeti bulundu (confidence=${result.confidence}).`,
    { başlangıç: new Date(event.start).toISOString(), tümGün: event.allDay }
  );

  return showPill({
    label: formatPillLabel(event),
    onActivate: () => openInGoogleCalendar(event),
    onDownload: () => downloadIcs(event),
  });
}

/**
 * Tek bir mesaj düğümünü boru hattına sokar.
 *
 * Elemelerin sırası önemli:
 *  1. Okunamadıysa HİÇ işaretlemiyoruz. WhatsApp mesaj düğümünü metni
 *     yerleşmeden önce ekleyebiliyor; işaretlersek o mesajı sonsuza kadar
 *     kaçırırdık. İşaretlenmediği için sonraki mutation'da tekrar deneniyor.
 *  2. Okunduysa hemen işaretliyoruz (yönü ne olursa olsun). WhatsApp aynı
 *     düğüme tik, tepki, düzenleme gibi nedenlerle onlarca mutation
 *     gönderiyor; işaretlemek tekrar işlemeyi kesin olarak önlüyor.
 *  3. Giden mesajlar burada duruyor (CLAUDE.md Aşama 2 ölçütü).
 */
async function processMessageElement(element) {
  const message = readMessage(element);
  if (!message) return;

  if (processed.has(message.id)) return;
  processed.add(message.id);

  if (message.direction !== "in") {
    console.debug(`[Jev] Giden mesaj atlandı (${message.id}).`);
    return;
  }

  await handleIncomingMessage({
    text: message.text,
    sentAt: message.sentAt,
    locale: "tr-TR",
  });
}

// --- DOM izleme ----------------------------------------------------------

function onMutations(mutations) {
  for (const mutation of mutations) {
    for (const added of mutation.addedNodes) {
      for (const element of collectMessageElements(added)) {
        // Sınıflandırma asenkron; mutation geri çağrısını bekletmiyoruz.
        void processMessageElement(element);
      }
    }
  }
}

/**
 * Observer'ı verilen mesaj listesine bağlar.
 *
 * Geçmişi işaretleme (seed) burada yapılıyor: bağlanma anında ekranda duran
 * mesajlar "canlı gelen" değil. Bu olmadan sayfa her yenilendiğinde eski bir
 * buluşma mesajı hap tetiklerdi (CLAUDE.md veri akışı madde 2).
 */
function attachObserver(list) {
  const isChatSwitch = watcher.target !== null;

  watcher.observer?.disconnect();

  // Sohbet değiştiyse eski sohbete ait hap ekranda kalmasın.
  if (isChatSwitch) hidePill("sohbet değişti");

  const historyIds = findMessageElements(list)
    .map((node) => readMessage(node)?.id)
    .filter(Boolean);

  // Dikkat: tracker SIFIRLANMIYOR. Sohbetler arası geçişte eski kimlikleri
  // tutmak, WhatsApp paneli kısa süreli yeniden oluşturduğunda aynı mesaj
  // için ikinci bir hap çıkmasını engelliyor. Bellek, izleyicinin kendi
  // üst sınırıyla (500 kimlik) zaten sınırlı.
  processed.seed(historyIds);

  const observer = new MutationObserver(onMutations);
  // subtree: true şart — yeni mesaj, listenin doğrudan çocuğu olarak değil,
  // bir satır sarmalayıcısının içinde eklenebiliyor.
  observer.observe(list, { childList: true, subtree: true });

  watcher.observer = observer;
  watcher.target = list;

  console.log(
    `[Jev] Observer ${isChatSwitch ? "yeniden " : ""}bağlandı. ` +
      `${historyIds.length} geçmiş mesaj işaretlendi (sınıflandırılmayacak).`
  );
}

/**
 * Observer'ın doğru düğüme bağlı olduğundan emin olur.
 *
 * Bekçi tarafından saniyede bir çağrılıyor, bu yüzden hiçbir şey değişmediğinde
 * ucuz ve sessiz olmak zorunda: tek querySelector ve bir kimlik karşılaştırması.
 */
function syncObserver() {
  const list = findMessageList();

  if (!list) {
    // Açık sohbet yok (ör. kullanıcı sohbet listesinde). İzlenecek bir şey
    // olmadığı için observer'ı söküyoruz.
    if (watcher.observer) {
      watcher.observer.disconnect();
      watcher.observer = null;
      watcher.target = null;
      console.debug("[Jev] Açık sohbet yok; observer söküldü.");
    }
    return;
  }

  // Zaten doğru düğüme bağlıyız: yapacak bir şey yok.
  if (watcher.target === list && list.isConnected) return;

  attachObserver(list);
}

function startWatchdog() {
  if (watcher.watchdog !== null) return;
  watcher.watchdog = setInterval(syncObserver, WATCHDOG_INTERVAL_MS);
}

/**
 * Eklentinin DOM'daki tüm izlerini söker.
 *
 * İki yerde gerekli:
 *  - Testlerde: sökülmeyen setInterval test sürecinin kapanmasını engelliyor.
 *  - İleride ayarlardan "eklentiyi kapat" anahtarı eklendiğinde (Aşama 4)
 *    kapatmanın karşılığı bu olacak.
 */
export function stop() {
  if (watcher.watchdog !== null) {
    clearInterval(watcher.watchdog);
    watcher.watchdog = null;
  }

  watcher.observer?.disconnect();
  watcher.observer = null;
  watcher.target = null;

  // Hapın kendi zamanlayıcısını ve dinleyicilerini de söküyor.
  hidePill("eklenti durduruldu");
}

// --- Tanılama ------------------------------------------------------------

/**
 * Seçicilerin tutup tutmadığını kontrol eder.
 *
 * Neden var: WhatsApp DOM'u değiştiğinde eklenti sessizce çalışmamaya başlar
 * ve nedeni belirsiz olur. Bu kontrol, bozulmayı adıyla söylüyor; düzeltilecek
 * tek yer de selectors.js oluyor.
 */
function reportSelectorHealth() {
  const checks = {
    composerFooter: findComposerFooter(),
    messageInput: findMessageInput(),
    messageList: findMessageList(),
  };

  const missing = Object.entries(checks)
    .filter(([, node]) => !node)
    .map(([target]) => target);

  if (missing.length === 0) {
    console.debug("[Jev] Seçiciler tutuyor:", Object.keys(checks).join(", "));
    return true;
  }

  console.warn(
    `[Jev] Şu seçiciler tutmadı: ${missing.join(", ")}. ` +
      "Açık bir sohbet yoksa bu normal. Sohbet açıkken de görüyorsan " +
      "WhatsApp DOM'u değişmiş olabilir; src/content/selectors.js güncellenmeli."
  );
  return false;
}

/**
 * Elle deneme ve tanılama arayüzü.
 *
 * Aşama 1'de bunu "Aşama 2'de kaldıracağım" diye yazmıştım; kaldırmıyorum.
 * Gerekçe: observer geldikten sonra bir hap çıkmadığında sorunun
 * sınıflandırıcıda mı, seçicilerde mi, observer'da mı olduğunu ayırt etmenin
 * tek pratik yolu bu. Sayfaya hiçbir şey sızdırmıyor: content script
 * yalıtılmış bir dünyada çalışır, WhatsApp bu window'u GÖRMEZ.
 */
function installTestTrigger() {
  const asMessage = (text) => ({ text, sentAt: Date.now(), locale: "tr-TR" });

  const api = {
    /** Verilen metni tüm boru hattından geçirir (observer'ı atlar). */
    try: (text) => handleIncomingMessage(asMessage(text)),
    /** Sınıflandırma sonucunu hap göstermeden görmek için. */
    classify: (text) => classify(asMessage(text)),
    /** Çözümlenen takvim etkinliğini görmek için. */
    event: (text) => buildEvent(asMessage(text)),
    /** Üretilen Google Takvim linkini sekme açmadan görmek için. */
    url: (text) => {
      const event = buildEvent(asMessage(text));
      return event ? buildGoogleCalendarUrl(event) : null;
    },
    /** Hapı elle kapatır. */
    hide: () => hidePill("test"),
    /** Seçicilerin durumunu yazdırır. */
    check: reportSelectorHealth,
    /** Observer'ın durumunu gösterir. */
    status: () => ({
      observerBagli: watcher.observer !== null,
      izlenenDugum: watcher.target?.getAttribute?.("role") ?? null,
      islenmisMesajSayisi: processed.size(),
      siniflandirici: activeClassifierName(),
    }),
  };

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
      `Aşama 3: takvime ekleme + ${activeClassifierName()} sınıflandırıcı.`
  );

  reportSelectorHealth();
  installTestTrigger();

  // İlk bağlanma denemesi hemen, sonrası bekçiye bırakılıyor. WhatsApp
  // açılırken panel henüz hazır olmayabilir; bekçi hazır olunca bağlanacak.
  syncObserver();
  startWatchdog();

  console.log(
    "[Jev] Tanılama: jevTest.status() · jevTest.check() · " +
      "jevTest.try(\"Yarın 19:00'da buluşalım\") · Ctrl+Shift+Y"
  );

  // Service worker kanalının ayakta olduğunu doğruluyoruz. Aşama 4'te Jev
  // çağrısının tek geçiş yolu bu kanal olacak.
  try {
    const response = await chrome.runtime.sendMessage({ type: "PING" });
    console.debug("[Jev] Service worker yanıtı:", response);
  } catch (error) {
    console.error("[Jev] Service worker'a ulaşılamadı:", error);
  }
}
