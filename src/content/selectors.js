// WhatsApp Web DOM seçicileri — TEK KAYNAK.
//
// CLAUDE.md kural 6: başka hiçbir dosyada seçici metni olmaz. DOM değişip bir
// şey bozulduğunda bakılacak tek yer bu dosya.
//
// Neden her hedef için tek seçici değil, LİSTE:
// WhatsApp arayüzünü haber vermeden değiştiriyor ve sınıf adları rastgele
// üretiliyor. Sırayla denenen aday listesi, küçük değişikliklerde eklentinin
// sessizce ölmesini engelliyor: en dar ve en güvenilir aday başta, daha genel
// yedekler sonda.
//
// Seçici seçme ölçütümüz (en güvenilirden en kırılgana):
//   1. id ve role/aria-* öznitelikleri  → erişilebilirlik için var, kalıcı
//   2. data-* öznitelikleri             → test amaçlı, bazen kaldırılıyor
//   3. rastgele sınıf adları            → ASLA kullanılmıyor
//
// UYARI: Buradaki adaylar WhatsApp Web'in bilinen yapısına dayanıyor ama
// canlı DOM üzerinde doğrulanmadı. Bir hedef bulunamazsa index.js konsola
// hangi hedefin tutmadığını yazar; o zaman yeni DOM yapısına göre yalnızca
// bu dosya güncellenir.

/**
 * @type {Record<string, string[]>}
 */
export const SELECTORS = {
  // Açık olan sohbetin tamamını kapsayan panel. Sohbet değiştiğinde bu
  // düğümün içi baştan oluşturulur; Aşama 2'de observer buna bağlanacak.
  chatPanel: ["#main"],

  // Mesaj yazma alanının bulunduğu alt şerit. Hapı bunun HEMEN ÜSTÜNE,
  // kardeş düğüm olarak ekliyoruz (WhatsApp'ın kendi düğümlerine dokunmadan).
  composerFooter: ["#main footer", "footer"],

  // Mesaj giriş kutusu. Yazmaya başlandığında hapı kapatmak için dinlenir.
  // Not: WhatsApp'ta hem mesaj kutusu hem arama kutusu contenteditable;
  // bu yüzden ilk adaylar footer ile sınırlı.
  messageInput: [
    '#main footer div[contenteditable="true"][role="textbox"]',
    '#main footer div[contenteditable="true"]',
    'footer div[contenteditable="true"]',
  ],

  // Mesajların aktığı kaydırılabilir liste. MutationObserver BUNA bağlanır,
  // document'a değil (CLAUDE.md veri akışı madde 1).
  messageList: [
    // Aralık 2026'da role="application" kalktı; geri gelirse diye duruyor.
    '#main div[role="application"]',
    // NOT: 'div:has(> div[role="row"])' denendi ve ÇIKARILDI — her satır
    // kendi sarmalayıcısında olduğu için satır sayısı kadar eşleşiyor.
    // Kapsayıcı artık findMessageList içinde hesaplanıyor; buradakiler
    // yalnızca hiç satır bulunamadığında kullanılan yedekler.
    // .copyable-area birden çok düğümle eşleşebiliyor, bu yüzden sonlarda.
    "#main .copyable-area",
    "#main",
  ],

  // Tek bir mesaj satırı. Sibling gezintisinde (yön mirası) kullanılıyor.
  messageRow: ['#main div[role="row"]', 'div[role="row"]'],

  // Mesaj balonunun kapsayıcısı. Yönü geometriyle ölçerken gerekiyor.
  messageBubble: ['[data-testid="msg-container"]'],

  // Tek bir mesaj. data-id öznitelikli düğüm, balonun kendisi değil onu
  // saran satırdır; yön bilgisi ve kimlik bu öznitelikte duruyor.
  // querySelectorAll ile kullanılır.
  messageElement: [
    // En dar ve en anlamlı tutamak: her mesaj düğümü conv-msg-<kimlik>
    // biçiminde bir data-testid taşıyor.
    'div[data-testid^="conv-msg-"]',
    // Eski sürümler için; Aralık 2026'da bu sınıflar kalktı.
    "div.message-in[data-id], div.message-out[data-id]",
    "div[data-id]",
  ],

  // Mesaj metninin bulunduğu kapsayıcı. Emoji bunun içinde <img alt="..">
  // olarak durduğu için düz textContent yeterli değil; okuyucu düğümleri geziyor.
  messageText: [
    '[data-testid="selectable-text"]',
    "span.selectable-text",
    ".copyable-text span[dir]",
    "[data-pre-plain-text] span",
  ],

  // "[19:42, 1.12.2026] Ahmet: " biçiminde zaman damgası taşıyan düğüm.
  // DİKKAT: bu öznitelik gönderen ADINI da içeriyor. Okuyucu yalnızca
  // zaman kısmını ayrıştırır, adı hiçbir yere taşımaz (CLAUDE.md kural 4).
  prePlainText: ["[data-pre-plain-text]"],
};

