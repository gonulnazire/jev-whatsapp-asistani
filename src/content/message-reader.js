// Mesaj okuyucu.
//
// Sorumluluğu: bir DOM düğümüne bakıp "bu bir mesaj mı, gelen mi giden mi,
// metni ne, ne zaman gönderilmiş?" sorularını cevaplamak.
//
// GİZLİLİK — bu dosyanın en önemli özelliği:
// WhatsApp DOM'u gönderen adını ve telefon numarasını açıkça taşıyor
// (data-pre-plain-text içinde ad, data-id içinde numara). Okuyucu bunların
// İKİSİNİ DE ayıklayıp atar. Dışarıya çıkan nesnede yalnızca şunlar var:
//   { id, direction, text, sentAt, sentAtExact }
// Burada "id" bile numarasız: data-id'nin yalnızca rastgele mesaj parçası.
// (CLAUDE.md kural 4)
//
// Modülün en üst düzeyinde DOM erişimi yok; böylece jsdom ile test edilebiliyor.

import {
  SELECTORS,
  ATTRS,
  MESSAGE_DIRECTION_CLASSES,
  MESSAGE_TAIL,
  VIRTUALIZED_SELECTOR,
  STATUS_LABEL_PATTERN,
  queryFirst,
  queryAllFirst,
  findOutsideQuote,
  sideFromRects,
} from "./selectors.js";

/**
 * Yön mirası alınırken en fazla kaç satır geriye bakılacağı.
 *
 * Ardışık mesaj grupları pratikte kısa; 30 satır fazlasıyla yeterli ve uzun
 * sohbetlerde gereksiz gezinmeyi engelliyor.
 */
const MAX_INHERIT_LOOKBACK = 30;

// Node.nodeType sabitleri.
// Neden sayı: tarayıcıda global "Node" var ama Node.js'te yok. Testlerin
// çalışması için sayısal değerleri kullanıyoruz.
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

/** İşlenmiş kimlik izleyicisinin varsayılan üst sınırı. */
const DEFAULT_TRACKER_LIMIT = 500;

// --- data-id ayrıştırma --------------------------------------------------

/**
 * Mesajın yönünü data-id önekinden okur.
 *
 * Biçim: "false_<sohbet>_<mesaj>" → gelen, "true_..." → giden.
 * Bu öznitelik, sınıf adlarından daha güvenilir bir kaynak.
 *
 * @param {string} [dataId]
 * @returns {"in"|"out"|null}
 */
export function parseDirection(dataId) {
  if (typeof dataId !== "string") return null;
  if (dataId.startsWith("true_")) return "out";
  if (dataId.startsWith("false_")) return "in";
  return null;
}

/**
 * data-id'den YALNIZCA mesaj kimliğini çıkarır.
 *
 * Biçimler:
 *   Birebir sohbet: false_905551112233@c.us_3EB0AAAA
 *   Grup sohbeti:   false_<grup>@g.us_3EB0AAAA_905559998877
 *
 * Neden son parçayı almıyoruz: grup mesajlarında son parça KATILIMCININ
 * TELEFON NUMARASI. Her zaman 3. parçayı (indeks 2) alıyoruz; böylece ne
 * sohbet kimliği ne katılımcı numarası belleğe girmiyor.
 *
 * @param {string} [dataId]
 * @returns {string|null}
 */
export function parseMessageId(dataId) {
  if (typeof dataId !== "string") return null;

  const trimmed = dataId.trim();
  if (trimmed.length === 0) return null;

  // Eski biçim: önek varsa alt çizgiyle ayrılmış parçalardan 3.'sü kimlik.
  if (trimmed.startsWith("true_") || trimmed.startsWith("false_")) {
    const segments = trimmed.split("_");
    if (segments.length < 3) return null;

    return segments[2].length > 0 ? segments[2] : null;
  }

  // Yeni biçim (Aralık 2026): düz kimlik. Sohbet kimliği ve telefon numarası
  // artık burada hiç bulunmuyor, yani ayıklanacak bir şey yok.
  return trimmed;
}

// --- Zaman damgası ayrıştırma -------------------------------------------

/** Türkçe arayüz: "[19:42, 1.12.2026] Ahmet: " */
const TR_TIMESTAMP =
  /\[(\d{1,2}):(\d{2})(?::\d{2})?,\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\]/;

