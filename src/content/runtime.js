// Uzantı bağlamının canlı olup olmadığını söyleyen TEK kaynak.
//
// SORUN — "Extension context invalidated":
// Uzantı yeniden yüklendiğinde (chrome://extensions → ↻) ya da güncellendiğinde,
// o sırada açık olan sekmelerdeki ESKİ içerik betiği sayfada çalışmaya devam
// ediyor. Ama bağlı olduğu uzantı örneği artık yok: betiğin yaptığı her
// chrome.runtime.* çağrısı "Extension context invalidated" hatası atıyor.
// Sayfa yenilenene (F5) kadar bu betik yetim kalıyor.
//
// Bu bir kusur değil, Chrome'un tasarımı. Kusur olan, yetim betiğin bunu fark
// etmeden çalışmaya devam etmesi: kullanıcı uzantı sayfasında kırmızı hata
// görüyor ve eklentinin bozulduğunu sanıyor.
//
// ÇÖZÜM: chrome.runtime.id bağlam geçersizleşince undefined oluyor. Tek
// güvenilir ve senkron gösterge bu; sendMessage'ın hata atmasını beklemek
// yakalanmamış promise reddi üretiyor (saha hatası tam olarak böyle çıktı).

/**
 * Uzantı bağlamı hâlâ geçerli mi?
 *
 * @returns {boolean} false ise bu sekmedeki betik yetim; hiçbir
 *   chrome.runtime.* çağrısı yapılmamalı.
 */
export function isExtensionAlive() {
  try {
    return Boolean(globalThis.chrome?.runtime?.id);
  } catch {
    // Bağlam yok olduğunda bazı sürümlerde erişimin kendisi atıyor.
    return false;
  }
}