/**
 * Yön ayrımı için YEDEK sınıf adları.
 *
 * Birincil yöntem data-id önekidir ("false_" = gelen, "true_" = giden) çünkü
 * data-* öznitelikleri sınıf adlarından güvenilir. Ama bu iki sınıf adı
 * WhatsApp'ta yıllardır değişmedi ve rastgele üretilmiş DEĞİL — anlamlı
 * adlar. Bu yüzden kural 6'ya aykırı düşmeden yedek olarak kullanılabilirler.
 * Yine de seçici metni başka dosyaya dağılmasın diye burada duruyorlar.
 */
export const MESSAGE_DIRECTION_CLASSES = {
  in: "message-in",
  out: "message-out",
};

/**
 * Balon kuyruğu — yön tespitinin BİRİNCİL işareti.
 *
 * WhatsApp gelen balonların soluna, giden balonların sağına küçük bir kuyruk
 * çiziyor ve bunu data-icon ile etiketliyor. Dilden bağımsız olduğu için
 * zincirin en başında duruyor.
 *
 * ÖNEMLİ sınırı: kuyruk yalnızca ardışık mesaj grubunun İLKİNE çiziliyor.
 * Kuyruksuz mesajların yönü önceki satırlardan miras alınıyor.
 */
export const MESSAGE_TAIL = {
  in: '[data-icon="tail-in"], [data-testid="tail-in"]',
  out: '[data-icon="tail-out"], [data-testid="tail-out"]',
};

/**
 * Alıntı bloğu — bir mesaj alıntıyla yanıtlandığında eklenen kopya.
 *
 * 4 Aralık 2026 teşhis raporunda ilk kez görüldü (`quoted-message` ve
 * `author` etiketleriyle, grup sohbeti olmadan). Bizim için önemi: alıntı
 * bloğu mesajın KENDİ metni gibi görünen bir `selectable-text` taşıyor ve
 * DOM'da gövdeden ÖNCE geliyor. "İlk eşleşmeyi al" diyen bir arama, yeni
 * mesaj yerine alıntılanan eski metni döndürür.
 */
export const QUOTED_MESSAGE_SELECTOR = '[data-testid="quoted-message"]';

/** Sanallaştırılmış (içeriği henüz yüklenmemiş) satırları ayırt etmek için. */
export const VIRTUALIZED_SELECTOR = '[data-virtualized="true"]';

/**
 * Hap kapsayıcımızın id'si.
 *
 * Bu bir WhatsApp seçicisi değil, bizim kendi düğümümüz — ama hem pill-bar.js
 * (çizerken) hem teşhis (yerini ölçerken) kullanıyor. İki yerde ayrı ayrı
 * yazılsa biri değişip diğeri unutulabilirdi.
 */
export const PILL_HOST_ID = "jev-pill-host";

/**
 * getAttribute ile okunan öznitelik adları.
 *
 * Bunlar da birer DOM bağımlılığı olduğu için kural 6 gereği burada duruyorlar:
 * WhatsApp öznitelik adını değiştirirse düzeltilecek tek yer yine bu dosya.
 */
