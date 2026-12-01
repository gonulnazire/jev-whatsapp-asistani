// Ayar mantığı testleri.
//
// Bu dosyadaki en önemli test publicSettings ile ilgili olanlar: API
// anahtarının content script'e inmemesi (CLAUDE.md kural 5) bir "dikkat
// ederiz" sözü değil, test edilen bir sınır olmalı.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  publicSettings,
  isJevUsable,
  originOf,
  optionsSettings,
} from "../src/background/settings.js";

describe("DEFAULT_SETTINGS", () => {
  test("Jev kapalı başlar", () => {
    // Gizlilik varsayılanı: kullanıcı açıkça açmadan hiçbir ağ isteği olmaz.
    assert.equal(DEFAULT_SETTINGS.jevEnabled, false);
  });

  test("eklenti açık başlar", () => {
    assert.equal(DEFAULT_SETTINGS.extensionEnabled, true);
  });

  test("anahtar ve uç nokta boş başlar", () => {
    assert.equal(DEFAULT_SETTINGS.jevApiKey, "");
    assert.equal(DEFAULT_SETTINGS.jevEndpoint, "");
  });
});

describe("normalizeSettings", () => {
  test("eksik alanları varsayılanlarla doldurur", () => {
    const settings = normalizeSettings({ jevEnabled: true });

    assert.equal(settings.jevEnabled, true);
    assert.equal(settings.extensionEnabled, true);
    assert.equal(settings.jevApiKey, "");
  });

  test("depolama boşsa tüm varsayılanları verir", () => {
    assert.deepEqual(normalizeSettings(undefined), DEFAULT_SETTINGS);
    assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
    assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);
  });

  test("anahtarları boolean'a zorlar", () => {
    // Depolama bozulursa ya da elle düzenlenirse "true" metni gelebilir.
    const settings = normalizeSettings({ jevEnabled: "evet", extensionEnabled: 0 });

    assert.equal(settings.jevEnabled, true);
    assert.equal(settings.extensionEnabled, false);
  });

  test("uç nokta ve anahtardaki boşlukları kırpar", () => {
    const settings = normalizeSettings({
      jevEndpoint: "  https://api.ornek.com/v1/ask  ",
      jevApiKey: "  gizli-anahtar  ",
    });

    assert.equal(settings.jevEndpoint, "https://api.ornek.com/v1/ask");
    assert.equal(settings.jevApiKey, "gizli-anahtar");
  });

  test("bilinmeyen alanları taşımaz", () => {
    const settings = normalizeSettings({ birSey: "kotu" });

    assert.equal("birSey" in settings, false);
  });
});

describe("publicSettings", () => {
  const full = {
    jevEnabled: true,
    extensionEnabled: true,
    jevEndpoint: "https://api.ornek.com/v1/ask",
    jevApiKey: "cok-gizli-anahtar",
  };

  test("API anahtarını ASLA içermez", () => {
    const shared = publicSettings(full);

    assert.equal("jevApiKey" in shared, false);
    assert.ok(
      !JSON.stringify(shared).includes("cok-gizli-anahtar"),
      `anahtar sızdı: ${JSON.stringify(shared)}`
    );
  });

  test("anahtarın varlığını boolean olarak bildirir", () => {
    assert.equal(publicSettings(full).hasApiKey, true);
    assert.equal(publicSettings({ ...full, jevApiKey: "" }).hasApiKey, false);
  });

  test("uç noktayı değil yalnızca kaynağını paylaşır", () => {
    // Yol ve sorgu dizesi hesap bilgisi taşıyabilir; kaynak yeterli.
    const shared = publicSettings(full);

    assert.equal(shared.jevOrigin, "https://api.ornek.com");
    assert.equal("jevEndpoint" in shared, false);
  });

  test("anahtarları olduğu gibi aktarır", () => {
    const shared = publicSettings(full);

    assert.equal(shared.jevEnabled, true);
    assert.equal(shared.extensionEnabled, true);
  });
});

describe("originOf", () => {
  test("https adresin kaynağını verir", () => {
    assert.equal(
      originOf("https://api.ornek.com/v1/ask?x=1"),
      "https://api.ornek.com"
    );
  });

  test("standart olmayan portu korur", () => {
    assert.equal(originOf("https://api.ornek.com:8443/ask"), "https://api.ornek.com:8443");
  });

  test("http adresi reddeder", () => {
    // API anahtarı şifrelenmemiş bağlantıdan gitmemeli.
    assert.equal(originOf("http://api.ornek.com/ask"), null);
  });

  test("geçersiz adreste null döner", () => {
    assert.equal(originOf("api.ornek.com"), null);
    assert.equal(originOf(""), null);
    assert.equal(originOf(undefined), null);
  });
});

describe("isJevUsable", () => {
  const usable = {
    jevEnabled: true,
    extensionEnabled: true,
    jevEndpoint: "https://api.ornek.com/v1/ask",
    jevApiKey: "anahtar",
  };

  test("hepsi tamamsa kullanılabilir", () => {
    assert.equal(isJevUsable(usable), true);
  });

  test("anahtar kapalıysa kullanılamaz", () => {
    assert.equal(isJevUsable({ ...usable, jevEnabled: false }), false);
  });

  test("API anahtarı yoksa kullanılamaz", () => {
    assert.equal(isJevUsable({ ...usable, jevApiKey: "" }), false);
  });

  test("uç nokta yoksa ya da https değilse kullanılamaz", () => {
    assert.equal(isJevUsable({ ...usable, jevEndpoint: "" }), false);
    assert.equal(
      isJevUsable({ ...usable, jevEndpoint: "http://api.ornek.com/ask" }),
      false
    );
  });
});

describe("optionsSettings", () => {
  const full = {
    jevEnabled: true,
    extensionEnabled: false,
    jevEndpoint: "https://api.ornek.com/v1/ask",
    jevApiKey: "cok-gizli-anahtar",
  };

  test("options sayfasının düzenleyebilmesi için tam uç noktayı verir", () => {
    // Kullanıcı adresi düzeltebilsin diye yolu da görmesi gerekiyor.
    assert.equal(optionsSettings(full).jevEndpoint, "https://api.ornek.com/v1/ask");
  });

  test("API anahtarını yine de ASLA içermez", () => {
    const shared = optionsSettings(full);

    assert.equal("jevApiKey" in shared, false);
    assert.ok(!JSON.stringify(shared).includes("cok-gizli-anahtar"));
    assert.equal(shared.hasApiKey, true);
  });

  test("anahtarları aktarır", () => {
    assert.equal(optionsSettings(full).extensionEnabled, false);
    assert.equal(optionsSettings(full).jevEnabled, true);
  });
});
