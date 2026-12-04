// Uçtan uca boru hattı testi.
//
// Bu dosya Aşama 2'nin "bitti sayılır" ölçütünü otomatikleştiriyor:
//   - Başka bir hesaptan gelen buluşma mesajı hapı tetikliyor
//   - Kendi gönderdiğimiz mesajlar tetiklemiyor
//   - Sayfa yüklendiğinde ekranda duran eski mesajlar tetiklemiyor
//
// Birim testlerinden farkı: burada MutationObserver, message-reader,
// classifier ve pill-bar GERÇEKTEN birbirine bağlı çalışıyor. Birimler tek
// tek doğru olup aradaki kablolama yanlış olabilir; bu test onu yakalar.
//
// DÜRÜST SINIR: jsdom gerçek Chrome değil ve fixture gerçek WhatsApp DOM'u
// değil. Bu test "mantık ve kablolama doğru" diyor; "WhatsApp'ta çalışıyor"
// demiyor. Onu ancak tarayıcıda doğrulayabiliriz.

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import { findMessageList } from "../src/content/selectors.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {{ start: Function, stop: Function }} */
let contentScript;
/** @type {Document} */
let document;
/** @type {Window} */
let window;

/** MutationObserver geri çağrıları microtask; bir tur beklemek gerekiyor. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Content script'in chrome.runtime.onMessage dinleyicileri. */
const contentScriptListeners = [];

/**
 * Content script'in service worker'a gönderdiği her mesaj.
 *
 * Ön filtrenin gizlilik kapısı olarak çalıştığını doğrulamanın tek yolu bu:
 * durdurulan bir mesaj için BURAYA hiçbir kayıt düşmemeli.
 */
const sentToServiceWorker = [];

/** Service worker'ın content script'e mesaj göndermesini taklit eder. */
function sendToContentScript(message) {
  for (const listener of contentScriptListeners) listener(message);
}

/**
 * Mesaj listesine yeni bir mesaj ekler — WhatsApp'ın canlı mesaj eklemesini
 * taklit ediyor. innerHTML yerine düğüm düğüm kuruyoruz ki gerçek DOM
 * davranışına yakın olsun.
 */
/**
 * WhatsApp'ın zaman damgası biçimini üretir.
 *
 * Sabit bir tarih yerine gerçek zamana bağlı: canlı mesajlar her zaman
 * "az önce" gönderilmiş olur ve testler günün saatine göre değişmez.
 */
function timestampFor(ageMs) {
  const moment = new Date(Date.now() - ageMs);
  const pad = (value) => String(value).padStart(2, "0");

  return (
    `[${pad(moment.getHours())}:${pad(moment.getMinutes())}, ` +
    `${moment.getDate()}.${moment.getMonth() + 1}.${moment.getFullYear()}] Ahmet: `
  );
}

function appendMessage({ id, text, direction = "in", ageMs = 0 }, container) {
  const list = container ?? findMessageList();

  const row = document.createElement("div");
  row.setAttribute("role", "row");

  // Kimlik artık düz: sohbet kimliği ve telefon numarası taşımıyor.
  const bubble = document.createElement("div");
  bubble.setAttribute("data-id", id);
  bubble.setAttribute("data-testid", `conv-msg-${id}`);

  const rendered = document.createElement("div");
  rendered.setAttribute("data-virtualized", "false");

  const msgContainer = document.createElement("div");
  msgContainer.setAttribute("data-testid", "msg-container");

  // Kuyruk: yön zincirinin birinci halkası.
  const tail = document.createElement("span");
  tail.setAttribute("data-icon", direction === "in" ? "tail-in" : "tail-out");
  tail.setAttribute("data-testid", direction === "in" ? "tail-in" : "tail-out");

  const copyable = document.createElement("div");
  copyable.className = "copyable-text";
  // Gönderen adı bilerek burada: gizlilik testleri bunun sızmadığını arıyor.
  copyable.setAttribute("data-pre-plain-text", timestampFor(ageMs));

  const outer = document.createElement("span");
  outer.setAttribute("data-testid", "selectable-text");
  outer.className = "selectable-text";
  const inner = document.createElement("span");
  inner.textContent = text;

  const meta = document.createElement("div");
  meta.setAttribute("data-testid", "msg-meta");
  if (direction === "out") {
    // Teslim durumu etiketi yalnızca giden mesajlarda bulunur.
    const status = document.createElement("span");
    status.setAttribute("aria-label", " Okundu ");
    meta.append(status);
  }

  outer.append(inner);
  copyable.append(outer);
  msgContainer.append(tail, copyable, meta);
  rendered.append(msgContainer);
  bubble.append(rendered);
  row.append(bubble);
  list.append(row);

  return bubble;
}

