// Seçici yedekleme zinciri testleri.
//
// WhatsApp DOM'u haber vermeden değişiyor. Bu yüzden her hedef için tek bir
// seçici değil, sırayla denenen bir aday listesi tutuyoruz. Buradaki testler
// o "sırayla dene, ilk tutanı kullan" mantığını doğruluyor.
//
// Not: gerçek DOM yerine querySelector'ı olan sahte bir kök veriyoruz.
// Bu bir mock değil, bağımlılık enjeksiyonu: fonksiyonun sözleşmesi
// "querySelector'ı olan bir şey ver" biçiminde tanımlı.

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import {
  queryFirst,
  queryAllFirst,
  SELECTORS,
  MESSAGE_DIRECTION_CLASSES,
  describeDom,
  sideFromRects,
} from "../src/content/selectors.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Panel fixture'ını jsdom ile yükler. */
function loadPanel() {
  const html = readFileSync(
    path.join(here, "fixtures", "chat-panel-history.html"),
    "utf8"
  );
  return new JSDOM(html).window.document;
}

/** Verilen eşlemeye göre cevap veren sahte bir DOM kökü üretir. */
function fakeRoot(matches) {
  return {
    querySelector(selector) {
      return Object.prototype.hasOwnProperty.call(matches, selector)
        ? matches[selector]
        : null;
    },
    querySelectorAll(selector) {
      return Object.prototype.hasOwnProperty.call(matches, selector)
        ? matches[selector]
        : [];
    },
  };
}

describe("queryFirst", () => {
  test("eşleşen ilk seçicinin sonucunu döndürür", () => {
    const node = { id: "bulundu" };
    const root = fakeRoot({ ".ikinci": node });

    assert.equal(queryFirst([".birinci", ".ikinci"], root), node);
  });

  test("adayları verilen sırada dener", () => {
    const first = { id: "birinci" };
    const second = { id: "ikinci" };
    const root = fakeRoot({ ".birinci": first, ".ikinci": second });

    assert.equal(queryFirst([".birinci", ".ikinci"], root), first);
  });

  test("hiçbir aday tutmazsa null döndürür", () => {
    assert.equal(queryFirst([".yok", ".bu da yok"], fakeRoot({})), null);
  });

  test("boş aday listesinde null döndürür", () => {
    assert.equal(queryFirst([], fakeRoot({})), null);
  });

  test("kök yoksa hata vermez", () => {
    assert.equal(queryFirst([".bir"], null), null);
  });
});

describe("queryAllFirst", () => {
  test("boş olmayan ilk sonucu döndürür", () => {
    const nodes = [{ id: "a" }, { id: "b" }];
    const root = fakeRoot({ ".bos": [], ".dolu": nodes });

    assert.deepEqual(queryAllFirst([".bos", ".dolu"], root), nodes);
  });

  test("sonucu her zaman gerçek bir dizi olarak verir", () => {
    // Tarayıcıda querySelectorAll NodeList döndürür; çağıran taraf map/filter
    // kullanabilsin diye diziye çeviriyoruz.
    const root = fakeRoot({ ".dolu": [{ id: "a" }] });

    assert.ok(Array.isArray(queryAllFirst([".dolu"], root)));
  });

  test("hiçbir aday tutmazsa boş dizi döndürür", () => {
    assert.deepEqual(queryAllFirst([".yok"], fakeRoot({})), []);
  });

  test("kök yoksa boş dizi döndürür", () => {
    assert.deepEqual(queryAllFirst([".bir"], null), []);
  });
});

describe("MESSAGE_DIRECTION_CLASSES", () => {
  test("gelen ve giden için sınıf adları tanımlı", () => {
    // Yön ayrımı öncelikle data-id ile yapılıyor; bunlar yedek.
    assert.equal(typeof MESSAGE_DIRECTION_CLASSES.in, "string");
    assert.equal(typeof MESSAGE_DIRECTION_CLASSES.out, "string");
  });
});

describe("SELECTORS sözlüğü", () => {
  test("her hedef için en az bir aday seçici var", () => {
    for (const [target, candidates] of Object.entries(SELECTORS)) {
      assert.ok(
        Array.isArray(candidates) && candidates.length > 0,
        `${target} için aday seçici listesi boş`
      );
    }
  });

  test("hapın ihtiyaç duyduğu hedefler tanımlı", () => {
    // Aşama 1 hapı çizmek için bu üçüne muhtaç.
    for (const target of ["chatPanel", "composerFooter", "messageInput"]) {
      assert.ok(target in SELECTORS, `${target} tanımlı olmalı`);
    }
  });

  test("mesaj yakalamanın ihtiyaç duyduğu hedefler tanımlı", () => {
    // Aşama 2: observer ve okuyucu bunlara muhtaç.
    for (const target of ["messageList", "messageElement", "messageText", "prePlainText"]) {
      assert.ok(target in SELECTORS, `${target} tanımlı olmalı`);
    }
  });
});