/** İngilizce arayüz: "[7:42 PM, 12/1/2026] Ahmet: " */
const EN_TIMESTAMP =
  /\[(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM),\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\]/i;

/**
 * Tarih parçalarından yerel bir zaman damgası kurar, geçersizse null döner.
 *
 * Neden round-trip kontrolü: new Date(2026, 1, 31) sessizce 3 Mart'a kayar.
 * Kurduğumuz tarihi geri okuyup aynı mı diye bakıyoruz.
 */
function buildTimestamp(year, month, day, hour, minute) {
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;

  const date = new Date(year, month - 1, day, hour, minute, 0, 0);

  const roundTrips =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;

  return roundTrips ? date.getTime() : null;
}

/**
 * data-pre-plain-text içindeki zaman damgasını epoch ms'ye çevirir.
 *
 * GİZLİLİK: Bu öznitelik gönderen adını da içeriyor ("... ] Ahmet: ").
 * Fonksiyon yalnızca bir SAYI döndürdüğü için ad çağıran tarafa geçemez.
 *
 * Saat dilimi notu: WhatsApp zaman damgasını kullanıcının yerel saatinde
 * yazıyor, biz de yerel saatle Date kuruyoruz — yani ikisi aynı dilim ve
 * sonuç her dilimde doğru. (Önceden bu satır "kullanıcı Europe/Istanbul'da
 * olduğu sürece doğru" diyordu; çözümleyici dilimi artık tarayıcıdan aldığı
 * için o koşul kalktı.)
 *
 * @param {string} [prePlainText]
 * @returns {number|null} epoch ms, ya da çözülemezse null
 */
export function parseSentAt(prePlainText) {
  if (typeof prePlainText !== "string") return null;

  // İngilizce biçimi önce deniyoruz: AM/PM ve eğik çizgi taşıdığı için
  // Türkçe biçimle karışma ihtimali yok.
  const english = prePlainText.match(EN_TIMESTAMP);
  if (english) {
    const [, rawHour, minute, meridiem, month, day, year] = english;
    // 12 AM = 00, 12 PM = 12. Modulo bu iki özel durumu da çözüyor.
    const hour =
      (Number(rawHour) % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0);

    return buildTimestamp(
      Number(year),
      Number(month),
      Number(day),
      hour,
      Number(minute)
    );
  }

  const turkish = prePlainText.match(TR_TIMESTAMP);
  if (turkish) {
    const [, hour, minute, day, month, year] = turkish;

    return buildTimestamp(
      Number(year),
      Number(month),
      Number(day),
      Number(hour),
      Number(minute)
    );
  }

  return null;
}

// --- Metin okuma ---------------------------------------------------------

/**
 * Düğüm ağacındaki görünür metni toplar.
 *
 * Neden düz textContent yetmiyor: WhatsApp emojileri <img alt="🙂"> olarak
 * basıyor ve textContent img'leri atlıyor. "Yarın görüşelim 👍" mesajı
 * textContent ile "Yarın görüşelim " olarak okunurdu. Ayrıca <br> satır
 * sonlarını da boşluğa çeviriyoruz ki sınıflandırıcı kelimeleri birbirine
 * yapıştırmasın.
 */
function collectText(node, parts) {
  for (const child of node.childNodes) {
    if (child.nodeType === TEXT_NODE) {
      parts.push(child.nodeValue ?? "");
      continue;
    }

    if (child.nodeType !== ELEMENT_NODE) continue;

    const tag = child.tagName?.toLowerCase();

    if (tag === "img") {
      const alt = child.getAttribute("alt");
      if (alt) parts.push(alt);
      continue;
    }

    if (tag === "br") {
      parts.push(" ");
      continue;
    }

    collectText(child, parts);
  }
}

/** Mesaj metnini okur ve boşlukları sadeleştirir. */
function extractText(node) {
  const parts = [];
  collectText(node, parts);

  return parts.join("").replace(/\s+/g, " ").trim();
}

// --- Yön tespiti ---------------------------------------------------------
//
// Aralık 2026'da WhatsApp hem data-id önekini hem message-in/message-out
// sınıflarını kaldırdı ve sınıf adlarını karartmaya başladı. Geriye tek bir
// güvenilir işaret kalmadığı için ZİNCİR kuruyoruz: dilden ve düzenden en
// bağımsız işaret önce, en kırılganı sonra.
//
// Zincirin hiçbir halkası tutmazsa null dönüyoruz ve mesaj İŞLENMİYOR.
// "Gelen varsaymak" seçeneği bilerek yok: yanlış tarafa düşmek, kullanıcının
// kendi mesajına hap göstermek demek (CLAUDE.md değişmez kural 2).

