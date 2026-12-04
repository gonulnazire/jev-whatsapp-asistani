// Mesaj okuyucu testleri.
//
// Aralık 2026'da WhatsApp DOM'u değişti ve iki varsayım çöktü:
//   - data-id artık "false_905...@c.us_3EB0..." değil, düz bir kimlik
//   - message-in / message-out sınıfları tamamen kalktı
//
// Bu dosya hem yeni biçimi hem eski biçimi doğruluyor: eski biçim desteği
// bedava (birkaç satır) ve WhatsApp geri dönerse ya da farklı bir sürüm
// kullanılırsa eklenti çalışmaya devam ediyor.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import {
  parseDirection,
  parseMessageId,
  parseSentAt,
  readDirection,
  readMessageId,
  readMessage,
  findMessageElements,
  collectMessageElements,
  createProcessedTracker,
} from "../src/content/message-reader.js";

const here = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name) {
  const html = readFileSync(path.join(here, "fixtures", name), "utf8");
  return new JSDOM(html).window.document;
}

/** Fixture'daki tek mesaj düğümünü verir. */
function messageNode(name) {
  return loadFixture(name).querySelector("[data-id]");
}

/** Panel fixture'ındaki satırların mesaj düğümleri. */
function panelMessages() {
  const document = loadFixture("chat-panel-history.html");
  return Array.from(document.querySelectorAll('div[role="row"] [data-id]'));
}

describe("parseMessageId: yeni biçim", () => {
  test("düz kimliği olduğu gibi alır", () => {
    assert.equal(
      parseMessageId("AC6AB40AF9D29895EECE5BC2BED191AD"),
      "AC6AB40AF9D29895EECE5BC2BED191AD"
    );
  });

  test("kısa düz kimliği de alır", () => {
    assert.equal(parseMessageId("3EB01FAD2C382FB954ECBB"), "3EB01FAD2C382FB954ECBB");
  });
});

describe("parseMessageId: eski biçim (geriye dönük)", () => {
  test("yalnızca mesaj kimliğini alır", () => {
    assert.equal(
      parseMessageId("false_905551112233@c.us_3EB0AAAA1111"),
      "3EB0AAAA1111"
    );
  });

  test("telefon numarasını kimliğe TAŞIMAZ", () => {
    const id = parseMessageId("false_905551112233@c.us_3EB0AAAA1111");

    assert.ok(!id.includes("905551112233"), `numara sızdı: ${id}`);
    assert.ok(!id.includes("@c.us"), `sohbet kimliği sızdı: ${id}`);
  });

  test("grup mesajında katılımcı numarasını almaz", () => {
    const id = parseMessageId(
      "false_905551112233-1600000000@g.us_3EB0EEEE5555_905559998877"
    );

    assert.equal(id, "3EB0EEEE5555");
    assert.ok(!id.includes("905559998877"), `katılımcı numarası sızdı: ${id}`);
  });

  test("eksik parçalı eski biçimde null döner", () => {
    assert.equal(parseMessageId("false_905551112233@c.us"), null);
  });
});

describe("parseMessageId: geçersiz girdiler", () => {
  test("boş ve tanımsız girdide null döner", () => {
    assert.equal(parseMessageId(""), null);
    assert.equal(parseMessageId(undefined), null);
    assert.equal(parseMessageId(null), null);
  });
});

describe("parseDirection", () => {
  test("eski biçimdeki önekleri okur", () => {
    assert.equal(parseDirection("false_905551112233@c.us_3EB0AAAA"), "in");
    assert.equal(parseDirection("true_905551112233@c.us_3EB0BBBB"), "out");
  });

  test("yeni düz kimlikte yön bilgisi yoktur", () => {
    // Yeni biçim yön taşımıyor; karar DOM'daki başka işaretlerle veriliyor.
    assert.equal(parseDirection("AC6AB40AF9D29895EECE5BC2BED191AD"), null);
  });

  test("tanınmayan biçimde null döner", () => {
    assert.equal(parseDirection(""), null);
    assert.equal(parseDirection(undefined), null);
  });
});

describe("readDirection: 1. halka — kuyruk işareti", () => {
  test("tail-in taşıyan mesaj gelendir", () => {
    assert.equal(readDirection(messageNode("incoming-meeting.html")), "in");
  });

  test("tail-out taşıyan mesaj gidendir", () => {
    assert.equal(readDirection(messageNode("outgoing-meeting.html")), "out");
  });
});