describe("describeDom: DOM teşhis aracı", () => {
  // WhatsApp DOM'u değiştiğinde hangi seçicinin koptuğunu bulmak için.
  // CLAUDE.md: "düzeltmeden önce bana yeni DOM yapısını göster."

  test("her aday seçici için eşleşme sayısı verir", () => {
    const report = describeDom(loadPanel());

    assert.equal(
      report.counts.messageElement["div.message-in[data-id], div.message-out[data-id]"],
      3
    );
    assert.equal(report.counts.chatPanel["#main"], 1);
  });

  test("hiç tutmayan seçiciyi sıfır olarak bildirir", () => {
    const empty = new JSDOM("<div id='main'></div>").window.document;

    const report = describeDom(empty);

    assert.equal(report.counts.messageElement["div[data-id]"], 0);
  });

  test("bir mesaj satırının yapısını çıkarır", () => {
    const report = describeDom(loadPanel());

    assert.ok(report.outline.includes("<div"), report.outline);
    assert.ok(report.outline.includes("data-id="), report.outline);
  });

  test("çıktıda mesaj METNİ bulunmaz", () => {
    // Teşhis çıktısı bana gönderilecek; mesaj içeriği içinde olmamalı.
    const report = describeDom(loadPanel());

    assert.ok(!report.outline.includes("Merhaba"), report.outline);
    assert.ok(!report.outline.includes("buluşalım"), report.outline);
  });

  test("telefon numarasını ve gönderen adını maskeler", () => {
    const report = describeDom(loadPanel());

    assert.ok(!report.outline.includes("905551112233"), report.outline);
    assert.ok(!report.outline.includes("Ahmet"), report.outline);
  });

  test("kök yoksa çökmez", () => {
    const report = describeDom(null);

    assert.equal(report.outline, "kök bulunamadı");
  });
});

describe("describeDom: satır parmak izleri", () => {
  // Her mesaj satırının ayırt edici özniteliklerini listeler. WhatsApp
  // sınıf adlarını karartınca yön bilgisinin nerede durduğunu bulmanın
  // tek yolu bu: tüm satırlara bakıp neyin değiştiğini görmek.

  test("her satır için bir parmak izi üretir", () => {
    const report = describeDom(loadPanel());

    assert.equal(report.rowCount, 3);
    assert.equal(report.rows.length, 3);
  });

  test("parmak izinde metnin ve zaman damgasının varlığı bildirilir", () => {
    const report = describeDom(loadPanel());

    assert.equal(report.rows[0].hasPrePlain, true);
    assert.equal(report.rows[0].hasSelectableText, true);
  });

  test("parmak izi mesaj METNİ içermez", () => {
    const report = describeDom(loadPanel());

    const serialized = JSON.stringify(report.rows);

    assert.ok(!serialized.includes("Merhaba"), serialized);
    assert.ok(!serialized.includes("buluşalım"), serialized);
  });

  test("parmak izi gönderen adını ve numarayı içermez", () => {
    const report = describeDom(loadPanel());

    const serialized = JSON.stringify(report.rows);

    assert.ok(!serialized.includes("Ahmet"), serialized);
    assert.ok(!serialized.includes("905551112233"), serialized);
  });

  test("satır yoksa boş liste döner", () => {
    const empty = new JSDOM("<div id='main'></div>").window.document;

    const report = describeDom(empty);

    assert.equal(report.rowCount, 0);
    assert.deepEqual(report.rows, []);
  });
});

describe("describeDom: yön ipucu ölçümü", () => {
  // Hipotez: data-pre-plain-text'te "]" sonrasında gönderen adı varsa mesaj
  // GELEN, yoksa GİDEN. Doğruysa her mesajda çalışan bir yön işareti olur
  // (tail-in yalnızca mesaj grubunun ilkinde bulunuyor).
  //
  // Ölçüm boolean: gönderen adının kendisi hiçbir zaman okunmuyor.

  test("gelen mesajda ad var olarak işaretlenir", () => {
    const report = describeDom(loadPanel());

    // Fixture'da gelen mesaj: "[14:00, 1.12.2026] Ahmet: "
    assert.equal(report.rows[0].prePlainHasName, true);
  });

  test("giden mesajda ad yok olarak işaretlenir", () => {
    const report = describeDom(loadPanel());

    // Fixture'da giden mesaj: "[14:01, 1.12.2026] "
    assert.equal(report.rows[1].prePlainHasName, false);
  });

  test("zaman damgası hiç yoksa null döner", () => {
    const dom = new JSDOM(
      `<div id="main"><div role="row"><div data-id="X"></div></div></div>`
    ).window.document;

    assert.equal(describeDom(dom).rows[0].prePlainHasName, null);
  });

  test("ölçüm gönderen adını sızdırmaz", () => {
    const report = describeDom(loadPanel());

    assert.equal(typeof report.rows[0].prePlainHasName, "boolean");
    assert.ok(!JSON.stringify(report.rows).includes("Ahmet"));
  });
});