/** 1. ve 2. halka: eski biçimler. Bedava, WhatsApp geri dönerse çalışır. */
function directionFromClass(node) {
  const classList = node.classList;
  if (!classList) return null;

  if (classList.contains(MESSAGE_DIRECTION_CLASSES.out)) return "out";
  if (classList.contains(MESSAGE_DIRECTION_CLASSES.in)) return "in";

  return null;
}

/**
 * 3. halka: balon kuyruğu.
 *
 * data-icon="tail-in" / "tail-out". Dilden bağımsız, en güvenilir işaret.
 * Ama yalnızca ardışık mesaj grubunun İLKİNDE bulunuyor (ölçtüğümüz
 * sohbette 20 mesajın 16'sında).
 */
function directionFromTail(node) {
  if (typeof node?.querySelector !== "function") return null;

  if (node.querySelector(MESSAGE_TAIL.out)) return "out";
  if (node.querySelector(MESSAGE_TAIL.in)) return "in";

  return null;
}

/** Satır seçicilerini closest() için tek bir seçiciye birleştirir. */
function rowSelector() {
  return SELECTORS.messageRow.join(", ");
}

/**
 * 4. halka: önceki satırlardan miras.
 *
 * WhatsApp kuyruğu yalnızca grubun ilkine çizdiği için, kuyruksuz bir mesaj
 * kendinden önceki kuyruklu mesajla aynı yöne aittir. İlk ölçümde kuyruksuz
 * dört mesajın dördünde bu kural tuttu; 4 Aralık 2026'da karşılıklı bir
 * sohbette (33 satır, 25'i dolu) yeniden ölçüldü ve kuyruksuz 6 satırın
 * 6'sında miras, geometri ve teslim etiketi AYNI yönü verdi. Biri mirasını
 * iki satır geriden aldı — bu yüzden tek adım geriye bakmak yetmezdi.
 *
 * Araya SANALLAŞTIRILMIŞ bir satır girerse zincir kesiliyor: o satırın
 * içeriği yüklenmediği için kuyruğu olup olmadığını bilemeyiz ve üstünden
 * atlamak yanlış mirasa yol açar. Yanlış yöndense belirsizlik yeğdir.
 */
function directionFromPreviousRows(node) {
  if (typeof node?.closest !== "function") return null;

  const row = node.closest(rowSelector());
  if (!row) return null;

  // Kardeş gezintisi (previousElementSibling) KULLANILMIYOR: gerçek DOM'da
  // her satır kendi sarmalayıcı div'inin tek çocuğu, yani kardeşi yok.
  // Bunun yerine belgedeki tüm satırları sırayla alıp konumdan geriye
  // yürüyoruz — sarmalayıcı olsa da olmasa da çalışır.
  const rows = queryAllFirst(SELECTORS.messageRow, row.ownerDocument);
  const index = rows.indexOf(row);
  if (index <= 0) return null;

  const stopAt = Math.max(0, index - MAX_INHERIT_LOOKBACK);

  for (let i = index - 1; i >= stopAt; i -= 1) {
    const previous = rows[i];

    // Sanallaştırılmış satırın içeriği yüklenmemiş; kuyruğu olup olmadığını
    // bilemeyiz. Üstünden atlamak yanlış mirasa yol açar.
    if (previous.querySelector?.(VIRTUALIZED_SELECTOR)) return null;

    const tail = directionFromTail(previous);
    if (tail) return tail;
  }

  return null;
}

/**
 * 5. halka: balonun yaslandığı yan.
 *
 * WhatsApp gidenleri sağa, gelenleri sola yaslıyor. Dilden bağımsız ama
 * düzene bağlı: sağdan sola yazılan bir arayüzde ya da balon satırı
 * dolduracak kadar genişse şaşabilir. sideFromRects bu belirsiz durumlarda
 * null döndürüyor, biz de bir sonraki halkaya geçiyoruz.
 */
function directionFromGeometry(node) {
  try {
    const row = node.closest?.(rowSelector());
    const bubble = queryFirst(SELECTORS.messageBubble, node);
    if (!row || !bubble) return null;

    const side = sideFromRects(
      row.getBoundingClientRect?.(),
      bubble.getBoundingClientRect?.()
    );

    if (side === "sol") return "in";
    if (side === "sağ") return "out";

    return null;
  } catch {
    return null;
  }
}