export const ATTRS = {
  /** "false_<sohbet>_<mesaj>" — yön ve kimlik. */
  messageId: "data-id",
  /** "[19:42, 1.12.2026] Ahmet: " — zaman damgası (ve gönderen adı). */
  prePlainText: "data-pre-plain-text",
};

/** Varsayılan arama kökü. Node altında (testlerde) document yok. */
function getDefaultRoot() {
  return typeof document === "undefined" ? null : document;
}

/**
 * Aday seçicileri sırayla dener, ilk tutanın sonucunu döndürür.
 *
 * @param {string[]} candidates Denenecek seçiciler (en güvenilir başta)
 * @param {{ querySelector: (s: string) => any } | null} [root]
 * @returns {any|null}
 */
export function queryFirst(candidates, root = getDefaultRoot()) {
  if (!root || typeof root.querySelector !== "function") return null;

  for (const selector of candidates ?? []) {
    try {
      const node = root.querySelector(selector);
      if (node) return node;
    } catch {
      // Geçersiz bir seçici (ör. elle düzeltirken yapılan yazım hatası) tüm
      // zinciri durdurmasın; sıradaki adaya geçiyoruz.
      continue;
    }
  }

  return null;
}

/**
 * Aday seçicileri sırayla dener, BOŞ OLMAYAN ilk sonucu dizi olarak döndürür.
 *
 * queryFirst'ten farkı: çoklu sonuç. "Boş olmayan ilk" ölçütü önemli —
 * genel bir aday (ör. "div[data-id]") boş dönerse daha dar bir adayın
 * denenmesine engel olmamalı.
 *
 * @param {string[]} candidates
 * @param {{ querySelectorAll: (s: string) => ArrayLike<any> } | null} [root]
 * @returns {any[]}
 */
export function queryAllFirst(candidates, root = getDefaultRoot()) {
  if (!root || typeof root.querySelectorAll !== "function") return [];

  for (const selector of candidates ?? []) {
    try {
      const nodes = Array.from(root.querySelectorAll(selector));
      if (nodes.length > 0) return nodes;
    } catch {
      continue;
    }
  }

  return [];
}

/**
 * Aday seçicileri dener ama ALINTININ İÇİNDEKİ eşleşmeleri atlar.
 *
 * queryFirst'ten farkı yalnızca bu: mesajın kendi gövdesindeki ilk eşleşmeyi
 * döndürüyor. Alıntılı yanıtlarda hem metin hem zaman damgası iki kez
 * bulunuyor ve ikisinin de DOĞRU olanı gövdedeki.
 *
 * Bir adayın TÜM eşleşmeleri alıntının içindeyse sıradaki adaya geçiyoruz:
 * daha geniş bir yedek seçici gövdede bir şey bulabilir. Hiçbiri tutmazsa
 * null — "gövdede okunacak metin yok" demek, ki bu doğru cevap.
 *
 * @param {string[]} candidates
 * @param {Element|null} node Mesaj düğümü (satır ya da balon)
 * @returns {any|null}
 */
export function findOutsideQuote(candidates, node) {
  if (!node || typeof node.querySelectorAll !== "function") return null;

  for (const selector of candidates ?? []) {
    let matches;

    try {
      matches = Array.from(node.querySelectorAll(selector));
    } catch {
      continue;
    }

    const outside = matches.find(
      (element) =>
        typeof element.closest !== "function" ||
        element.closest(QUOTED_MESSAGE_SELECTOR) === null
    );

    if (outside) return outside;
  }

  return null;
}

/** Açık sohbetin panelini bulur. */
export function findChatPanel(root) {
  return queryFirst(SELECTORS.chatPanel, root);
}

/** Giriş kutusunun bulunduğu alt şeridi bulur. */
export function findComposerFooter(root) {
  return queryFirst(SELECTORS.composerFooter, root);
}

/** Mesaj giriş kutusunu bulur. */
export function findMessageInput(root) {
  return queryFirst(SELECTORS.messageInput, root);
}