describe("readDirection: 2. halka — önceki satırdan miras", () => {
  // WhatsApp kuyruğu yalnızca ardışık mesaj grubunun İLKİNE çiziyor.
  // Kuyruksuz bir mesaj, kendinden önceki kuyruklu mesajla aynı yöne ait.

  test("kuyruksuz gelen mesaj, önceki gelenden yönünü alır", () => {
    const messages = panelMessages();

    // 3. satır: kuyruk yok, bir öncekinde tail-in var.
    assert.equal(messages[2].getAttribute("data-id"), "AC0002IN");
    assert.equal(readDirection(messages[2]), "in");
  });

  test("kuyruksuz giden mesaj, önceki gidenden yönünü alır", () => {
    const messages = panelMessages();

    assert.equal(messages[4].getAttribute("data-id"), "AC0004OUT");
    assert.equal(readDirection(messages[4]), "out");
  });

  test("araya sanallaştırılmış satır girerse miras alınmaz", () => {
    // Sanallaştırılmış satırın içeriği yüklenmemiş; kuyruğu olup olmadığını
    // bilemeyiz. Yanlış mirastansa belirsizlik daha güvenli.
    const dom = new JSDOM(`
      <div id="main"><div>
        <div role="row"><div data-id="A">
          <div data-testid="msg-container">
            <span data-icon="tail-in"></span>
          </div>
        </div></div>
        <div role="row"><div data-id="B">
          <div data-virtualized="true"></div>
        </div></div>
        <div role="row"><div data-id="C">
          <div data-testid="msg-container"></div>
        </div></div>
      </div></div>
    `).window.document;

    const target = dom.querySelector('[data-id="C"]');

    assert.equal(readDirection(target), null);
  });
});

describe("readDirection: 3. halka — teslim durumu etiketi", () => {
  // Gelen mesajda "okundu / teslim edildi" diye bir şey olmaz; bu etiketin
  // varlığı mesajın bize ait olduğunu söyler. Dile bağlı olduğu için
  // zincirin sonlarında.

  test("okundu etiketi taşıyan kuyruksuz mesaj gidendir", () => {
    const dom = new JSDOM(`
      <div id="main"><div><div role="row"><div data-id="X">
        <div data-testid="msg-container">
          <div data-testid="msg-meta"><span aria-label=" Okundu "></span></div>
        </div>
      </div></div></div></div>
    `).window.document;

    assert.equal(readDirection(dom.querySelector("[data-id]")), "out");
  });

  test("İngilizce arayüzdeki etiketi de tanır", () => {
    const dom = new JSDOM(`
      <div id="main"><div><div role="row"><div data-id="X">
        <div data-testid="msg-container">
          <div data-testid="msg-meta"><span aria-label="Delivered"></span></div>
        </div>
      </div></div></div></div>
    `).window.document;

    assert.equal(readDirection(dom.querySelector("[data-id]")), "out");
  });
});

describe("readDirection: hiçbir işaret yoksa", () => {
  test("null döner — gelen varsayılmaz", () => {
    // En önemli test. Belirsizlikte "gelen" varsaymak, kullanıcının kendi
    // mesajına hap göstermek demek olurdu (CLAUDE.md değişmez kural 2).
    const dom = new JSDOM(`
      <div id="main"><div><div role="row"><div data-id="X">
        <div data-testid="msg-container"><span>metin</span></div>
      </div></div></div></div>
    `).window.document;

    assert.equal(readDirection(dom.querySelector("[data-id]")), null);
  });

  test("düğüm verilmezse null döner", () => {
    assert.equal(readDirection(null), null);
    assert.equal(readDirection(undefined), null);
  });
});

describe("parseSentAt", () => {
  test("Türkçe biçimi çözer", () => {
    assert.equal(
      parseSentAt("[19:42, 1.12.2026] Ahmet: "),
      new Date(2026, 11, 1, 19, 42, 0, 0).getTime()
    );
  });

  test("başında sıfır olan gün ve saati çözer", () => {
    assert.equal(
      parseSentAt("[09:05, 02.12.2026] Ayşe: "),
      new Date(2026, 11, 2, 9, 5, 0, 0).getTime()
    );
  });

  test("İngilizce arayüzdeki 12 saatlik biçimi çözer", () => {
    assert.equal(
      parseSentAt("[7:42 PM, 12/1/2026] Ahmet: "),
      new Date(2026, 11, 1, 19, 42, 0, 0).getTime()
    );
  });

  test("gece yarısını ve öğleni doğru çözer", () => {
    assert.equal(
      parseSentAt("[12:00 AM, 1/1/2026] Ahmet: "),
      new Date(2026, 0, 1, 0, 0, 0, 0).getTime()
    );
    assert.equal(
      parseSentAt("[12:30 PM, 1/1/2026] Ahmet: "),
      new Date(2026, 0, 1, 12, 30, 0, 0).getTime()
    );
  });

  test("çözemediğinde null döner", () => {
    assert.equal(parseSentAt("gönderen adı yok"), null);
    assert.equal(parseSentAt(""), null);
    assert.equal(parseSentAt(undefined), null);
  });

  test("gönderen adını sonuca taşımaz", () => {
    assert.equal(typeof parseSentAt("[19:42, 1.12.2026] Ahmet: "), "number");
  });
});