/**
 * 6. halka: teslim durumu etiketi.
 *
 * "Okundu", "Teslim edildi" gibi etiketler yalnızca GİDEN mesajlarda var —
 * karşı tarafın mesajının bize ulaşıp ulaşmadığı diye bir kavram yok.
 * Arayüz diline bağlı olduğu için zincirin sonunda; Türkçe ve İngilizce
 * karşılanıyor.
 *
 * Tek yönlü bir çıkarım: etiketin VARLIĞI "giden" demek, yokluğu "gelen"
 * demek değil (mesaj henüz tam yüklenmemiş olabilir).
 */
function hasDeliveryStatus(node) {
  if (typeof node?.querySelectorAll !== "function") return false;

  const labels = Array.from(node.querySelectorAll("[aria-label]"))
    .map((element) => element.getAttribute("aria-label") ?? "")
    .join(" ")
    .toLocaleLowerCase("tr");

  return STATUS_LABEL_PATTERN.test(labels);
}

/**
 * Mesajın yönünü belirler.
 *
 * @param {Element} [node]
 * @returns {"in"|"out"|null} Belirlenemezse null
 */
export function readDirection(node) {
  if (!node || typeof node.getAttribute !== "function") return null;

  const fromId = parseDirection(node.getAttribute(ATTRS.messageId));
  if (fromId) return fromId;

  const fromClass = directionFromClass(node);
  if (fromClass) return fromClass;

  const fromTail = directionFromTail(node);
  if (fromTail) return fromTail;

  const inherited = directionFromPreviousRows(node);
  if (inherited) return inherited;

  const fromGeometry = directionFromGeometry(node);
  if (fromGeometry) return fromGeometry;

  if (hasDeliveryStatus(node)) return "out";

  return null;
}

// --- Genel arayüz --------------------------------------------------------

/**
 * @typedef {Object} ReadMessage
 * @property {string} id            Numarasız mesaj kimliği
 * @property {"in"|"out"} direction Gelen mi giden mi
 * @property {string} text          Mesaj metni
 * @property {number} sentAt        Gönderilme zamanı (epoch ms)
 * @property {boolean} sentAtExact  Zaman DOM'dan mı okundu (false ise tahmin)
 */

/**
 * Bir mesaj düğümünün YALNIZCA kimliğini okur.
 *
 * readMessage'dan ayrı olması şart: readMessage metni olmayan mesajlarda
 * null döndürüyor (doğru davranış, sınıflandıracak bir şey yok). Ama geçmişi
 * işaretlerken metin gerekmiyor — sanallaştırılmış satırların, görsellerin ve
 * sticker'ların da işaretlenmesi lazım. Yoksa kullanıcı yukarı kaydırıp o
 * satırlar dolduğunda observer onları "yeni gelen mesaj" sanar.
 *
 * @param {Element} [node]
 * @returns {string|null}
 */
export function readMessageId(node) {
  if (!node || typeof node.getAttribute !== "function") return null;

  return parseMessageId(node.getAttribute(ATTRS.messageId));
}

/**
 * Bir mesaj düğümünü okur.
 *
 * null döndürdüğü durumlar — hepsi "işlenecek bir şey yok" demek:
 *   - düğüm yok ya da DOM düğümü değil
 *   - data-id yok/bozuk (kimliksiz mesajı tekrar işlemeyi önleyemeyiz)
 *   - yön belirlenemiyor
 *   - metin yok (yalnızca görsel, ses, sticker...)
 *
 * @param {Element} [node]
 * @returns {ReadMessage|null}
 */
