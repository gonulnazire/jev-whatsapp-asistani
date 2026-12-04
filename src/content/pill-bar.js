// Hap (pill) çubuğu — eklentinin kullanıcıya görünen TEK çıktısı.
//
// CLAUDE.md değişmez kural 1: sohbet balonlarına hiçbir şey yazılmaz,
// WhatsApp'ın kendi düğümleri değiştirilmez. Bu dosya bu kurala şöyle uyuyor:
// giriş kutusunun bulunduğu footer'ın HEMEN ÜSTÜNE, kendi kapsayıcımızı
// kardeş düğüm olarak ekliyoruz ve içeriğin tamamını Shadow DOM'da tutuyoruz.
// WhatsApp'ın mevcut hiçbir düğümüne dokunulmuyor.
//
// Modülün en üst düzeyinde (import anında) bilerek hiçbir DOM ya da chrome
// API çağrısı yok. Sebep: formatPillLabel'ı node --test ile test edebilmek.
// Tarayıcıya özgü her şey fonksiyonların İÇİNDE.

import { isExtensionAlive } from "./runtime.js";
import {
  findComposerFooter,
  findMessageInput,
  PILL_HOST_ID,
} from "./selectors.js";

/**
 * Kapsayıcımızın id'si. Teşhis (describePillPlacement) aynı düğümü arıyor,
 * bu yüzden sabit selectors.js'te tek yerde duruyor.
 */
const HOST_ID = PILL_HOST_ID;

/** Hap kendiliğinden kaybolma süresi (CLAUDE.md açık soru 4: 15 saniye). */
const AUTO_HIDE_MS = 15_000;

/** Shadow DOM'a yüklenecek stil dosyası. */
const CSS_PATH = "src/content/pill-bar.css";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Modül durumu.
 *
 * Neden tek bir modül durumu: aynı anda yalnızca BİR hap görünür. İkinci bir
 * mesaj gelirse yeni hap eskisinin yerini alır, üst üste binmez.
 */
const state = {
  /** @type {HTMLElement|null} */
  host: null,
  /** @type {HTMLElement|null} */
  labelNode: null,
  /** @type {HTMLElement|null} */
  icsButton: null,
  /** @type {ReturnType<typeof setTimeout>|null} */
  hideTimer: null,
  /** Olay dinleyicilerini tek hamlede sökmek için. @type {AbortController|null} */
  listeners: null,
  /** WhatsApp kapsayıcımızı silerse fark etmek için. @type {MutationObserver|null} */
  guard: null,
  visible: false,
  /** @type {(() => void)|null} */
  onActivate: null,
  /** @type {(() => void)|null} */
  onDownload: null,
};

// --- Saf mantık (test edilebilir) ---------------------------------------

/**
 * Hapın üzerinde yazacak metni kurar.
 *
 * Girdisi datetime-tr.js'nin çözümlediği etkinlik. Gün etiketi oradan hazır
 * geliyor ("Bugün", "Yarın", "Cuma", "8 Aralık") çünkü hangi etiketin
 * anlaşılır olduğuna karar vermek için tarihin gönderilme anına uzaklığını
 * bilmek gerekiyor — o bilgi çözümleyicide.
 *
 * Üç durum var ve ikisi kullanıcıyı uyarıyor:
 *   kesin        → "Takvime Ekle (Yarın 19:00)"
 *   saat tahmini → "Takvime Ekle (Yarın 19:00?)"
 *   saat yok     → "Takvime Ekle (Cuma, saat?)"
 *
 * Tahmini soru işaretiyle GÖSTERİYORUZ, saklamıyoruz: kullanıcı neyin
 * önerildiğini görmeden takvime eklemeye karar veremez.
 *
 * @param {{ dayLabel?: string|null, timeLabel?: string|null,
 *           allDay?: boolean, ambiguousHour?: boolean }} [event]
 * @returns {string}
 */
export function formatPillLabel(event) {
  const dayLabel = event?.dayLabel ?? null;
  const timeLabel = event?.timeLabel ?? null;
  const mark = event?.ambiguousHour ? "?" : "";

  if (dayLabel && !timeLabel) return `Takvime Ekle (${dayLabel}, saat?)`;
  if (dayLabel && timeLabel) {
    return `Takvime Ekle (${dayLabel} ${timeLabel}${mark})`;
  }
  if (timeLabel) return `Takvime Ekle (${timeLabel}${mark})`;

  return "Takvime Ekle";
}

