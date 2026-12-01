// Options sayfası.
//
// Bu sayfa chrome.storage'a DOKUNMAZ. Her şeyi service worker'a mesajla
// soruyor ve yazdırıyor. Nedeni CLAUDE.md kural 5: API anahtarını yalnızca
// service worker okur. Options sayfası anahtarı YAZAR, hiç OKUMAZ — bu yüzden
// kayıtlı anahtar ekranda hiç gösterilmiyor, yalnızca "kayıtlı / kayıtlı
// değil" durumu gösteriliyor.
//
// İzinler (kural 3): Jev alan adı manifest'e sabit yazılmadı, çünkü uç nokta
// bilinmiyor. Bunun yerine optional_host_permissions tanımlı ve kullanıcı
// adresi kaydettiğinde yalnızca O alan adı için izin isteniyor. Sonuç:
// eklentinin etkin izni kullanıcının gerçekten kullandığı alan adıyla sınırlı.

const elements = {
  extensionEnabled: document.getElementById("extensionEnabled"),
  jevEnabled: document.getElementById("jevEnabled"),
  jevEndpoint: document.getElementById("jevEndpoint"),
  jevApiKey: document.getElementById("jevApiKey"),
  save: document.getElementById("save"),
  clearKey: document.getElementById("clearKey"),
  status: document.getElementById("status"),
  keyState: document.getElementById("keyState"),
  permissionState: document.getElementById("permissionState"),
};

/** Son okunan ayar özeti (anahtar içermez). */
let currentSettings = null;

// --- Yardımcılar ---------------------------------------------------------

function setStatus(message, kind = "") {
  elements.status.textContent = message;
  elements.status.dataset.kind = kind;
}

/**
 * Service worker'a mesaj gönderir.
 *
 * Hatayı yukarı atıyoruz: sessizce yutmak, kullanıcıya "kaydedildi" deyip
 * hiçbir şey kaydetmemek olurdu.
 */
async function ask(type, extra = {}) {
  const response = await chrome.runtime.sendMessage({ type, ...extra });

  if (!response?.ok) {
    throw new Error(response?.error ?? "Service worker yanıt vermedi");
  }

  return response;
}

/** Adresin kaynağını izin deseni olarak verir ("https://a.com/*"). */
function permissionPatternFor(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" ? `${url.origin}/*` : null;
  } catch {
    return null;
  }
}

// --- Arayüzü tazeleme ----------------------------------------------------

async function refreshPermissionState(endpoint) {
  const pattern = permissionPatternFor(endpoint);

  if (!pattern) {
    elements.permissionState.textContent = "adres girilmedi";
    return;
  }

  const granted = await chrome.permissions.contains({ origins: [pattern] });
  elements.permissionState.textContent = granted ? "verildi" : "verilmedi";
}

function render(settings) {
  currentSettings = settings;

  elements.extensionEnabled.checked = settings.extensionEnabled;
  elements.jevEnabled.checked = settings.jevEnabled;
  elements.jevEndpoint.value = settings.jevEndpoint ?? "";

  elements.keyState.textContent = settings.hasApiKey
    ? "kayıtlı"
    : "kayıtlı değil";

  // Anahtar alanı her zaman boş gösteriliyor: kayıtlı anahtar okunmuyor.
  elements.jevApiKey.value = "";

  void refreshPermissionState(settings.jevEndpoint ?? "");
}

async function load() {
  try {
    const { settings } = await ask("GET_OPTIONS_SETTINGS");
    render(settings);
    setStatus("");
  } catch (error) {
    setStatus(`Ayarlar okunamadı: ${error.message}`, "error");
  }
}

// --- Kaydetme ------------------------------------------------------------

/**
 * Jev için gereken host iznini ister.
 *
 * chrome.permissions.request bir kullanıcı hareketi (tıklama) içinde
 * çağrılmak zorunda; bu yüzden kaydet düğmesinin akışının içinde duruyor.
 *
 * @returns {Promise<boolean>} İzin verildi mi
 */
async function ensurePermission(endpoint) {
  const pattern = permissionPatternFor(endpoint);
  if (!pattern) return false;

  if (await chrome.permissions.contains({ origins: [pattern] })) return true;

  return chrome.permissions.request({ origins: [pattern] });
}

async function save() {
  const endpoint = elements.jevEndpoint.value.trim();
  const apiKey = elements.jevApiKey.value;
  const wantsJev = elements.jevEnabled.checked;

  // Jev açılmak isteniyorsa önce adresi doğruluyoruz; yanlış adresle
  // kaydedip sonra sessizce çalışmaması en kötü sonuç olurdu.
  if (wantsJev) {
    if (!permissionPatternFor(endpoint)) {
      setStatus(
        "Jev analizini açmak için geçerli bir https adresi gerekiyor.",
        "error"
      );
      return;
    }

    const granted = await ensurePermission(endpoint);
    if (!granted) {
      setStatus(
        "Bu alan adına izin verilmedi; Jev çağrısı yapılamaz. " +
          "İzin vermeden kaydetmek istersen Jev analizini kapat.",
        "error"
      );
      return;
    }
  }

  const patch = {
    extensionEnabled: elements.extensionEnabled.checked,
    jevEnabled: wantsJev,
    jevEndpoint: endpoint,
  };

  // Anahtar alanı boşsa kayıtlı anahtara dokunmuyoruz. Böylece kullanıcı
  // başka bir ayarı değiştirmek için anahtarı yeniden yazmak zorunda kalmıyor.
  if (apiKey.length > 0) patch.jevApiKey = apiKey;

  try {
    const { settings } = await ask("SET_SETTINGS", { patch });
    render(settings);

    if (settings.jevEnabled && !settings.jevUsable) {
      setStatus(
        "Kaydedildi. Jev açık ama kullanılabilir değil (anahtar ya da adres eksik); " +
          "yerel sınıflandırıcı çalışacak.",
        "error"
      );
      return;
    }

    setStatus("Kaydedildi.", "ok");
  } catch (error) {
    setStatus(`Kaydedilemedi: ${error.message}`, "error");
  }
}

async function clearKey() {
  if (!currentSettings?.hasApiKey) {
    setStatus("Kayıtlı anahtar yok.", "");
    return;
  }

  try {
    const { settings } = await ask("CLEAR_API_KEY");
    render(settings);
    setStatus("Anahtar silindi.", "ok");
  } catch (error) {
    setStatus(`Silinemedi: ${error.message}`, "error");
  }
}

// --- Bağlama -------------------------------------------------------------

elements.save.addEventListener("click", () => void save());
elements.clearKey.addEventListener("click", () => void clearKey());

// Adres değişince izin durumunu anında güncelliyoruz; kullanıcı kaydetmeden
// önce ne olacağını görsün.
elements.jevEndpoint.addEventListener("input", () => {
  void refreshPermissionState(elements.jevEndpoint.value.trim());
});

void load();