/**
 * Mesajların aktığı listeyi bulur (observer buna bağlanır).
 *
 * Neden seçici YETMİYOR: gerçek WhatsApp DOM'unda her mesaj satırı kendi
 * sarmalayıcı div'i içinde duruyor. "İçinde satır olan div" diyen bir CSS
 * seçicisi (ör. div:has(> div[role="row"])) bu sarmalayıcıların HER BİRİNİ
 * buluyor; ilkini seçmek observer'ı tek bir mesaja bağlamak demek olurdu ve
 * yeni mesajlar kardeş sarmalayıcılara eklendiği için hiçbiri görülmezdi.
 * Eklenti sessizce çalışmaz, nedeni de anlaşılmazdı.
 *
 * Bu yüzden kapsayıcıyı HESAPLIYORUZ: ilk satırdan yukarı çıkıp tüm
 * satırları içeren en küçük atayı buluyoruz. Sınıf adları ya da öznitelikler
 * değişse de bu yöntem çalışmaya devam eder.
 *
 * Hiç satır yoksa (boş sohbet) seçici zincirine düşülüyor.
 */
export function findMessageList(root) {
  const rows = queryAllFirst(SELECTORS.messageRow, root);

  // En az iki satır gerekiyor: tek satırlık bir sohbette sarmalayıcı ile
  // liste birbirinden ayırt edilemez (ikisi de "tüm satırları içeriyor").
  // Böyle bir durumda seçici zincirindeki geniş kapsayıcıya düşüyoruz;
  // biraz daha gürültülü ama kesinlikle doğru.
  if (rows.length >= 2) {
    const rowSelector = SELECTORS.messageRow.join(", ");
    let candidate = rows[0].parentElement;

    while (candidate) {
      // Tüm satırları kapsayan ilk ata: aradığımız liste.
      if (candidate.querySelectorAll(rowSelector).length >= rows.length) {
        return candidate;
      }
      candidate = candidate.parentElement;
    }
  }

  return queryFirst(SELECTORS.messageList, root);
}

// --- Teşhis --------------------------------------------------------------
//
// WhatsApp DOM'u değiştiğinde hangi seçicinin koptuğunu bulmak için.
// CLAUDE.md: "WhatsApp DOM'u değişip bir seçici bozulursa yalnızca
// selectors.js dosyasını düzelt; düzeltmeden önce bana yeni DOM yapısını
// göster." Bu fonksiyon o "göster" adımını tek komuta indiriyor.

/** Sözlükte olmayan ama teşhiste işe yarayan ek yoklamalar. */
const EXTRA_PROBES = {
  "[data-id] (sayfanın tamamı)": "[data-id]",
  'div[role="row"]': '#main div[role="row"]',
  "div.message-in": "#main div.message-in",
  "div.message-out": "#main div.message-out",
  'div[contenteditable="true"]': 'div[contenteditable="true"]',
};

/**
 * Öznitelik değerlerini teşhis çıktısına uygun hale getirir.
 *
 * Bu çıktı dışarıya (bana) gönderilecek, bu yüzden kişisel veri
 * taşımamalı: data-id içindeki telefon numarası ve data-pre-plain-text
 * içindeki gönderen adı maskeleniyor.
 */
function maskAttributeValue(name, value) {
  if (name === "data-id") return value.replace(/\d{7,}/g, "NUMARA");
  if (name === "data-pre-plain-text") return value.replace(/\].*$/, "] AD: ");
  // Rastgele üretilmiş sınıf adları uzun olabiliyor; ilk birkaçı yeter.
  if (name === "class") return value.split(/\s+/).slice(0, 5).join(" ");

  return value.length > 40 ? `${value.slice(0, 40)}…` : value;
}

/**
 * Düğüm ağacının yapısını metne döker.
 *
 * Yalnızca etiket adları ve öznitelikler yazılıyor; METİN DÜĞÜMLERİ HİÇ
 * OKUNMUYOR. Yani mesaj içeriği çıktıya giremez.
 */
