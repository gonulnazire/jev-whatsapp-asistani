// Content script giriş noktası.
//
// Sorumluluğu (CLAUDE.md mimarisi): WhatsApp DOM'unu izlemek, gelen mesajı
// okumak, yerel ön filtreyi çalıştırmak ve hap çubuğunu çizmek.
//
// Boru hattı:
//   MutationObserver → message-reader → classifier → eşik → pill-bar → calendar
//
// Hangi sınıflandırıcının çalıştığına ayarlara bakarak karar veriliyor:
// Jev kullanılabilirse jev-classifier (service worker'a sorar), değilse mock.
// Bu seçim dışında akışın hiçbir yeri sınıflandırıcıyı bilmiyor.
//
// Ön filtre (prefilter.js) boru hattının en başında: ipucu taşımayan mesaj
// cihazdan hiç çıkmaz.

import {
  classify,
  isActionable,
  activeClassifierName,
  useClassifier,
  resetClassifier,
  CONFIDENCE_THRESHOLD,
} from "../intent/classifier.js";
import * as jevClassifier from "../intent/jev-classifier.js";
import { showPill, hidePill, formatPillLabel } from "./pill-bar.js";
import { prefilter } from "./prefilter.js";
import {
  findComposerFooter,
  findMessageInput,
  findMessageList,
  describeDom,
} from "./selectors.js";
import {
  readMessage,
  readMessageId,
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

const VERSION = "0.5.0";

/**
 * Service worker'dan alınan ayar özeti (API anahtarı İÇERMEZ).
 *
 * Content script chrome.storage'a hiç dokunmuyor; ayarları yalnızca mesajla
 * alıyor. Böylece API anahtarının buraya inmemesi kod yapısıyla garanti
 * (CLAUDE.md kural 5).
 */
let settings = {
  extensionEnabled: true,
  jevEnabled: false,
  jevUsable: false,
};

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

/**
 * Bir mesajın "canlı" sayılması için en fazla kaç yaşında olabileceği.
 *
 * Neden gerekli: WhatsApp mesaj satırlarını sanallaştırıyor ve yukarı
 * kaydırınca eski mesajları DOM'a sonradan ekliyor. Observer için ikisi de
 * "yeni düğüm eklendi" demek. Zaman damgası bunları ayırt etmenin güvenilir
 * yolu.
 *
 * Beş dakika: kullanıcı başka sekmedeyken gelen bir mesajın birkaç dakika
 * gecikmeyle işlenmesine izin verecek kadar geniş, haftalık geçmişi
 * kaydırırken hap yağmasını engelleyecek kadar dar. Bedeli: kullanıcı uzun
 * süre uzaktaysa, döndüğünde eski mesajlar için hap görmeyecek — ki hap
 * zaten 15 saniyelik, o mesaj için artık "anlık eylem" sayılmaz.
 */
const MAX_MESSAGE_AGE_MS = 5 * 60 * 1000;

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
  // ── GİZLİLİK KAPISI ──────────────────────────────────────────────────
  // Ön filtre boru hattının İLK adımı ve bilerek burada, observer yolunda
  // değil. Nedeni: jevTest.try() gibi başka bir çağrı yolu filtreyi
  // atlayamasın. Buradan geçmeyen bir mesaj cihazdan hiç çıkmaz
  // (CLAUDE.md kural 4, veri akışı madde 3).
  const gate = prefilter(message);

  if (!gate.pass) {
    console.debug("[Jev] Ön filtre durdurdu; mesaj cihazdan çıkmadı.");
    return false;
  }

  console.debug(`[Jev] Ön filtre geçti (${gate.matched.join(", ")}).`);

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

  // Zaman damgası okunabildiyse yaşına bakıyoruz. Okunamadıysa sentAt
  // "şimdi" olarak doldurulduğu için bu kontrol kendiliğinden geçiyor —
  // doğru davranış: zamanı bilmediğimiz bir mesajı eski sayıp atmak,
  // canlı bir buluşma mesajını kaçırmak olurdu.
  const age = Date.now() - message.sentAt;
  if (message.sentAtExact && age > MAX_MESSAGE_AGE_MS) {
    console.debug(
      `[Jev] Eski mesaj atlandı (${Math.round(age / 60000)} dk önce gönderilmiş).`
    );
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

  // Kimlikleri readMessage ile DEĞİL readMessageId ile okuyoruz.
  // readMessage metni olmayan mesajlarda null döner; sanallaştırılmış
  // satırların, görsellerin ve sticker'ların metni yok. Onları işaretlemeden
  // bırakırsak, kullanıcı yukarı kaydırıp satırlar dolduğunda observer
  // hepsini "yeni gelen mesaj" sanar.
  const historyIds = findMessageElements(list).map(readMessageId).filter(Boolean);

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
    /** Ön filtrenin bu mesajı geçirip geçirmeyeceğini gösterir. */
    prefilter: (text) => prefilter(asMessage(text)),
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
    /**
     * WhatsApp DOM'unun teşhis raporu.
     *
     * Bir seçici bozulduğunda hangisinin koptuğunu gösterir. Çıktıda mesaj
     * metni yok; telefon numarası ve gönderen adı maskeli (bkz. describeDom).
     */
    dom: () => {
      const report = describeDom();
      console.log("[Jev] Seçici eşleşmeleri:", report.counts);
      console.log(
        `[Jev] ${report.rowCount} satır, ${report.renderedRowCount} tanesi dolu:`
      );
      console.table(report.rows);
      console.log(`[Jev] Mesaj satırı yapısı:\n${report.outline}`);
      return report;
    },
    /** Service worker'dan gelen ayar özetini gösterir (anahtar içermez). */
    settings: () => ({ ...settings }),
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
      if (!event.ctrlKey || !event.shiftKey || event.altKey) return;

      const key = event.key?.toLocaleLowerCase("tr");

      // Ctrl+Shift+Y → hapı test et
      if (key === "y") {
        event.preventDefault();
        api.try("Yarın saat 19:00'da Kadıköy'de buluşalım mı?");
        return;
      }

      // Ctrl+Shift+G → teşhis raporunu panoya kopyala
      if (key === "g") {
        event.preventDefault();
        void copyDiagnosticsToClipboard();
      }
    },
    { capture: true }
  );
}