describe("readMessage: gelen mesaj", () => {
  test("yön, metin, kimlik ve zamanı okur", () => {
    const result = readMessage(messageNode("incoming-meeting.html"));

    assert.equal(result.direction, "in");
    assert.equal(result.text, "Yarın saat 19:00'da Kadıköy'de buluşalım mı?");
    assert.equal(result.id, "AC6AB40AF9D29895EECE5BC2BED191AD");
    assert.equal(result.sentAt, new Date(2026, 11, 1, 19, 42, 0, 0).getTime());
  });

  test("sonuçta gönderen adı ya da telefon numarası bulunmaz", () => {
    const serialized = JSON.stringify(
      readMessage(messageNode("incoming-meeting.html"))
    );

    assert.ok(!serialized.includes("Ahmet"), `gönderen adı sızdı: ${serialized}`);
    assert.ok(!serialized.includes("905551112233"), `numara sızdı: ${serialized}`);
  });

  test("emojiyi metne katar", () => {
    const result = readMessage(messageNode("incoming-with-emoji.html"));

    assert.equal(result.text, "Bugün akşam 8'de görüşelim 🙂");
  });
});

describe("readMessage: işlenmemesi gerekenler", () => {
  test("giden mesajı out olarak işaretler", () => {
    assert.equal(readMessage(messageNode("outgoing-meeting.html")).direction, "out");
  });

  test("metni olmayan mesajda null döner", () => {
    assert.equal(readMessage(messageNode("incoming-no-text.html")), null);
  });

  test("data-id taşımayan düğümde null döner", () => {
    const node = messageNode("incoming-meeting.html");
    node.removeAttribute("data-id");

    assert.equal(readMessage(node), null);
  });

  test("yönü belirlenemeyen mesajda null döner", () => {
    const dom = new JSDOM(`
      <div id="main"><div><div role="row"><div data-id="X">
        <div data-testid="msg-container">
          <div class="copyable-text" data-pre-plain-text="[19:42, 1.12.2026] Ahmet: ">
            <span class="selectable-text"><span>Yarın 19:00'da buluşalım</span></span>
          </div>
        </div>
      </div></div></div></div>
    `).window.document;

    assert.equal(readMessage(dom.querySelector("[data-id]")), null);
  });

  test("düğüm verilmezse null döner", () => {
    assert.equal(readMessage(null), null);
    assert.equal(readMessage(undefined), null);
  });
});

describe("readMessage: zaman damgası yedeği", () => {
  test("data-pre-plain-text yoksa okunma zamanını kullanır", () => {
    const node = messageNode("incoming-meeting.html");
    node.querySelector("[data-pre-plain-text]").removeAttribute("data-pre-plain-text");

    const before = Date.now();
    const result = readMessage(node);

    assert.ok(result.sentAt >= before);
    assert.equal(result.sentAtExact, false);
  });

  test("zaman damgası okunduğunda kesin olarak işaretlenir", () => {
    assert.equal(readMessage(messageNode("incoming-meeting.html")).sentAtExact, true);
  });
});

describe("findMessageElements", () => {
  test("paneldeki tüm mesaj düğümlerini bulur", () => {
    const document = loadFixture("chat-panel-history.html");

    // Sanallaştırılmış satır dahil altı mesaj.
    assert.equal(findMessageElements(document).length, 6);
  });

  test("mesaj içermeyen kökte boş dizi döndürür", () => {
    const document = new JSDOM("<div id='main'></div>").window.document;

    assert.deepEqual(findMessageElements(document), []);
  });

  test("kök verilmezse boş dizi döndürür", () => {
    assert.deepEqual(findMessageElements(null), []);
  });
});

describe("collectMessageElements", () => {
  test("eklenen düğümün kendisi mesajsa onu döndürür", () => {
    const node = messageNode("incoming-meeting.html");

    assert.deepEqual(collectMessageElements(node), [node]);
  });

  test("eklenen düğüm bir sarmalayıcıysa içindeki mesajı bulur", () => {
    const document = loadFixture("incoming-meeting.html");
    const row = document.querySelector('div[role="row"]');

    const found = collectMessageElements(row);

    assert.equal(found.length, 1);
    assert.equal(
      found[0].getAttribute("data-id"),
      "AC6AB40AF9D29895EECE5BC2BED191AD"
    );
  });

  test("aynı mesajı iki kez döndürmez", () => {
    const document = loadFixture("chat-panel-history.html");

    const found = collectMessageElements(document.querySelector("#main"));

    assert.equal(found.length, 6);
    assert.equal(new Set(found).size, 6);
  });

  test("metin düğümünde ve boş girdide boş dizi döndürür", () => {
    const document = loadFixture("incoming-meeting.html");

    assert.deepEqual(collectMessageElements(document.createTextNode("x")), []);
    assert.deepEqual(collectMessageElements(null), []);
  });
});

