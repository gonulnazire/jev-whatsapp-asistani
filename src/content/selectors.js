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