/**
 * Sohbet değişimini taklit eder: WhatsApp panelin içeriğini baştan oluşturuyor.
 *
 * Mesaj listesini değil onu saran kapsayıcıyı değiştiriyoruz; böylece
 * findMessageList hangi adaya düşerse düşsün yeni bir düğüm buluyor ve
 * observer gerçekten yeniden bağlanıyor.
 *
 * @returns {Element} Yeni mesaj listesi
 */
function simulateChatSwitch() {
  const area = document.querySelector("#main .copyable-area");

  const freshArea = document.createElement("div");
  freshArea.className = "copyable-area";
  const freshList = document.createElement("div");
  freshArea.append(freshList);

  area.replaceWith(freshArea);
  return freshList;
}

/** Hapın şu anki etiketini okur; görünmüyorsa null. */
function pillLabel() {
  const host = document.getElementById("jev-pill-host");
  if (!host || host.hidden) return null;
  return host.shadowRoot?.querySelector(".label")?.textContent ?? null;
}

before(async () => {
  const fixture = readFileSync(
    path.join(here, "fixtures", "chat-panel-history.html"),
    "utf8"
  );

  const dom = new JSDOM(`<!doctype html><html><body>${fixture}</body></html>`, {
    pretendToBeVisual: true,
  });

  window = dom.window;
  document = dom.window.document;

  // Content script'in beklediği global ortamı kuruyoruz.
  globalThis.window = window;
  globalThis.document = document;
  globalThis.MutationObserver = window.MutationObserver;

  // AbortController'ı da jsdom'dan alıyoruz.
  //
  // Neden: jsdom'un addEventListener'ı, signal'in KENDİ AbortSignal sınıfından
  // olmasını şart koşuyor. Node'un global AbortController'ı farklı bir realm'den
  // geldiği için reddedilir. Tarayıcıda ikisi de aynı realm'de olduğundan bu
  // sorun yok; yani bu satır üretim kodundaki bir eksiği telafi etmiyor,
  // test ortamını tarayıcıya benzetiyor.
  globalThis.AbortController = window.AbortController;
  globalThis.AbortSignal = window.AbortSignal;

  // chrome API'sinin gerçekten kullanılan parçaları.
  //
  // onMessage'ı da taklit ediyoruz: service worker ayar değişikliğini content
  // script'e böyle bildiriyor ve options sayfasının anahtarlarının işe
  // yaradığını ancak bu yolu çalıştırarak doğrulayabiliriz.
  globalThis.chrome = {
    runtime: {
      // Gerçek API'de var; uzantı ↻ ile yenilendiğinde kaybolan şey bu.
      id: "test-extension-id",
      getURL: (resource) => `chrome-extension://test/${resource}`,
      sendMessage: async (message) => {
        sentToServiceWorker.push(message);

        if (message?.type === "GET_PUBLIC_SETTINGS") {
          return {
            ok: true,
            settings: {
              extensionEnabled: true,
              jevEnabled: false,
              jevUsable: false,
            },
          };
        }
        return { ok: true, type: "PONG" };
      },
      onMessage: {
        addListener: (listener) => contentScriptListeners.push(listener),
      },
    },
  };

  // Globaller kurulduktan SONRA import ediyoruz; modül yüklenirken DOM'a
  // ihtiyaç duymasa da pill-bar chrome.runtime.getURL çağırıyor.
  contentScript = await import("../src/content/index.js");

  await contentScript.start();
});

after(() => {
  // Bekçinin setInterval'i sökülmezse test süreci kapanmaz.
  contentScript?.stop();
});