/**
 * Hap kapsayıcısının alacağı flex sırası (`order`).
 *
 * NEDEN GEREKLİ — 4 Aralık 2026 tarayıcı ölçümü:
 * Kapsayıcı footer'ın hemen önüne doğru şekilde ekleniyordu
 * (`footerinHemenOncesindeMi: true`) ama hap sohbetin EN ÜSTÜNDE, başlığın
 * altında çıkıyordu. Teşhis raporu nedeni gösterdi: WhatsApp'ın sohbet paneli
 * `display: flex; flex-direction: column` ve çocuklarına AÇIK `order`
 * değerleri veriyor (footer'ın hesaplanmış değeri 3). Flex düzeninde görsel
 * sıra DOM sırasını değil `order`ı izliyor; order'ı 0 olan kapsayıcımız bu
 * yüzden sütunun en başına fırlıyordu.
 *
 * ÇÖZÜM: footer ile AYNI order değerini almak. Eşit order'da sıralama DOM
 * sırasına düşüyor ve kapsayıcı DOM'da footer'dan önce olduğu için tam onun
 * üstünde kalıyor.
 *
 * Neden sabit bir sayı yazmıyoruz: değer canlı footer'dan okunuyor. WhatsApp
 * order sayılarını değiştirse de hap yerinde kalır; "3" yazmak, bir sonraki
 * arayüz değişikliğinde sessizce bozulacak bir varsayım olurdu.
 *
 * Değer okunamazsa null: o durumda kapsayıcının stiline hiç dokunmuyoruz.
 * Order kullanmayan bir düzende DOM sırası zaten doğru sonucu veriyor.
 *
 * @param {string|null|undefined} footerOrder getComputedStyle(footer).order
 * @returns {string|null} Uygulanacak order değeri, okunamazsa null
 */
export function hostOrderFor(footerOrder) {
  const parsed = Number.parseInt(footerOrder ?? "", 10);

  return Number.isInteger(parsed) ? String(parsed) : null;
}

// --- DOM kurulumu --------------------------------------------------------

/**
 * Takvim simgesini üretir.
 *
 * Neden innerHTML değil createElementNS: WhatsApp Web sıkı bir CSP ve
 * Trusted Types kullanıyor. Content script yalıtılmış bir dünyada çalıştığı
 * için innerHTML çoğu durumda sorun çıkarmaz, ama düğümleri tek tek kurmak
 * hiçbir koşulda patlamayan tek yol. Bedeli birkaç satır fazlalık.
 */
function createCalendarIcon() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("class", "icon");
  // Simge dekoratif; ekran okuyucu metni hapın kendi yazısından okuyor.
  svg.setAttribute("aria-hidden", "true");

  const frame = document.createElementNS(SVG_NS, "rect");
  frame.setAttribute("x", "3");
  frame.setAttribute("y", "5");
  frame.setAttribute("width", "18");
  frame.setAttribute("height", "16");
  frame.setAttribute("rx", "2");

  const marks = document.createElementNS(SVG_NS, "path");
  marks.setAttribute("d", "M8 3v4M16 3v4M3 11h18");

  svg.append(frame, marks);
  return svg;
}

/** Kapsayıcıyı ve Shadow DOM içeriğini bir kez kurar. */
function buildHost() {
  const host = document.createElement("div");
  host.id = HOST_ID;
  // DOM'da eklentiye ait olduğu belli olsun.
  host.dataset.jev = "pill-bar";
  host.hidden = true;

  // mode: "open" — hata ayıklarken DevTools'tan içine bakabilmek için.
  // Yalıtım CSS tarafında; "closed" olması güvenlik getirmezdi.
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("link");
  style.rel = "stylesheet";
  // Bağlam ölmüşse bu çağrı atıyor. showPill zaten önce kontrol ediyor;
  // buradaki try/catch, kontrol ile çağrı arasında ölen bağlam için.
  try {
    style.href = chrome.runtime.getURL(CSS_PATH);
  } catch {
    return null;
  }

  const bar = document.createElement("div");
  bar.className = "bar";
  // Hap belirdiğinde ekran okuyucu nazikçe haber verir, sözü kesmez.
  bar.setAttribute("role", "status");
  bar.setAttribute("aria-live", "polite");

  const button = document.createElement("button");
  button.type = "button";
  button.className = "pill";

  const label = document.createElement("span");
  label.className = "label";

  button.append(createCalendarIcon(), label);

  // .ics yedeği (CLAUDE.md Aşama 3: "yedek olarak .ics indirme seçeneği").
  //
  // Neden ayrı bir düğme: Google Takvim kullanmayan biri için otomatik yedek
  // (sekme açılamazsa .ics'e düşmek) hiç devreye girmez. Seçeneğin görünür
  // olması gerekiyor. Görsel olarak bilerek soluk: asıl eylem hap.
  const icsButton = document.createElement("button");
  icsButton.type = "button";
  icsButton.className = "ics";
  icsButton.textContent = ".ics";
  icsButton.title = "Takvim dosyası olarak indir";
  icsButton.setAttribute("aria-label", "Takvim dosyası (.ics) olarak indir");

  icsButton.addEventListener("click", () => {
    const callback = state.onDownload;
    hidePill(".ics indirildi");
    callback?.();
  });

  // Fare/dokunma kullanıcıları için kapatma düğmesi.
  // (CLAUDE.md yalnızca ESC diyor; ESC'si olmayan dokunmatik kullanıcı
  // hapı kapatamasın diye ekledim. İstenmezse çıkarılabilir.)
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "dismiss";
  dismiss.setAttribute("aria-label", "Öneriyi kapat");
  dismiss.textContent = "×";

  button.addEventListener("click", () => {
    const callback = state.onActivate;
    // Önce hapı kaldırıyoruz: eylem yeni sekme açtığında hap ekranda kalmasın.
    hidePill("tıklandı");
    callback?.();
  });

  dismiss.addEventListener("click", () => hidePill("kapat düğmesi"));

  bar.append(button, icsButton, dismiss);
  shadow.append(style, bar);

  state.host = host;
  state.labelNode = label;
  state.icsButton = icsButton;
  return host;
}