function outlineElement(element, depth = 0, maxDepth = 7) {
  if (!element || depth > maxDepth) return "";

  const attributes = Array.from(element.attributes ?? [])
    .map((attr) => `${attr.name}="${maskAttributeValue(attr.name, attr.value)}"`)
    .join(" ");

  const indent = "  ".repeat(depth);
  const head = `${indent}<${element.tagName.toLowerCase()}${attributes ? " " + attributes : ""}>\n`;

  return (
    head +
    Array.from(element.children ?? [])
      .map((child) => outlineElement(child, depth + 1, maxDepth))
      .join("")
  );
}

/** Teşhis sırasında incelenecek mesaj satırı seçicisi. */
const DIAGNOSTIC_ROW_SELECTOR = '#main div[role="row"]';

/** Mesaj balonunun kapsayıcısı; yerini ölçmek için. */
const DIAGNOSTIC_BUBBLE_SELECTOR = '[data-testid="msg-container"]';

/**
 * Giden mesajlarda bulunan teslim durumu etiketleri.
 *
 * Yön zincirinin son halkası olarak message-reader.js de kullanıyor.
 *
 * Gelen mesajlarda durum bilgisi yok (karşı tarafın mesajının bize ulaşıp
 * ulaşmadığı diye bir şey olmuyor), bu yüzden bu etiketin varlığı bir yön
 * işareti olabilir. Türkçe ve İngilizce arayüz birlikte karşılanıyor.
 */
export const STATUS_LABEL_PATTERN =
  /okundu|teslim|gönderil|bekliyor|read|delivered|sent|pending/;

/**
 * İki ölçüden balonun hangi yanda durduğunu hesaplar.
 *
 * Saf fonksiyon olarak ayrıldı çünkü getBoundingClientRect jsdom'da hep sıfır
 * döndürüyor ve mantığın kendisi test edilemiyordu.
 *
 * "Ortaya yakınsa null" kuralı önemli: balon satırı neredeyse dolduruyorsa
 * (sistem mesajları, boş kabuklar) yan bilgisi anlamsız. Bunu null yerine
 * bir tarafa yazmak, teşhiste sahte bir örüntü üretirdi.
 *
 * @param {{left: number, width: number}} [rowRect]
 * @param {{left: number, width: number}} [bubbleRect]
 * @returns {"sol"|"sağ"|null}
 */
export function sideFromRects(rowRect, bubbleRect) {
  if (!rowRect || !bubbleRect) return null;
  if (!(rowRect.width > 0) || !(bubbleRect.width > 0)) return null;

  const rowCenter = rowRect.left + rowRect.width / 2;
  const bubbleCenter = bubbleRect.left + bubbleRect.width / 2;
  const offset = bubbleCenter - rowCenter;

  // Satır genişliğinin %5'inden az kayma: yan bilgisi güvenilir değil.
  if (Math.abs(offset) < rowRect.width * 0.05) return null;

  return offset < 0 ? "sol" : "sağ";
}

/**
 * Balonun satır içinde hangi yanda durduğunu ölçer.
 *
 * WhatsApp giden mesajları sağa, gelenleri sola yaslıyor. Bu, sınıf adları
 * karartılsa bile değişmeyen bir düzen özelliği.
 *
 * Balon kapsayıcısı YOKSA null dönüyor; satırın kendisini ölçmek sahte bir
 * sonuç üretirdi.
 */
function measureSide(row) {
  try {
    const bubble = row.querySelector(DIAGNOSTIC_BUBBLE_SELECTOR);
    if (!bubble) return null;

    return sideFromRects(
      row.getBoundingClientRect?.(),
      bubble.getBoundingClientRect?.()
    );
  } catch {
    return null;
  }
}

/** Uzun onaltılık kimlikleri kısaltır: data-testid="conv-msg-ABC123..." */
const maskIds = (value) => value.replace(/[0-9A-F]{8,}/gi, "ID");

