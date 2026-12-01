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

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {{ start: Function, stop: Function }} */
let contentScript;
/** @type {Document} */
let document;
/** @type {Window} */
let window;

/** MutationObserver geri çağrıları microtask; bir tur beklemek gerekiyor. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

/**
 * Mesaj listesine yeni bir mesaj ekler — WhatsApp'ın canlı mesaj eklemesini
 * taklit ediyor. innerHTML yerine düğüm düğüm kuruyoruz ki gerçek DOM
 * davranışına yakın olsun.
 */
function appendMessage({ id, text, direction = "in" }) {
  const list = document.querySelector('#main div[role="application"]');

  const row = document.createElement("div");
  row.setAttribute("role", "row");

  const bubble = document.createElement("div");
  bubble.className = direction === "in" ? "message-in" : "message-out";
  bubble.setAttribute("data-id", `${direction === "in" ? "false" : "true"}_905551112233@c.us_${id}`);

  const copyable = document.createElement("div");
  copyable.className = "copyable-text";
  copyable.setAttribute("data-pre-plain-text", "[18:00, 1.12.2026] Ahmet: ");

  const outer = document.createElement("span");
  outer.className = "selectable-text";
  const inner = document.createElement("span");
  inner.textContent = text;

  outer.append(inner);
  copyable.append(outer);
  bubble.append(copyable);
  row.append(bubble);
  list.append(row);

  return bubble;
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

  // chrome API'sinin yalnızca gerçekten kullanılan iki parçası.
  globalThis.chrome = {
    runtime: {
      getURL: (resource) => `chrome-extension://test/${resource}`,
      sendMessage: async () => ({ type: "PONG" }),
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
  test("yeni panele bağlanır, yeni sohbetin geçmişini atlar", async () => {
    // Sohbet değişimini taklit ediyoruz: WhatsApp panelin içeriğini baştan
    // oluşturuyor, yani mesaj listesi düğümü yenisiyle yer değiştiriyor.
    //
    // Bu iki satır arasında await YOK ve olmamalı: JavaScript tek iş parçacıklı
    // olduğu için bekçi (setInterval) araya giremez. Araya girebilseydi boş
    // panele bağlanıp OTHER0001'i "canlı" sayardı.
    const oldList = document.querySelector('#main div[role="application"]');
    const newList = document.createElement("div");
    newList.setAttribute("role", "application");
    oldList.replaceWith(newList);
    appendMessage({ id: "OTHER0001", text: "Yarın saat 19:00'da buluşalım mı?" });

    window.jevTest.hide();

    // Bekçi saniyede bir çalışıyor; yeniden bağlanmasını bekliyoruz.
    await new Promise((resolve) => setTimeout(resolve, 1300));

    assert.equal(
      pillLabel(),
      null,
      "yeni sohbetin ekranda duran mesajı geçmiş sayılmalıydı"
    );

    // Yeniden bağlandıktan sonra canlı gelen mesaj tetiklemeli.
    appendMessage({ id: "OTHER0002", text: "Haftaya salı buluşuruz" });
    await tick();

    // Etiket "Haftaya" diyor, "Salı" değil: Aşama 1'de formatPillLabel ham
    // ipuçlarının İLKİNİ gösteriyor ve ipuçları metindeki konum sırasına göre
    // dizili ("haftaya" önce geliyor). Bu bilinçli bir geçici davranış —
    // Aşama 3'te datetime-tr.js "haftaya salı"yı tek bir somut tarihe çevirip
    // etiketi oradan kuracak.
    assert.equal(pillLabel(), "Takvime Ekle (Haftaya, saat?)");
  });

  test("sohbet değişince eski sohbetin hapı ekranda kalmaz", async () => {
    // Önce bir hap göster.
    appendMessage({ id: "OTHER0003", text: "Yarın 20:00'da buluşalım mı?" });
    await tick();
    assert.notEqual(pillLabel(), null, "önce hap görünmeliydi");

    // Sonra sohbeti değiştir.
    const list = document.querySelector('#main div[role="application"]');
    const nextList = document.createElement("div");
    nextList.setAttribute("role", "application");
    list.replaceWith(nextList);

    await new Promise((resolve) => setTimeout(resolve, 1300));

    assert.equal(pillLabel(), null, "hap sohbet değişince kapanmalıydı");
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