describe("createProcessedTracker", () => {
  test("eklenen kimliği hatırlar", () => {
    const tracker = createProcessedTracker();

    assert.equal(tracker.has("abc"), false);
    tracker.add("abc");
    assert.equal(tracker.has("abc"), true);
  });

  test("seed ile birden çok kimliği bir kerede işaretler", () => {
    const tracker = createProcessedTracker();

    tracker.seed(["a", "b", "c"]);

    assert.equal(tracker.has("b"), true);
    assert.equal(tracker.size(), 3);
  });

  test("reset hepsini unutur", () => {
    const tracker = createProcessedTracker();
    tracker.seed(["a", "b"]);

    tracker.reset();

    assert.equal(tracker.has("a"), false);
    assert.equal(tracker.size(), 0);
  });

  test("sınıra ulaşınca en eski kimliği unutur", () => {
    const tracker = createProcessedTracker(3);

    tracker.seed(["a", "b", "c"]);
    tracker.add("d");

    assert.equal(tracker.size(), 3);
    assert.equal(tracker.has("a"), false);
    assert.equal(tracker.has("d"), true);
  });

  test("aynı kimliği iki kez eklemek boyutu artırmaz", () => {
    const tracker = createProcessedTracker();

    tracker.add("a");
    tracker.add("a");

    assert.equal(tracker.size(), 1);
  });
});

describe("readMessageId", () => {
  // Geçmişi işaretlerken kullanılıyor. readMessage'dan ayrı olması şart:
  // sanallaştırılmış satırların metni olmadığı için readMessage null döner
  // ve o satırlar işaretlenmeden kalırdı. Kullanıcı yukarı kaydırıp onlar
  // dolunca observer "yeni mesaj geldi" sanardı.

  test("metni olan mesajın kimliğini okur", () => {
    assert.equal(
      readMessageId(messageNode("incoming-meeting.html")),
      "AC6AB40AF9D29895EECE5BC2BED191AD"
    );
  });

  test("METNİ OLMAYAN mesajın da kimliğini okur", () => {
    assert.equal(
      readMessageId(messageNode("incoming-no-text.html")),
      "ACBNUMARAAA9D2AF320A28F3ED97F11"
    );
  });

  test("sanallaştırılmış satırın kimliğini okur", () => {
    const document = loadFixture("chat-panel-history.html");
    const virtual = document.querySelector('[data-id="ACVIRTUAL0001"]');

    assert.equal(readMessageId(virtual), "ACVIRTUAL0001");
  });

  test("paneldeki TÜM satırlar kimlik veriyor", () => {
    // Altı satırın altısı da işaretlenebilmeli; biri bile atlanırsa
    // o mesaj ileride "yeni" sanılır.
    const document = loadFixture("chat-panel-history.html");

    const ids = findMessageElements(document).map(readMessageId).filter(Boolean);

    assert.equal(ids.length, 6);
  });

  test("kimliği olmayan düğümde null döner", () => {
    assert.equal(readMessageId(null), null);
    assert.equal(
      readMessageId(new JSDOM("<div></div>").window.document.querySelector("div")),
      null
    );
  });
});

describe("readMessage: alıntılı yanıt (quoted-message)", () => {
  // 4 Aralık 2026 raporunda ilk kez görülen yapı. Risk şu: satırda iki metin
  // bloğu var ve alıntı DOM'da önce geliyor. İlk eşleşmeyi alan bir okuyucu
  // yeni mesajı değil ALINTILANAN eski metni sınıflandırır — yani hap yanlış
  // mesajdan çıkar ve yanlış saati gösterir.
  const node = () => messageNode("incoming-quoted-reply.html");

  test("alıntılanan metni değil mesajın gövdesini okur", () => {
    const message = readMessage(node());

    assert.ok(message, "mesaj okunabilmeliydi");
    assert.equal(message.text, "Olur, cumartesi 14:00 bana uygun");
  });

  test("zaman damgasını da gövdeden okur", () => {
    // Alıntı 19:42'yi, gövde 20:05'i taşıyor. Yanlışını okumak Aşama 3'te
    // göreli tarihleri ("yarın") yanlış güne çözerdi.
    const message = readMessage(node());

    assert.equal(message.sentAtExact, true);
    assert.equal(message.sentAt, parseSentAt("[20:05, 2.12.2026] Ahmet: "));
  });

  test("yön alıntıdan etkilenmiyor", () => {
    assert.equal(readDirection(node()), "in");
  });
});