/**
 * Bir mesaj satırının ayırt edici özniteliklerini çıkarır.
 *
 * Neden gerekli: WhatsApp sınıf adlarını karartınca (x1n2onr6 gibi) gelen ve
 * giden mesajı ayıran işaretin nerede durduğu görünmez oluyor. Tüm satırların
 * parmak izini yan yana koyunca hangi özniteliğin değiştiği ortaya çıkıyor.
 *
 * GİZLİLİK: Yalnızca data-testid ve data-icon değerleri okunuyor; bunlar
 * WhatsApp'ın kendi teknik etiketleri, kullanıcı verisi değil. aria-label
 * değerleri gönderen adı taşıyabildiği için OKUNMUYOR — yerine yalnızca
 * "içinde 'siz' geçiyor mu" sorusunun cevabı (boolean) bildiriliyor.
 */
function rowSignature(row) {
  const collect = (attribute) => [
    ...new Set(
      Array.from(row.querySelectorAll(`[${attribute}]`))
        .map((element) => element.getAttribute(attribute))
        .filter(Boolean)
        .map(maskIds)
    ),
  ].slice(0, 8);

  const idHolder = row.querySelector("[data-id]") ?? row;

  // Zaman damgası özniteliği. Bir ara yön ipucu olarak denendi ("]" sonrası
  // ad var mı) ama çürüdü: giden mesajlarda da ad bulunuyor. Yalnızca
  // varlık bilgisi için duruyor; adın kendisi okunmuyor.
  const prePlainText =
    row
      .querySelector("[data-pre-plain-text]")
      ?.getAttribute("data-pre-plain-text") ?? null;

  const ariaText = Array.from(row.querySelectorAll("[aria-label]"))
    .map((element) => element.getAttribute("aria-label") ?? "")
    .join(" ")
    .toLocaleLowerCase("tr");

  return {
    dataId: maskAttributeValue(
      "data-id",
      idHolder.getAttribute?.("data-id") ?? ""
    ),
    testids: collect("data-testid"),
    icons: collect("data-icon"),
    // Yön işareti aria-label içinde olabilir; adı okumadan yalnızca
    // "Siz" geçip geçmediğine bakıyoruz.
    ariaSaysSelf: /\bsiz\b/.test(ariaText),
    // Teslim durumu etiketi yalnızca giden mesajlarda bulunur.
    metaStatus: STATUS_LABEL_PATTERN.test(ariaText),
    // Balonun yanı: giden sağda, gelen solda. Teşhiste "yer doğrusu" olarak
    // kullanılıyor — hangi özniteliğin yönle örtüştüğünü böyle göreceğiz.
    side: measureSide(row),
    ariaLabelCount: row.querySelectorAll("[aria-label]").length,
    virtualized:
      row.querySelector("[data-virtualized]")?.getAttribute("data-virtualized") ??
      null,
    hasPrePlain: prePlainText !== null,
    hasSelectableText: Boolean(row.querySelector("span.selectable-text")),
    hasCopyableText: Boolean(row.querySelector(".copyable-text")),
  };
}

/**
 * Bir düğümün kimliği: yalnızca yapı bilgisi, metin DEĞİL.
 *
 * Sınıf adları WhatsApp tarafından karartıldığı için rapora yazılmıyor,
 * yalnızca sayısı veriliyor — okunabilir bir bilgi taşımıyorlar.
 */
function describeNode(node) {
  if (!node || typeof node.tagName !== "string") return null;

  const classNames = typeof node.className === "string" ? node.className : "";

  return {
    etiket: node.tagName.toLowerCase(),
    id: node.id || null,
    testid: node.getAttribute?.("data-testid") ?? null,
    rol: node.getAttribute?.("role") ?? null,
    sinifSayisi: classNames.trim() ? classNames.trim().split(/\s+/).length : 0,
    // Flex sırası. 4 Aralık 2026'da hapın neden sohbetin tepesinde
    // çıktığını açıklayan alan tam bu oldu: panel flex, çocuklarının AÇIK
    // order değerleri var ve görsel sıra DOM sırasını değil onu izliyor.
    // Raporda yoktu, elle çıkarmak gerekti; bir daha gerekmesin.
    sira: orderOf(node),
  };
}

/**
 * Düğümün hesaplanmış `order` değeri (sayı olarak).
 *
 * Okunamazsa null: order kullanmayan bir düzende "0" yazmak, gerçekten 0
 * atanmış bir düğümden ayırt edilemez olurdu.
 */