describe("boru hattı: geçmiş mesajlar", () => {
  test("sayfa yüklendiğinde ekrandaki eski mesajlar hap tetiklemez", () => {
    // Fixture'da "Yarın saat 19:00'da buluşalım mı?" diye ESKİ bir mesaj var.
    // Mock onu kesinlikle buluşma sayar; yine de hap çıkmamalı.
    assert.equal(pillLabel(), null);
  });

  test("geçmiş mesajlar işlenmiş olarak işaretlenir", () => {
    assert.ok(
      window.jevTest.status().islenmisMesajSayisi >= 3,
      "fixture'daki 3 geçmiş mesaj işaretlenmeliydi"
    );
  });
});

describe("boru hattı: canlı gelen mesaj", () => {
  test("gelen buluşma mesajı hapı tetikler", async () => {
    appendMessage({ id: "NEW0001", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    assert.equal(pillLabel(), "Takvime Ekle (Yarın 19:00)");
  });

  test("aynı mesaj yeniden mutation alırsa ikinci kez işlenmez", async () => {
    const before = window.jevTest.status().islenmisMesajSayisi;

    // WhatsApp mesaj düğümüne tik/tepki eklediğinde bu olur.
    document
      .querySelector('[data-id$="NEW0001"]')
      .append(document.createElement("span"));
    await tick();

    assert.equal(window.jevTest.status().islenmisMesajSayisi, before);
  });
});

describe("demo kısayolu: Ctrl+Shift+Y", () => {
  // 4 Aralık 2026: canlı test (ikinci hesaptan mesaj) artık mümkün değil,
  // ama demo videosunda hapın gerçek bir cümleyle çıkması gerekiyor.
  // Kısayol giriş kutusuna YAZILAN metni boru hattından geçiriyor.
  // Kutuya yazmıyor, mesaj göndermiyor — yalnızca okuyor.

  const bas = async () => {
    document.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Y",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      })
    );
    await tick();
  };

  const composer = () =>
    document.querySelector('footer [contenteditable="true"]');

  // Kutuyu KULLANICI yazmış gibi dolduruyoruz; testten sonra eski haline
  // döndürmek şart, yoksa "WhatsApp'ın kendi düğümleri değişmeden kalır"
  // anlık görüntü testi bizim bıraktığımız yazıyı kusur sanıyor.
  const yaz = (text) => {
    const input = composer();
    const previous = input.textContent;
    input.textContent = text;
    return () => {
      input.textContent = previous;
    };
  };

  test("giriş kutusundaki metni kullanıyor", async () => {
    window.jevTest.hide();
    const geriAl = yaz("Yarın 17.30 da  balık yemeye gidiyo muyuz?");

    try {
      await bas();
      assert.equal(pillLabel(), "Takvime Ekle (Yarın 17:30)");
    } finally {
      geriAl();
    }
  });

  test("kutu boşken örnek cümleye düşüyor", async () => {
    window.jevTest.hide();
    const geriAl = yaz("");

    try {
      await bas();
      assert.equal(pillLabel(), "Takvime Ekle (Yarın 19:00)");
    } finally {
      geriAl();
    }
  });

  test("giriş kutusuna yazmıyor", async () => {
    // Sözleşmenin kendisi: eklenti composer'a dokunmaz.
    window.jevTest.hide();
    const geriAl = yaz("Yarın 19:00'da buluşalım mı?");

    try {
      await bas();
      assert.equal(composer().textContent, "Yarın 19:00'da buluşalım mı?");
    } finally {
      geriAl();
    }
  });
});

describe("teşhis: jevTest.sonlar()", () => {
  // Bu araç 4 Aralık 2026'da, "gelen mesajda hap çıkmıyor" sahası sırasında
  // eklendi: kapı günlükleri console.debug'a yazıldığı için Chrome'da
  // gizleniyordu ve "neden çıkmadı" sorusu ölçülemiyordu. Araç bozulursa
  // bir dahaki sahada yine körüz; o yüzden testi var.

  test("her satır için hangi kapıda durduğunu söylüyor", async () => {
    appendMessage({ id: "TANI0001", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    const rows = await window.jevTest.sonlar(3);

    assert.ok(rows.length > 0, "satır dönmedi");

    // kimlik, mesaj kimliğinin son 6 hanesi: "TANI0001" → "NI0001".
    const row = rows.find((candidate) => candidate.kimlik === "NI0001");
    assert.ok(row, `TANI0001 satırı bulunamadı: ${JSON.stringify(rows)}`);
    assert.equal(row.yon, "in");
    assert.ok(row.filtre.includes("cue"), `filtre: ${row.filtre}`);

    // Canlı gelen ve işlenen bir mesaj "geçmiş" diye etiketlenmemeli:
    // sahada bu ikisini karıştırmak yanlış teşhis demek.
    assert.match(row.kapi, /zaten işlendi/, `kapi: ${row.kapi}`);
  });

  test("Ctrl+Shift+S kısayolu aracı çalıştırıyor", async () => {
    // Kısayol bir konfor değil, zorunluluk: içerik betiği izole dünyada
    // çalıştığı için konsolun bağlam seçicisi "top"tayken window.jevTest
    // görünmüyor ("jevTest is not defined" — 4 Aralık 2026 sahası).
    // Kısayol koparsa teşhis yine erişilemez hale gelir.
    const original = console.table;
    let calls = 0;
    console.table = () => {
      calls += 1;
    };

    try {
      document.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "S",
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
        })
      );
      await tick();
    } finally {
      console.table = original;
    }

    assert.ok(calls > 0, "kısayol console.table'a hiç yazmadı");
  });

  test("mesaj metnini sızdırmıyor", async () => {
    // Teşhis çıktısı konsola yazılıyor ve kullanıcı bunu bize yapıştırıyor.
    // Metnin kendisi oraya düşerse, teşhis istemek mesaj içeriği istemek
    // olurdu. Yalnızca uzunluğu yazıyoruz.
    const dump = JSON.stringify(await window.jevTest.sonlar(5));

    assert.ok(!dump.includes("buluşalım"), dump);
    assert.ok(!dump.includes("Yarın saat"), dump);
  });
});