/**
 * Kapsayıcıyı footer ile aynı flex sırasına koyar.
 *
 * Gerekçesi hostOrderFor'da yazılı. Burada iki ayrıntı var:
 *
 * 1. Değer INLINE stille yazılıyor. Shadow DOM'daki `:host { all: initial }`
 *    order'ı sıfırlıyor ve kaç olması gerektiğini CSS dosyası bilemez (sayı
 *    çalışma anında footer'dan okunuyor). Inline stil, `:host` kurallarını
 *    her koşulda yeniyor.
 *
 * 2. Her ensureHost çağrısında yeniden okunuyor, yalnızca eklerken değil:
 *    WhatsApp pencere boyutuna göre düzenini değiştirebiliyor ve order
 *    değeri bizim kapsayıcıyı eklememizden bağımsız değişebilir.
 *
 * @param {HTMLElement} host
 * @param {Element} footer
 */
function matchFooterOrder(host, footer) {
  const view = footer?.ownerDocument?.defaultView;
  if (typeof view?.getComputedStyle !== "function") return;

  try {
    const order = hostOrderFor(view.getComputedStyle(footer).order);
    if (order !== null) host.style.order = order;
  } catch {
    // getComputedStyle teoride atmıyor ama hapın hiç çıkmamasına yol açacak
    // tek satır bu olmasın: yerleşim bozuk da olsa hap görünsün.
  }
}

/**
 * Kapsayıcının DOM'da ve doğru yerde olmasını sağlar.
 *
 * CLAUDE.md veri akışı madde 7: WhatsApp yeniden render edip kapsayıcıyı
 * silerse yeniden eklenir. Aynı host düğümünü tekrar ekliyoruz; Shadow DOM
 * düğümün üzerinde yaşadığı için içerik kaybolmuyor, yeniden kurmak gerekmiyor.
 *
 * @returns {HTMLElement|null} Kapsayıcı, ya da giriş kutusu bulunamazsa null
 */
function ensureHost() {
  const footer = findComposerFooter();
  const parent = footer?.parentElement;

  if (!parent) return null;

  const host = state.host ?? buildHost();

  // buildHost, bağlam ölmüşse null döndürüyor (CSS adresi çözülemiyor).
  if (!host) return null;

  if (host.parentElement !== parent || host.nextElementSibling !== footer) {
    // Giriş kutusunun hemen ÜSTÜ: footer'dan önceki kardeş.
    parent.insertBefore(host, footer);
  }

  // DOM sırası yetmiyor: panel flex olduğu için görsel sırayı order belirliyor.
  matchFooterOrder(host, footer);

  return host;
}

// --- Olay dinleyicileri --------------------------------------------------

/** Kullanıcının gerçekten yazmaya başladığını gösteren tuşlar. */
function isTypingKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key === "Enter" || event.key === "Backspace") return true;
  // Tek karakterlik key değeri = yazdırılabilir tuş. Shift, Tab, oklar hariç.
  return event.key?.length === 1;
}