function orderOf(node) {
  const view = node?.ownerDocument?.defaultView;
  if (typeof view?.getComputedStyle !== "function") return null;

  try {
    const parsed = Number.parseInt(view.getComputedStyle(node).order, 10);
    return Number.isInteger(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Flex kurallarına göre kardeşlerin GÖRSEL sırası.
 *
 * Neden hesaplanıyor: flex kapsayıcıda DOM sırası ile ekranda görünen sıra
 * ayrışabiliyor. Rapor yalnızca DOM sırasını verdiğinde "kapsayıcı footer'ın
 * hemen önünde" diyordu ve bu DOĞRUYDU — ama hap ekranın tepesindeydi.
 * Sıralama kuralı: önce order, eşitlikte DOM sırası.
 *
 * @param {Element[]} siblings
 * @returns {string[]} Okunabilir etiketler, görünecekleri sırada
 */
function visualOrderOf(siblings) {
  return siblings
    .map((node, index) => ({
      index,
      order: orderOf(node) ?? 0,
      label:
        node.id ||
        node.getAttribute?.("data-testid") ||
        node.tagName.toLowerCase(),
    }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map((item) => item.label + " (order " + item.order + ")");
}

/** Ekran koordinatları; ondalık gürültüsü raporu okunmaz hale getiriyordu. */
function rectOf(node) {
  if (typeof node?.getBoundingClientRect !== "function") return null;

  const rect = node.getBoundingClientRect();

  return {
    ust: Math.round(rect.top),
    alt: Math.round(rect.bottom),
    sol: Math.round(rect.left),
    genislik: Math.round(rect.width),
    yukseklik: Math.round(rect.height),
  };
}

/**
 * Yerleşimi belirleyen hesaplanmış stiller.
 *
 * Hapın neden yanlış yerde çıktığı sorusunun cevabı büyük ihtimalle burada:
 * mesaj listesi normal akıştan çıkmışsa (position: absolute) araya eklenen
 * kardeş düğüm yukarı fırlar.
 */
function styleOf(node) {
  const view = node?.ownerDocument?.defaultView;
  if (!node || typeof view?.getComputedStyle !== "function") return null;

  try {
    const style = view.getComputedStyle(node);

    return {
      position: style.position,
      display: style.display,
      flexDirection: style.flexDirection,
      order: style.order,
      top: style.top,
      bottom: style.bottom,
      height: style.height,
    };
  } catch {
    return null;
  }
}

/**
 * Hap kapsayıcısının DOM'da nereye düştüğünü ölçer.
 *
 * Neden gerekli: pill-bar.js kapsayıcıyı footer'ın hemen ÖNCESİNE ekliyor
 * (`parent.insertBefore(host, footer)`), ama 4 Aralık 2026'da gerçek
 * tarayıcıda hap sohbetin en üstünde çıktı. Bu bölüm iki olasılığı
 * birbirinden ayırıyor: ekleme noktası mı yanlış, yoksa ekleme doğru da
 * WhatsApp'ın düzeni mi beklediğimiz gibi değil.
 *
 * CEVAP (4 Aralık 2026 raporu): ekleme noktası DOĞRUYDU
 * (`footerinHemenOncesindeMi: true`), düzen beklediğimiz gibi değildi.
 * Panel `display: flex; flex-direction: column` ve çocuklarının açık order
 * değerleri var (footer=3, bizim kapsayıcı=0); flex görsel sırayı order'a
 * göre kurduğu için kapsayıcı sütunun en başına fırlıyordu. Düzeltme
 * `pill-bar.js` içindeki `matchFooterOrder`: kapsayıcı footer'ın order
 * değerini devralıyor. Bu bölüm artık o düzeltmenin denetim noktası —
 * `gorselSira` listesinde hap, footer'dan hemen önce görünmeli.
 *
 * GİZLİLİK: hiçbir metin içeriği okunmuyor — yalnızca etiket adları,
 * öznitelikler ve ölçüler.
 *
 * @param {ParentNode} [root]
 */
export function describePillPlacement(root = getDefaultRoot()) {
  if (!root || typeof root.querySelector !== "function") {
    return { durum: "kök yok" };
  }

  const host = root.querySelector(`#${PILL_HOST_ID}`);
  const footer = findComposerFooter(root);

  if (!host) {
    return {
      durum: "hap kapsayıcısı DOM'da yok — hiç çizilmemiş ya da silinmiş",
      footerBulundu: Boolean(footer),
    };
  }

  const parent = host.parentElement;
  const siblings = parent ? Array.from(parent.children) : [];

  return {
    durum: "kapsayıcı var",
    gizliMi: host.hidden === true,
    footerinHemenOncesindeMi:
      footer !== null && host.nextElementSibling === footer,
    ebeveyn: describeNode(parent),
    hostSirasi: siblings.indexOf(host),
    footerSirasi: footer ? siblings.indexOf(footer) : -1,
    kardesSayisi: siblings.length,
    kardesler: siblings.slice(0, 10).map(describeNode),
    // Ekranda görünen sıra. DOM sırasından ayrışabildiği için ayrı alan.
    gorselSira: visualOrderOf(siblings),
    olculer: {
      host: rectOf(host),
      footer: rectOf(footer),
      mesajListesi: rectOf(findMessageList(root)),
      panel: rectOf(findChatPanel(root)),
    },
    stiller: {
      ebeveyn: styleOf(parent),
      host: styleOf(host),
      footer: styleOf(footer),
      mesajListesi: styleOf(findMessageList(root)),
    },
  };
}

/**
 * DOM teşhis raporu üretir.
 *
 * counts:   her hedef için, her aday seçicinin kaç düğüm eşleştirdiği.
 *           Sıfır olan satır, kopan seçiciyi doğrudan gösteriyor.
 * outline:  bir mesaj satırının maskelenmiş yapısı.
 * rows:     her mesaj satırının parmak izi (yön işaretini bulmak için).
 *
 * @param {ParentNode} [root]
 */
export function describeDom(root = getDefaultRoot()) {
  const counts = {};

  const countFor = (selector) => {
    if (!root || typeof root.querySelectorAll !== "function") return 0;
    try {
      return root.querySelectorAll(selector).length;
    } catch {
      return -1; // geçersiz seçici
    }
  };

  for (const [target, candidates] of Object.entries(SELECTORS)) {
    counts[target] = {};
    for (const selector of candidates) {
      counts[target][selector] = countFor(selector);
    }
  }

  counts.ekYoklamalar = {};
  for (const [label, selector] of Object.entries(EXTRA_PROBES)) {
    counts.ekYoklamalar[label] = countFor(selector);
  }

  // Örnek olarak bir mesaj satırı: en bilgilendirici olandan başlayarak.
  const sample =
    queryFirst(SELECTORS.prePlainText, root)?.closest?.('div[role="row"]') ??
    queryFirst(['#main div[role="row"]'], root) ??
    queryFirst(SELECTORS.messageElement, root) ??
    queryFirst(SELECTORS.messageList, root);

  const rows =
    root && typeof root.querySelectorAll === "function"
      ? Array.from(root.querySelectorAll(DIAGNOSTIC_ROW_SELECTOR))
      : [];

  // Sanallaştırılmış satırlar boş kabuk: ne metin ne zaman damgası taşıyorlar.
  // Teşhiste işe yaramadıkları gibi, listenin başında durdukları için raporu
  // doldurup dolu satırları dışarıda bırakıyorlardı.
  const rendered = rows.filter(
    (row) =>
      row.querySelector("[data-virtualized]")?.getAttribute("data-virtualized") !==
      "true"
  );

  return {
    counts,
    rowCount: rows.length,
    renderedRowCount: rendered.length,
    // SON 20 dolu satır: en yeni mesajlar listenin sonunda.
    rows: rendered.slice(-20).map(rowSignature),
    outline: sample ? outlineElement(sample) : "kök bulunamadı",
    hapYerlesimi: describePillPlacement(root),
  };
}