describe("boru hattı: tetiklememesi gerekenler", () => {
  test("kendi gönderdiğimiz mesaj hap tetiklemez", async () => {
    window.jevTest.hide();

    appendMessage({
      id: "NEW0002",
      text: "Tamam, yarın saat 19:00'da buluşalım",
      direction: "out",
    });
    await tick();

    assert.equal(pillLabel(), null);
  });

  test("nötr gelen mesaj hap tetiklemez", async () => {
    window.jevTest.hide();

    appendMessage({ id: "NEW0003", text: "Tamam, teşekkürler" });
    await tick();

    assert.equal(pillLabel(), null);
  });

  test("eşiği geçmeyen mesaj hap tetiklemez", async () => {
    window.jevTest.hide();

    // Fiil yok: tarih+saat = 0.65, eşik 0.7.
    appendMessage({ id: "NEW0004", text: "Yarın 19:00'da uçağım kalkıyor" });
    await tick();

    assert.equal(pillLabel(), null);
  });
});

describe("boru hattı: sohbet değişimi", () => {
  // Observer artık kararlı sohbet paneline (#main) bağlı, mesaj listesine
  // değil. Sohbet değişince yeniden bağlanmıyor; bunun yerine ekrandaki
  // mesaj kimlikleri tamamen değiştiği için "sohbet değişti" sinyali
  // üretiliyor ve hap kapatılıyor.
  //
  // Yeni sohbetin eski mesajlarını yaş sınırı eliyor; yeniden tohumlama
  // yapılmıyor çünkü o sırada gelen gerçek bir mesajı susturma riski var.

  test("yeni sohbetin eski mesajları hap tetiklemez", async () => {
    window.jevTest.hide();

    const newList = simulateChatSwitch();
    appendMessage(
      {
        id: "SWITCH0001",
        text: "Yarın saat 19:00'da buluşalım mı?",
        ageMs: 20 * 60 * 1000,
      },
      newList
    );
    await tick();

    assert.equal(pillLabel(), null, "yirmi dakikalık mesaj tetiklememeli");
  });

  test("yeni sohbette gelen canlı mesaj tetikler", async () => {
    appendMessage({ id: "SWITCH0002", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    assert.equal(pillLabel(), "Takvime Ekle (Yarın 19:00)");
  });

  test("observer sohbet değişiminde yeniden bağlanmaz", () => {
    // Yeniden bağlanma, her seferinde ekrandakileri "geçmiş" işaretlediği
    // için gerçek mesajları susturuyordu.
    assert.equal(window.jevTest.status().observerBagli, true);
  });

  test("sohbet değişince eski sohbetin hapı kapanır", async () => {
    // Önceki testten kalan hap ekranda.
    assert.notEqual(pillLabel(), null, "önce hap görünmeliydi");

    const newList = simulateChatSwitch();
    appendMessage(
      {
        id: "SWITCH0003",
        text: "Merhaba",
        ageMs: 60 * 60 * 1000,
      },
      newList
    );

    // Bekçi saniyede bir çalışıyor; kimlik kümesi kesişimini orada görüyor.
    await new Promise((resolve) => setTimeout(resolve, 1300));

    assert.equal(pillLabel(), null, "hap sohbet değişince kapanmalıydı");
  });
});

describe("boru hattı: takvime ekleme", () => {
  // Aşama 3'ün kabul ölçütü: "Hapa tıklayınca doğru tarih ve saatle
  // doldurulmuş bir Google Takvim sayfası açılıyor."
  //
  // window.open'ı kaydedici bir fonksiyonla değiştiriyoruz. Bu meşru bir
  // sınır: tarayıcı API'si burada bitiyor, bizim kodumuz değil.

  /** Hapı gösterip tıklar, açılan URL'yi döndürür. */
  async function clickPill({ id, text }) {
    const opened = [];
    const originalOpen = window.open;
    // Boş nesne döndürmek "sekme açıldı" demek; null dönerse kod .ics'e düşer.
    window.open = (url) => {
      opened.push(url);
      return {};
    };

    try {
      window.jevTest.hide();
      appendMessage({ id, text });
      await tick();

      const pill = document
        .getElementById("jev-pill-host")
        .shadowRoot.querySelector(".pill");
      pill.click();

      return opened;
    } finally {
      window.open = originalOpen;
    }
  }

  test("hapa tıklamak Google Takvim şablonunu açar", async () => {
    const opened = await clickPill({
      id: "CLICK0001",
      text: "Yarın saat 19:00'da buluşalım mı?",
    });

    assert.equal(opened.length, 1, "tam olarak bir sekme açılmalıydı");

    const url = new URL(opened[0]);

    assert.equal(
      url.origin + url.pathname,
      "https://calendar.google.com/calendar/render"
    );
    assert.equal(url.searchParams.get("action"), "TEMPLATE");
  });

  test("açılan linkte saat 19:00 kullanıcının diliminde doğru yazılıdır", async () => {
    const opened = await clickPill({
      id: "CLICK0002",
      text: "Yarın saat 19:00'da buluşalım mı?",
    });

    const dates = new URL(opened[0]).searchParams.get("dates");

    // Link UTC damgası taşıyor ve bunun karşılığı artık saat dilimine bağlı:
    // çözümleyici tarayıcının dilimini kullanıyor, yani "16:00Z" diye sabit
    // bir beklenti yazmak testi yalnızca İstanbul'a ayarlı makinelerde
    // geçirirdi. Bunun yerine damgayı geri çevirip DUVAR SAATİNİ ölçüyoruz:
    // sözleşme "19:00 UTC'de şu kadar" değil, "kullanıcının 19:00'u".
    assert.match(
      dates,
      /^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/,
      `beklenmeyen tarih aralığı: ${dates}`
    );

    const [startStamp, endStamp] = dates.split("/");

    /** "20261202T160000Z" → epoch ms */
    const instantOf = (stamp) =>
      Date.parse(
        `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}` +
          `T${stamp.slice(9, 11)}:${stamp.slice(11, 13)}:${stamp.slice(13, 15)}Z`
      );

    const wallClock = new Intl.DateTimeFormat("en-GB", {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });

    assert.equal(wallClock.format(new Date(instantOf(startStamp))), "19:00");
    assert.equal(wallClock.format(new Date(instantOf(endStamp))), "20:00");
  });

  test("mesajdaki yer etkinlik başlığına ve konumuna geçer", async () => {
    const opened = await clickPill({
      id: "CLICK0003",
      text: "Yarın 19:00'da Kadıköy'de buluşalım mı?",
    });

    const url = new URL(opened[0]);

    assert.equal(url.searchParams.get("text"), "Buluşma: Kadıköy");
    assert.equal(url.searchParams.get("location"), "Kadıköy");
  });

  test("mesaj metni linke sızmaz", async () => {
    const opened = await clickPill({
      id: "CLICK0004",
      text: "Yarın 19:00'da buluşalım mı? Doğum günü sürprizi var",
    });

    const decoded = decodeURIComponent(opened[0]);

    assert.ok(!decoded.includes("sürpriz"), `mesaj sızdı: ${decoded}`);
    assert.ok(!decoded.includes("Doğum"), `mesaj sızdı: ${decoded}`);
  });

  test("tıklandıktan sonra hap kaybolur", async () => {
    await clickPill({ id: "CLICK0005", text: "Yarın 19:00'da buluşalım mı?" });

    assert.equal(pillLabel(), null);
  });

  test("saat bilinmiyorsa tüm gün etkinliği açılır", async () => {
    const opened = await clickPill({
      id: "CLICK0006",
      text: "Yarın buluşalım mı?",
    });

    const dates = new URL(opened[0]).searchParams.get("dates");

    // Tüm gün etkinliği: saat yok, yalnızca iki tarih.
    assert.match(dates, /^\d{8}\/\d{8}$/, `beklenmeyen tarih aralığı: ${dates}`);
  });
});

describe("boru hattı: hapın yeri", () => {
  test("hap giriş kutusunun hemen üstüne eklenir", async () => {
    window.jevTest.hide();

    appendMessage({ id: "NEW0005", text: "Akşam 8'de görüşelim mi?" });
    await tick();

    const host = document.getElementById("jev-pill-host");
    const footer = document.querySelector("#main footer");

    assert.ok(host, "kapsayıcı oluşmalıydı");
    assert.equal(host.nextElementSibling, footer, "footer'dan hemen önce olmalı");
    assert.equal(host.parentElement, footer.parentElement, "footer ile kardeş olmalı");
  });

  test("hap içeriği Shadow DOM içinde durur", () => {
    const host = document.getElementById("jev-pill-host");

    assert.ok(host.shadowRoot, "Shadow DOM olmalı");
    // WhatsApp'ın ışık DOM'unda hiçbir metnimiz görünmemeli.
    assert.equal(host.textContent, "", "ışık DOM'a metin sızmış");
  });

  test("WhatsApp'ın kendi düğümleri değişmeden kalır", () => {
    const footer = document.querySelector("#main footer");
    const input = footer.querySelector('[contenteditable="true"]');

    // Kural 1: WhatsApp'ın düğümlerine dokunulmaz. Giriş kutusu hâlâ boş ve
    // bizim eklediğimiz hiçbir öznitelik taşımıyor.
    assert.equal(input.textContent, "");
    assert.equal(input.getAttribute("data-jev"), null);
  });
});

describe("boru hattı: ayarlar", () => {
  // Options sayfasındaki anahtarların gerçekten bir işe yaradığını
  // doğruluyoruz. Yol şu: options → service worker → SETTINGS_CHANGED
  // mesajı → content script. Burada son halkayı çalıştırıyoruz.
  //
  // Bu describe bloğu dosyanın SONUNDA olmalı: eklentiyi kapatıp açıyor,
  // yani kendinden sonraki testlerin durumunu etkileyebilirdi.

  test("başlangıçta service worker'dan alınan ayarlar uygulanır", () => {
    assert.deepEqual(window.jevTest.settings(), {
      extensionEnabled: true,
      jevEnabled: false,
      jevUsable: false,
    });
  });

  test("Jev kullanılabilir değilken yerel mock seçilir", () => {
    // Jev kapalı → hiçbir ağ isteği yapılmamalı, mock çalışmalı.
    assert.equal(window.jevTest.status().siniflandirici, "mock");
  });

  test("eklenti kapatılınca yeni mesajlar işlenmez", async () => {
    window.jevTest.hide();

    sendToContentScript({
      type: "SETTINGS_CHANGED",
      settings: { extensionEnabled: false, jevEnabled: false, jevUsable: false },
    });

    assert.equal(window.jevTest.status().observerBagli, false, "observer sökülmeliydi");

    appendMessage({ id: "OFF0001", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    assert.equal(pillLabel(), null, "eklenti kapalıyken hap çıkmamalı");
  });

  test("eklenti yeniden açılınca işlemeye devam eder", async () => {
    sendToContentScript({
      type: "SETTINGS_CHANGED",
      settings: { extensionEnabled: true, jevEnabled: false, jevUsable: false },
    });
    await tick();

    assert.equal(window.jevTest.status().observerBagli, true);

    // Kapalıyken gelen OFF0001 artık "geçmiş" sayıldı; yeni mesaj tetikler.
    appendMessage({ id: "ON0001", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    assert.equal(pillLabel(), "Takvime Ekle (Yarın 19:00)");
  });

  test("Jev kullanılabilir olunca jev sınıflandırıcıya geçilir", async () => {
    sendToContentScript({
      type: "SETTINGS_CHANGED",
      settings: { extensionEnabled: true, jevEnabled: true, jevUsable: true },
    });
    await tick();

    assert.equal(window.jevTest.status().siniflandirici, "jev");
  });
});

describe("boru hattı: ön filtre gizlilik kapısı", () => {
  // CLAUDE.md kural 4: ipucu taşımayan mesajlar cihazdan HİÇ çıkmaz.
  //
  // Bunu kanıtlamanın tek yolu, content script'in service worker'a
  // gönderdiği mesajları saymak. Önceki blok Jev sınıflandırıcısını etkin
  // bıraktı, yani sınıflandırma artık service worker'dan geçiyor —
  // tam olarak test etmek istediğimiz durum.

  test("önce: sınıflandırma gerçekten service worker'dan geçiyor", () => {
    assert.equal(window.jevTest.status().siniflandirici, "jev");
  });

  test("nötr mesaj service worker'a HİÇ gönderilmez", async () => {
    window.jevTest.hide();
    sentToServiceWorker.length = 0;

    appendMessage({ id: "PF0001", text: "Tamam, teşekkürler" });
    await tick();

    const classifyCalls = sentToServiceWorker.filter((m) => m.type === "CLASSIFY");

    assert.deepEqual(classifyCalls, [], "nötr mesaj cihazdan çıktı");
    assert.equal(pillLabel(), null);
  });

  test("gündelik sohbet de gönderilmez", async () => {
    sentToServiceWorker.length = 0;

    appendMessage({
      id: "PF0002",
      text: "Dün izlediğim film çok güzeldi, sana da öneririm",
    });
    await tick();

    assert.deepEqual(
      sentToServiceWorker.filter((m) => m.type === "CLASSIFY"),
      []
    );
  });

  test("buluşma mesajı gönderilir, ama yalnızca izin verilen alanlarla", async () => {
    sentToServiceWorker.length = 0;

    appendMessage({ id: "PF0003", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    const classifyCalls = sentToServiceWorker.filter((m) => m.type === "CLASSIFY");

    assert.equal(classifyCalls.length, 1, "buluşma mesajı gönderilmeliydi");
    assert.deepEqual(
      Object.keys(classifyCalls[0].message).sort(),
      ["locale", "sentAt", "text"],
      "izin verilmeyen alan gönderildi"
    );
  });

  test("gönderilen veride gönderen adı ya da mesaj kimliği yok", async () => {
    sentToServiceWorker.length = 0;

    appendMessage({ id: "PF0004", text: "Yarın 20:00'da buluşalım mı?" });
    await tick();

    const serialized = JSON.stringify(
      sentToServiceWorker.filter((m) => m.type === "CLASSIFY")
    );

    // Fixture'daki gönderen adı ve mesaj kimliği.
    assert.ok(!serialized.includes("Ahmet"), `gönderen adı sızdı: ${serialized}`);
    assert.ok(!serialized.includes("PF0004"), `mesaj kimliği sızdı: ${serialized}`);
    assert.ok(!serialized.includes("905551112233"), `numara sızdı: ${serialized}`);
  });
});

describe("boru hattı: eski mesajlar", () => {
  // Sanallaştırma ve yukarı kaydırma yüzünden eski mesajlar DOM'a sonradan
  // ekleniyor ve observer'a "yeni geldi" gibi görünüyor. Zaman damgası bunu
  // ayırt etmenin güvenilir yolu.

  test("az önce gelen mesaj hapı tetikler", async () => {
    window.jevTest.hide();

    appendMessage({ id: "AGE0001", text: "Yarın saat 19:00'da buluşalım mı?" });
    await tick();

    assert.equal(pillLabel(), "Takvime Ekle (Yarın 19:00)");
  });

  test("yarım saat önce gönderilmiş mesaj hap tetiklemez", async () => {
    window.jevTest.hide();

    appendMessage({
      id: "AGE0002",
      text: "Yarın saat 19:00'da buluşalım mı?",
      ageMs: 30 * 60 * 1000,
    });
    await tick();

    assert.equal(pillLabel(), null, "eski mesaj hap tetiklememeli");
  });

  test("eski mesaj service worker'a da gönderilmez", async () => {
    sentToServiceWorker.length = 0;

    appendMessage({
      id: "AGE0003",
      text: "Yarın saat 19:00'da buluşalım mı?",
      ageMs: 2 * 60 * 60 * 1000,
    });
    await tick();

    assert.deepEqual(
      sentToServiceWorker.filter((m) => m.type === "CLASSIFY"),
      [],
      "eski mesaj cihazdan çıktı"
    );
  });

  test("birkaç dakikalık mesaj hâlâ tetikler", async () => {
    // Sınır fazla dar olmamalı: kullanıcı başka sekmedeyken gelen mesaj
    // birkaç dakika gecikmeyle işlenebilir.
    window.jevTest.hide();

    appendMessage({
      id: "AGE0004",
      text: "Yarın saat 19:00'da buluşalım mı?",
      ageMs: 2 * 60 * 1000,
    });
    await tick();

    assert.notEqual(pillLabel(), null);
  });
});

// EN SONDA olması kasıtlı: bu blok betiği yetim bırakıp durduruyor, yani
// kendinden sonraki hiçbir test observer'a güvenemez.
describe("uzantı yeniden yüklenince (yetim betik)", () => {
  // SAHA HATASI (4 Aralık 2026): chrome://extensions sayfasında kırmızı
  // "Uncaught (in promise) Error: Extension context invalidated".
  // Uzantı ↻ ile yenilendiğinde açık sekmedeki ESKİ betik çalışmaya devam
  // ediyor; chrome.runtime'a dokunduğu anda atıyor ve her yeni mesajda
  // aynı hata tekrar üretiliyordu.

  test("yeni mesaj gelince hata atmıyor, hap da göstermiyor", async () => {
    window.jevTest.hide();

    const uyarilar = [];
    const originalWarn = console.warn;
    console.warn = (...args) => uyarilar.push(args.join(" "));

    const olanId = globalThis.chrome.runtime.id;
    delete globalThis.chrome.runtime.id;

    try {
      appendMessage({
        id: "ORPHAN01",
        text: "Yarın saat 19:00'da buluşalım mı?",
      });
      await tick();

      assert.equal(pillLabel(), null, "yetim betik hap gösterdi");
      assert.ok(
        uyarilar.some((line) => line.includes("sayfayı yenile")),
        `kullanıcıya ne yapacağı söylenmedi: ${JSON.stringify(uyarilar)}`
      );
      assert.equal(
        window.jevTest.status().observerBagli,
        false,
        "yetim betik observer'ı bırakmadı"
      );
    } finally {
      console.warn = originalWarn;
      globalThis.chrome.runtime.id = olanId;
    }
  });
});
