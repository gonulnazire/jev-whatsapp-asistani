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
    '#main div[role="application"]',
    "#main .copyable-area",
    "#main",
  ],

  // Tek bir mesaj. data-id öznitelikli düğüm, balonun kendisi değil onu
  // saran satırdır; yön bilgisi ve kimlik bu öznitelikte duruyor.
  // querySelectorAll ile kullanılır.
  messageElement: [
    "div.message-in[data-id], div.message-out[data-id]",
    "div[data-id]",
  ],

  // Mesaj metninin bulunduğu kapsayıcı. Emoji bunun içinde <img alt="..">
  // olarak durduğu için düz textContent yeterli değil; okuyucu düğümleri geziyor.
  messageText: [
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

/** Mesajların aktığı listeyi bulur (observer buna bağlanır). */
export function findMessageList(root) {
  return queryFirst(SELECTORS.messageList, root);
}