export function readMessage(node) {
  if (!node || typeof node.getAttribute !== "function") return null;

  const dataId = node.getAttribute(ATTRS.messageId);

  const id = parseMessageId(dataId);
  if (!id) return null;

  // Yön zinciri; hiçbir halka tutmazsa mesaj işlenmiyor.
  const direction = readDirection(node);
  if (!direction) return null;

  // findOutsideQuote, queryFirst değil: alıntılı yanıtlarda satırın içinde
  // iki metin bloğu var ve alıntı DOM'da önce geliyor. İlk eşleşmeyi almak,
  // yeni mesaj yerine alıntılanan eski metni sınıflandırmak olurdu.
  const textNode = findOutsideQuote(SELECTORS.messageText, node);
  const text = textNode ? extractText(textNode) : "";
  if (!text) return null;

  // Zaman damgası için de aynısı geçerli — hatta daha önemlisi: alıntının
  // saatini okumak "yarın"ı yanlış güne çözerdi. (4 Aralık 2026 raporunda
  // 25 dolu satıra 25 data-pre-plain-text düştü, yani alıntılar bunu
  // taşımıyor gibi; yine de o güne bel bağlamıyoruz.)
  const prePlainTextNode = findOutsideQuote(SELECTORS.prePlainText, node);
  const parsedSentAt = parseSentAt(
    prePlainTextNode?.getAttribute(ATTRS.prePlainText)
  );

  return {
    id,
    direction,
    text,
    // Zaman okunamazsa şimdiyi kullanıyoruz ama bunu açıkça işaretliyoruz:
    // Aşama 3'te "yarın" gibi göreli ifadeler GÖNDERİLME zamanına göre
    // çözülecek, tahmini bir zamanla çözmek yanlış tarih üretebilir.
    sentAt: parsedSentAt ?? Date.now(),
    sentAtExact: parsedSentAt !== null,
  };
}

/**
 * Verilen kökün içindeki tüm mesaj düğümlerini bulur.
 *
 * İki yerde kullanılıyor:
 *   1) Observer bağlanırken geçmişi işaretlemek için (tüm panel)
 *   2) DOM'a eklenen bir alt ağaçta yeni mesajları bulmak için
 *
 * @param {ParentNode} [root]
 * @returns {Element[]}
 */
export function findMessageElements(root) {
  return queryAllFirst(SELECTORS.messageElement, root);
}

/**
 * DOM'a eklenen bir düğümden yola çıkarak mesaj düğümlerini toplar.
 *
 * Neden ayrı bir fonksiyon: MutationObserver'ın verdiği eklenen düğüm kimi
 * zaman mesajın KENDİSİ, kimi zaman onu saran satır, kimi zaman da birden
 * çok mesaj taşıyan bir blok oluyor (WhatsApp sayfayı kaydırırken toplu
 * ekleme yapıyor). Üç durumun hepsini tek yerde ele alıyoruz.
 *
 * @param {Node} [node]
 * @returns {Element[]} Tekrarsız mesaj düğümleri
 */
export function collectMessageElements(node) {
  if (!node || node.nodeType !== ELEMENT_NODE) return [];

  const found = [];

  // Düğümün kendisi mesaj mı? matches() yerine özniteliğe bakıyoruz:
  // seçici metni gerektirmiyor ve her tarayıcıda aynı davranıyor.
  if (typeof node.getAttribute === "function" && node.getAttribute(ATTRS.messageId)) {
    found.push(node);
  }

  for (const descendant of findMessageElements(node)) {
    // Kök düğüm hem kendisi hem de alt ağaç taramasında çıkabilir.
    if (!found.includes(descendant)) found.push(descendant);
  }

  return found;
}

/**
 * İşlenmiş mesaj kimliklerini tutan izleyici.
 *
 * GİZLİLİK: Yalnızca kimlikler, yalnızca bellekte. chrome.storage'a hiçbir
 * şey yazılmıyor (CLAUDE.md kural 4). Sayfa yenilendiğinde unutuluyor —
 * istenen davranış bu, çünkü geçmiş mesajlar yeniden işlenmiyor zaten.
 *
 * Neden üst sınır var: uzun bir oturumda Set sınırsız büyür. Sınıra
 * ulaşıldığında en eski kimlik atılıyor (Set ekleme sırasını koruduğu için
 * ilk eleman en eskisi). Pratikte 500 mesaj, aynı kimliğin tekrar gelmesi
 * için fazlasıyla geniş bir pencere.
 *
 * @param {number} [limit]
 */
export function createProcessedTracker(limit = DEFAULT_TRACKER_LIMIT) {
  /** @type {Set<string>} */
  const ids = new Set();

  function add(id) {
    if (!id || ids.has(id)) return;

    ids.add(id);

    while (ids.size > limit) {
      const oldest = ids.values().next().value;
      ids.delete(oldest);
    }
  }

  return {
    has: (id) => ids.has(id),
    add,
    seed(newIds) {
      for (const id of newIds ?? []) add(id);
    },
    reset: () => ids.clear(),
    size: () => ids.size,
  };
}
