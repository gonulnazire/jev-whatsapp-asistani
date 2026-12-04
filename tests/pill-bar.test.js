// Hap etiketi biçimlendirme testleri.
//
// Hapın çizimi (Shadow DOM, zamanlayıcılar) tarayıcı gerektirdiği için
// pipeline.test.js ve elle doğrulanıyor. Ama etiket METNİ saf bir fonksiyon ve
// kullanıcının gördüğü tek şey o; bu yüzden ayrı testi var.
//
// Aşama 3'te imza değişti: artık ham ipuçları değil, datetime-tr'nin
// çözümlediği etkinlik veriliyor. Böylece etiket gerçek tarihi gösteriyor.

import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import {
  formatPillLabel,
  hidePill,
  hostOrderFor,
  showPill,
} from "../src/content/pill-bar.js";

describe("formatPillLabel: kesin zaman", () => {
  test("gün ve saati birlikte gösterir", () => {
    const label = formatPillLabel({
      dayLabel: "Yarın",
      timeLabel: "19:00",
      allDay: false,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (Yarın 19:00)");
  });

  test("tarih etiketini olduğu gibi kullanır", () => {
    const label = formatPillLabel({
      dayLabel: "8 Aralık",
      timeLabel: "20:30",
      allDay: false,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (8 Aralık 20:30)");
  });
});

describe("formatPillLabel: belirsizlik uyarıları", () => {
  test("saat hiç yoksa kullanıcıyı uyarır", () => {
    // CLAUDE.md Aşama 3: belirsiz saatte "saat?" uyarısı gösterilir.
    const label = formatPillLabel({
      dayLabel: "Cuma",
      timeLabel: null,
      allDay: true,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (Cuma, saat?)");
  });

  test("saat tahmin edildiyse tahmini soru işaretiyle gösterir", () => {
    // Tahmini saklamıyoruz: kullanıcı neyin önerildiğini görüp karar veriyor.
    const label = formatPillLabel({
      dayLabel: "Yarın",
      timeLabel: "19:00",
      allDay: false,
      ambiguousHour: true,
    });

    assert.equal(label, "Takvime Ekle (Yarın 19:00?)");
  });
});

describe("formatPillLabel: eksik veri", () => {
  test("etkinlik yoksa yalın etiket döner", () => {
    assert.equal(formatPillLabel(undefined), "Takvime Ekle");
    assert.equal(formatPillLabel(null), "Takvime Ekle");
    assert.equal(formatPillLabel({}), "Takvime Ekle");
  });

  test("gün etiketi yoksa yalnızca saati gösterir", () => {
    const label = formatPillLabel({
      dayLabel: null,
      timeLabel: "19:00",
      allDay: false,
      ambiguousHour: false,
    });

    assert.equal(label, "Takvime Ekle (19:00)");
  });
});

// --- Yerleşim ------------------------------------------------------------
//
// 4 Aralık 2026 tarayıcı ölçümü: hap, footer'ın hemen önüne eklenmiş olmasına
// rağmen sohbetin EN ÜSTÜNDE — başlığın altında — çıktı. Teşhis raporu nedeni
// gösterdi: WhatsApp'ın sohbet paneli `display: flex; flex-direction: column`
// ve çocuklarına AÇIK `order` değerleri veriyor (footer'ın hesaplanmış order
// değeri 3). Flex düzeninde görsel sıra DOM sırasını değil `order`ı izlediği
// için order'ı 0 olan kapsayıcımız sütunun en başına fırlıyordu.
//
// Yerleşim bu yüzden artık testli: hata DOM sırasında DEĞİLDİ (insertBefore
// doğru çalışıyordu), görsel sıradaydı. Yalnızca "footer'dan önceki kardeş mi"
// diye bakan bir test bu kusuru göremezdi; bu yüzden aşağıda flex sıralaması
// da hesaplanıyor.

describe("hostOrderFor: footer'ın flex sırası", () => {
  test("sayısal order değerini olduğu gibi döndürür", () => {
    assert.equal(hostOrderFor("3"), "3");
    assert.equal(hostOrderFor("0"), "0");
    assert.equal(hostOrderFor("-1"), "-1");
  });

  test("boşluklu değeri normalize eder", () => {
    assert.equal(hostOrderFor(" 2 "), "2");
  });

  test("okunamayan değerde null döner (stile dokunulmaz)", () => {
    // getComputedStyle bazı ortamlarda boş dizge döndürüyor. O durumda
    // kapsayıcının stiline hiç dokunmamak doğru davranış: var olmayan bir
    // order'ı "0" diye yazmak, ileride WhatsApp düzenini değiştirirse
    // bizim sessizce yanlış yere yazdığımız bir değer olurdu.
    assert.equal(hostOrderFor(""), null);
    assert.equal(hostOrderFor(null), null);
    assert.equal(hostOrderFor(undefined), null);
    assert.equal(hostOrderFor("auto"), null);
  });
});

describe("showPill: hap footer'ın hemen üstüne yerleşir", () => {
  /** @type {Window} */
  let window;
  /** @type {Document} */
  let document;

  /**
   * WhatsApp'ın ölçülmüş panel düzenini taklit eder.
   *
   * DÜRÜST SINIR: jsdom düzen hesaplamıyor, yani "hap ekranda nerede çıktı"
   * sorusunu burada ölçemeyiz. Ölçebildiğimiz şey flex sıralamasının GİRDİSİ:
   * hangi çocuğun hangi order değerini taşıdığı. Gerçek kusur tam buradaydı.
   */
  function buildPanel(panelCss) {
    const dom = new JSDOM(
      `<!doctype html><html><head><style>
         #main { display: flex; flex-direction: column; }
         ${panelCss}
       </style></head><body>
         <div id="main">
           <header></header>
           <div class="panel-body"></div>
           <footer><div contenteditable="true" role="textbox"></div></footer>
         </div>
       </body></html>`,
      { pretendToBeVisual: true }
    );

    window = dom.window;
    document = dom.window.document;

    globalThis.window = window;
    globalThis.document = document;
    globalThis.MutationObserver = window.MutationObserver;
    // Dinleyiciler AbortSignal'ın jsdom realm'inden olmasını şart koşuyor
    // (pipeline.test.js'te aynı nedenle yapılıyor).
    globalThis.AbortController = window.AbortController;
    globalThis.AbortSignal = window.AbortSignal;
    globalThis.chrome = {
      // id gerçek API'de var ve uzantı yeniden yüklendiğinde KAYBOLUYOR.
      // "Extension context invalidated" durumunu testte böyle taklit ediyoruz.
      runtime: {
        id: "test-extension-id",
        getURL: (resource) => `chrome-extension://test/${resource}`,
      },
    };
  }

  /** Flex kurallarına göre görsel sıra: önce order, eşitlikte DOM sırası. */
  function visualOrder() {
    const children = Array.from(document.querySelector("#main").children);

    return children
      .map((node, index) => ({
        node,
        index,
        order: Number.parseInt(window.getComputedStyle(node).order || "0", 10),
      }))
      .sort((a, b) => a.order - b.order || a.index - b.index)
      .map(({ node }) => node.id || node.tagName.toLowerCase());
  }

  after(() => hidePill("test bitti"));

  /**
   * WhatsApp panelinin ölçülmüş order dağılımı.
   *
   * Sayılar uydurma değil: 4 Aralık 2026 raporunda footer'ın hesaplanmış
   * order değeri 3 ölçüldü ve kapsayıcımız (order=0) başlıkla gövde
   * arasına düştü — yani gövdenin order değeri 0 ile 3 arasında.
   */
  const OLCULEN_DUZEN = `
    #main header { order: 0; }
    #main .panel-body { order: 2; }
    #main footer { order: 3; }
  `;

  test("footer'ın order değerini devralır", () => {
    buildPanel(OLCULEN_DUZEN);

    assert.equal(showPill({ label: "Takvime Ekle" }), true);

    const host = document.getElementById("jev-pill-host");

    assert.ok(host, "kapsayıcı DOM'a eklenmeliydi");
    assert.equal(host.nextElementSibling.tagName, "FOOTER", "DOM sırası");
    assert.equal(host.style.order, "3", "flex sırası footer ile aynı olmalı");
  });

  test("görsel sırada hap, footer'dan hemen önce gelir", () => {
    const sira = visualOrder();
    const hapIndex = sira.indexOf("jev-pill-host");
    const footerIndex = sira.indexOf("footer");

    assert.ok(hapIndex >= 0, "hap sıralamada bulunamadı");
    assert.equal(
      footerIndex - hapIndex,
      1,
      `hap footer'dan hemen önce olmalıydı, sıra: ${sira.join(" > ")}`
    );
  });

  test("uzantı bağlamı geçersizleşince hap göstermiyor, hata atmıyor", () => {
    // SAHA HATASI (4 Aralık 2026): "Uncaught (in promise) Error: Extension
    // context invalidated" — pill-bar.js, chrome.runtime.getURL satırı.
    //
    // Nedeni kusur değil, Chrome'un tasarımı: uzantı ↻ ile yenilendiğinde
    // açık sekmedeki ESKİ içerik betiği sayfada çalışmaya devam ediyor ama
    // bağlı olduğu uzantı artık yok; her chrome.runtime.* çağrısı atıyor.
    // Doğru davranış sessizce çekilmek — kullanıcıya kırmızı hata değil.
    hidePill("yeni panel");
    buildPanel(OLCULEN_DUZEN);

    const olanId = globalThis.chrome.runtime.id;
    delete globalThis.chrome.runtime.id;

    try {
      assert.equal(showPill({ label: "Takvime Ekle (Yarın 19:00)" }), false);
      assert.equal(document.getElementById("jev-pill-host"), null);
    } finally {
      globalThis.chrome.runtime.id = olanId;
    }
  });

  test("panelde order kullanılmıyorsa yerleşim bozulmaz", () => {
    hidePill("yeni panel");
    // Hiçbir çocukta order yok: tümü 0, yani görsel sıra = DOM sırası.
    buildPanel("");

    assert.equal(showPill({ label: "Takvime Ekle" }), true);

    const host = document.getElementById("jev-pill-host");

    assert.equal(host.nextElementSibling.tagName, "FOOTER");
    assert.equal(host.style.order, "0", "order=0 zararsız, DOM sırası geçerli");
    assert.equal(visualOrder().at(-1), "footer");
  });
});