describe("describeDom: yön için yer ve durum ölçümü", () => {
  // tail-in/tail-out yalnızca mesaj grubunun ilkinde bulunuyor, bu yüzden
  // her mesajda çalışan başka işaretler ölçülüyor:
  //   side       → balon satırda sağda mı solda mı (WhatsApp gidenleri sağa yaslar)
  //   metaStatus → "okundu/teslim edildi" gibi bir durum etiketi var mı
  //                (yalnızca giden mesajlarda bulunur)

  test("düzen bilgisi olmayan ortamda side null döner, hata vermez", () => {
    // jsdom düzen hesaplamadığı için tüm ölçüler sıfır gelir.
    const report = describeDom(loadPanel());

    assert.equal(report.rows[0].side, null);
  });

  test("durum etiketi olmayan satırda metaStatus false", () => {
    const report = describeDom(loadPanel());

    assert.equal(report.rows[0].metaStatus, false);
  });

  test("okundu etiketi taşıyan satırda metaStatus true", () => {
    const dom = new JSDOM(
      `<div id="main"><div role="row"><div data-id="X">
         <span aria-label=" Okundu "></span>
       </div></div></div>`
    ).window.document;

    assert.equal(describeDom(dom).rows[0].metaStatus, true);
  });

  test("teslim edildi etiketi de yakalanır", () => {
    const dom = new JSDOM(
      `<div id="main"><div role="row"><div data-id="X">
         <span aria-label="Teslim edildi"></span>
       </div></div></div>`
    ).window.document;

    assert.equal(describeDom(dom).rows[0].metaStatus, true);
  });

  test("durum ölçümü etiket METNİNİ sızdırmaz", () => {
    const dom = new JSDOM(
      `<div id="main"><div role="row"><div data-id="X">
         <span aria-label="Ahmet Yılmaz tarafından okundu"></span>
       </div></div></div>`
    ).window.document;

    const serialized = JSON.stringify(describeDom(dom).rows);

    assert.equal(describeDom(dom).rows[0].metaStatus, true);
    assert.ok(!serialized.includes("Ahmet"), serialized);
  });
});

describe("sideFromRects: balonun yanı", () => {
  // Yön tespiti için ölçülen düzen özelliği. Saf fonksiyon olarak ayrıldı
  // çünkü getBoundingClientRect jsdom'da hep sıfır döndürüyor ve mantığın
  // kendisi test edilemiyordu.

  const row = { left: 0, width: 1000 };

  test("solda duran balon sol döner", () => {
    assert.equal(sideFromRects(row, { left: 10, width: 300 }), "sol");
  });

  test("sağda duran balon sağ döner", () => {
    assert.equal(sideFromRects(row, { left: 690, width: 300 }), "sağ");
  });

  test("satırı neredeyse dolduran balonda null döner", () => {
    // Yan bilgisi anlamsız: balon zaten ortada.
    assert.equal(sideFromRects(row, { left: 0, width: 1000 }), null);
  });

  test("ortaya yakın balonda null döner", () => {
    assert.equal(sideFromRects(row, { left: 480, width: 40 }), null);
  });

  test("ölçü yoksa null döner", () => {
    assert.equal(sideFromRects(row, { left: 0, width: 0 }), null);
    assert.equal(sideFromRects({ left: 0, width: 0 }, { left: 0, width: 10 }), null);
    assert.equal(sideFromRects(null, null), null);
  });
});

describe("describeDom: sanallaştırılmış satırları eler", () => {
  // WhatsApp görünmeyen satırları boş kabuk olarak tutuyor. Teşhis raporu
  // bunları değil, İÇERİĞİ OLAN satırları göstermeli — yoksa listenin
  // başındaki boş kabuklar raporu doldurup işe yarar satırları dışarıda
  // bırakıyor.

  function panelWith(rows) {
    return new JSDOM(
      `<div id="main"><div role="application">${rows}</div></div>`
    ).window.document;
  }

  const emptyRow = (id) =>
    `<div role="row"><div data-id="${id}">
       <div data-virtualized="true"></div>
     </div></div>`;

  const filledRow = (id) =>
    `<div role="row"><div data-id="${id}">
       <div data-virtualized="false">
         <div data-testid="msg-container"><span class="selectable-text">x</span></div>
       </div>
     </div></div>`;

  test("yalnızca içeriği olan satırları raporlar", () => {
    const document = panelWith(
      emptyRow("A") + emptyRow("B") + filledRow("C") + filledRow("D")
    );

    const report = describeDom(document);

    assert.equal(report.rowCount, 4, "toplam satır sayısı bildirilmeli");
    assert.equal(report.renderedRowCount, 2);
    assert.deepEqual(
      report.rows.map((r) => r.dataId),
      ["C", "D"]
    );
  });

  test("hiç dolu satır yoksa boş liste döner", () => {
    const report = describeDom(panelWith(emptyRow("A")));

    assert.equal(report.rowCount, 1);
    assert.equal(report.renderedRowCount, 0);
    assert.deepEqual(report.rows, []);
  });

  test("çok satır varsa SON yirmisini verir", () => {
    // En yeni mesajlar listenin sonunda; işimize yarayanlar onlar.
    const many = Array.from({ length: 30 }, (_, i) => filledRow(`M${i}`)).join("");

    const report = describeDom(panelWith(many));

    assert.equal(report.rows.length, 20);
    assert.equal(report.rows[0].dataId, "M10");
    assert.equal(report.rows[19].dataId, "M29");
  });
});