function onDocumentKeyDown(event) {
  if (!state.visible || event.key !== "Escape") return;

  // Shadow DOM'dan gelen olaylarda target, document seviyesinde host'a
  // yeniden hedeflenir. Yani odak hapın İÇİNDEYSE target === host olur.
  const focusInsidePill = state.host !== null && event.target === state.host;

  hidePill("ESC");

  // ESC'yi yalnızca odak bizdeyken yutuyoruz. Aksi halde kullanıcının
  // WhatsApp'taki ESC davranışını (arama kutusunu kapatma vb.) bozardık.
  if (focusInsidePill) {
    event.stopPropagation();
    event.preventDefault();
  }
}

/**
 * Dinleyicileri bağlar.
 *
 * Hepsi tek bir AbortController'a bağlı: hidePill() tek abort() çağrısıyla
 * tamamını söküyor. Elle removeEventListener yazmak, fonksiyon referanslarını
 * saklamayı gerektirir ve sızıntıya açıktır.
 */
function attachListeners() {
  state.listeners?.abort();

  const controller = new AbortController();
  const { signal } = controller;
  state.listeners = controller;

  const input = findMessageInput();
  if (input) {
    input.addEventListener("input", () => hidePill("yazmaya başlandı"), { signal });
    input.addEventListener(
      "keydown",
      (event) => {
        if (isTypingKey(event)) hidePill("yazmaya başlandı");
      },
      { signal }
    );
  }

  // capture: true — WhatsApp olayı durdurursa bile ESC'yi görelim.
  document.addEventListener("keydown", onDocumentKeyDown, {
    capture: true,
    signal,
  });
}

/** WhatsApp kapsayıcımızı silerse geri ekler. */
function startDetachGuard() {
  state.guard?.disconnect();
  state.guard = null;

  const parent = findComposerFooter()?.parentElement;
  if (!parent) return;

  const observer = new MutationObserver(() => {
    if (!state.visible) return;
    if (state.host && !state.host.isConnected) {
      ensureHost();
    }
  });

  // Yalnızca doğrudan çocukları izliyoruz: subtree: true WhatsApp'ta çok
  // gürültülü olur ve gereksiz yere CPU yakar.
  observer.observe(parent, { childList: true });
  state.guard = observer;
}

function restartHideTimer() {
  if (state.hideTimer !== null) clearTimeout(state.hideTimer);
  state.hideTimer = setTimeout(() => hidePill("süre doldu"), AUTO_HIDE_MS);
}

// --- Genel arayüz --------------------------------------------------------

/**
 * Hapı gösterir. Zaten görünür bir hap varsa onun yerini alır.
 *
 * @param {{ label?: string, onActivate?: () => void, onDownload?: () => void }} [options]
 * @returns {boolean} Gösterilebildi mi
 */
export function showPill(options = {}) {
  // Yetim betik kontrolü: uzantı ↻ ile yenilendiyse bu sekmedeki eski betik
  // hâlâ çalışıyor ama chrome.runtime'a erişemiyor. Hap göstermeye çalışmak
  // kullanıcıya "Extension context invalidated" hatası olarak dönüyordu.
  if (!isExtensionAlive()) {
    console.debug("[Jev] Uzantı bağlamı geçersiz; hap gösterilmiyor (F5).");
    return false;
  }

  const host = ensureHost();

  if (!host) {
    console.warn(
      "[Jev] Giriş kutusu bulunamadı, hap gösterilemiyor. " +
        "WhatsApp DOM'u değişmiş olabilir: src/content/selectors.js"
    );
    return false;
  }

  if (state.labelNode) {
    state.labelNode.textContent = options.label || "Takvime Ekle";
  }

  state.onActivate =
    typeof options.onActivate === "function" ? options.onActivate : null;

  state.onDownload =
    typeof options.onDownload === "function" ? options.onDownload : null;

  // .ics düğmesini yalnızca bir indirme eylemi verildiğinde gösteriyoruz.
  if (state.icsButton) state.icsButton.hidden = state.onDownload === null;

  host.hidden = false;
  state.visible = true;

  restartHideTimer();
  attachListeners();
  startDetachGuard();

  return true;
}

/**
 * Hapı kaldırır ve tüm dinleyicileri/zamanlayıcıları söker.
 *
 * @param {string} [reason] Hata ayıklama günlüğü için
 */
export function hidePill(reason = "elle") {
  if (!state.visible) return;

  state.visible = false;
  state.onActivate = null;
  state.onDownload = null;

  if (state.host) state.host.hidden = true;

  if (state.hideTimer !== null) {
    clearTimeout(state.hideTimer);
    state.hideTimer = null;
  }

  state.listeners?.abort();
  state.listeners = null;

  state.guard?.disconnect();
  state.guard = null;

  console.debug(`[Jev] Hap kapandı: ${reason}`);
}

/** Şu anda hap görünüyor mu. */
export function isPillVisible() {
  return state.visible;
}