/**
 * Teşhis raporunu panoya kopyalar.
 *
 * Neden klavye kısayolu: jevTest nesnesi content script'in yalıtılmış
 * dünyasında yaşıyor ve DevTools konsolu her sayfa yenilemesinde "top"
 * bağlamına dönüyor. Kısayol bu bağımlılığı tamamen kaldırıyor — tuşa
 * basmak için konsolun hangi bağlamda olduğu önemsiz.
 *
 * Pano yazımı kullanıcı hareketi (tuş basımı) içinde çağrılıyor; tarayıcı
 * izin vermezse rapor yine konsola basılı olduğu için elle kopyalanabilir.
 */
async function copyDiagnosticsToClipboard() {
  const report = describeDom();
  const text = JSON.stringify(report, null, 1);

  console.log("[Jev] Teşhis raporu (aşağıdaki metni seçip kopyalayabilirsin):");
  console.log(text);

  try {
    await navigator.clipboard.writeText(text);
    console.log("[Jev] ✓ Rapor panoya kopyalandı, doğrudan yapıştırabilirsin.");
  } catch (error) {
    console.warn(
      "[Jev] Panoya kopyalanamadı; yukarıdaki metni elle seçip kopyala.",
      error?.message ?? error
    );
  }
}

// --- Ayarlar -------------------------------------------------------------

/**
 * Ayarları uygular: hangi sınıflandırıcı çalışacak ve eklenti açık mı.
 *
 * Sınıflandırıcı seçimi burada, TEK bir yerde yapılıyor. Akışın geri kalanı
 * classifier.js'in arayüzünü kullanıyor ve arkada kimin olduğunu bilmiyor
 * (CLAUDE.md Aşama 4: "arayüz kodunda hiçbir şey değişmemeli").
 */
function applySettings(next) {
  settings = { ...settings, ...next };

  if (settings.jevUsable) {
    useClassifier(jevClassifier);
  } else {
    // Jev kapalı, anahtar yok ya da adres geçersiz → yerel mock.
    // Bu durumda hiçbir ağ isteği yapılmaz (CLAUDE.md kural 4).
    resetClassifier();
  }

  if (settings.extensionEnabled) {
    syncObserver();
    startWatchdog();
  } else {
    // Kapalıyken DOM'u hiç izlemiyoruz: okuma da yok, hap da yok.
    stop();
  }

  console.log(
    `[Jev] Ayarlar uygulandı. eklenti=${settings.extensionEnabled ? "açık" : "kapalı"} ` +
      `sınıflandırıcı=${activeClassifierName()}` +
      (settings.jevEnabled && !settings.jevUsable
        ? " (Jev açık ama kullanılabilir değil: anahtar/adres eksik)"
        : "")
  );
}

/** Service worker'dan ayarları ister. Ulaşılamazsa varsayılanla devam eder. */
async function loadSettings() {
  try {
    const response = await chrome.runtime.sendMessage({
      type: "GET_PUBLIC_SETTINGS",
    });

    if (response?.ok && response.settings) return response.settings;

    console.warn("[Jev] Ayarlar okunamadı, varsayılanla devam ediliyor.");
  } catch (error) {
    console.warn(
      "[Jev] Service worker'a ulaşılamadı, varsayılan ayarlarla devam ediliyor:",
      error?.message ?? error
    );
  }

  return null;
}

/**
 * Options sayfasındaki değişiklikleri dinler.
 *
 * Service worker ayar yazıldığında açık WhatsApp sekmelerine haber veriyor.
 * Bu bir kolaylık: bildirim ulaşmazsa kullanıcı sayfayı yenilediğinde ayarlar
 * yine uygulanıyor.
 */
function listenForSettingsChanges() {
  if (!chrome.runtime?.onMessage) return;

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "SETTINGS_CHANGED" || !message.settings) return;

    console.log("[Jev] Ayarlar değişti, yeniden uygulanıyor.");
    applySettings(message.settings);
  });
}

export async function start() {
  console.log(
    `[Jev] Content script yüklendi (v${VERSION}). ` +
      `Aşama 4 (kısmi): ayarlar + Jev iskeleti.`
  );

  reportSelectorHealth();
  installTestTrigger();
  listenForSettingsChanges();

  const loaded = await loadSettings();

  // Ayarlar okunamasa bile çalışmaya devam ediyoruz: varsayılan "eklenti
  // açık, Jev kapalı, mock ile çalış" zaten güvenli taraf.
  applySettings(loaded ?? {});

  console.log(
    "[Jev] Kısayollar: Ctrl+Shift+Y = hapı test et · " +
      "Ctrl+Shift+G = teşhis raporunu panoya kopyala"
  );
}
