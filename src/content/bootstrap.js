// Önyükleyici (bootstrap).
//
// Neden bu dosya var: Chrome'da manifest'in "content_scripts" listesiyle
// yüklenen dosyalar modül olarak çalıştırılamaz, yani içlerinde "import"
// kullanılamaz. Projeyi ES modülleriyle (bundler'sız) yazabilmek için
// manifest'e yalnızca bu klasik dosyayı koyuyoruz; gerçek modül ağacını
// buradan dinamik import ile yüklüyoruz.
//
// Bu dosya bilerek çok küçük tutuluyor: tek işi index.js'i ayağa kaldırmak.

(async () => {
  try {
    const entryUrl = chrome.runtime.getURL("src/content/index.js");
    const module = await import(entryUrl);
    await module.start();
  } catch (error) {
    // Eklenti güncellendiğinde ya da devre dışı bırakıldığında content script
    // sayfada kalıp "Extension context invalidated" hatası verebilir.
    // Bu beklenen bir durum, sayfayı yenilemek yeterli.
    console.error("[Jev] Content script yüklenemedi:", error);
  }
})();
