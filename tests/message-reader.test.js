// Mesaj okuyucu testleri.
//
// İki katman test ediliyor:
//  1) Saf string fonksiyonları (yön, kimlik, zaman damgası) — DOM gerekmez.
//  2) readMessage() — jsdom ile, tests/fixtures altındaki HTML üzerinde.
//
// Fixture'lar canlı WhatsApp'tan yakalanmadı, elle yazıldı (bkz.
// tests/fixtures/README.md). Yani bu testler mantığı doğruluyor, WhatsApp'ın
// güncel DOM'unu DOĞRULAMIYOR.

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
  readMessage,
  findMessageElements,
  collectMessageElements,
  createProcessedTracker,
} from "../src/content/message-reader.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Fixture dosyasını jsdom ile ayrıştırıp document döndürür. */
function loadFixture(name) {
  const html = readFileSync(path.join(here, "fixtures", name), "utf8");
  return new JSDOM(html).window.document;
}

/** Fixture'daki tek mesaj düğümünü verir. */
function messageNode(name) {
  return loadFixture(name).querySelector("[data-id]");
}

describe("parseDirection", () => {
  test("false_ öneki gelen mesaj demektir", () => {
    assert.equal(parseDirection("false_905551112233@c.us_3EB0AAAA"), "in");
  });

  test("true_ öneki giden mesaj demektir", () => {
    assert.equal(parseDirection("true_905551112233@c.us_3EB0BBBB"), "out");
  });

  test("tanınmayan biçimde null döndürür", () => {
    assert.equal(parseDirection("saçma"), null);
    assert.equal(parseDirection(""), null);
    assert.equal(parseDirection(undefined), null);
  });
});

describe("parseMessageId", () => {
  test("yalnızca mesaj kimliğini alır", () => {
    assert.equal(
      parseMessageId("false_905551112233@c.us_3EB0AAAA1111"),
      "3EB0AAAA1111"
    );
  });

  test("telefon numarasını kimliğe TAŞIMAZ", () => {
    // Gizlilik kuralı: bellekte tutulan kimlik numara içermemeli.
    const id = parseMessageId("false_905551112233@c.us_3EB0AAAA1111");

    assert.ok(!id.includes("905551112233"), `numara sızdı: ${id}`);
    assert.ok(!id.includes("@c.us"), `sohbet kimliği sızdı: ${id}`);
  });

  test("grup mesajında katılımcı numarasını almaz", () => {
    // Grup biçimi: false_<grup>@g.us_<mesaj>_<katılımcı numarası>
    // Son parçayı alsaydık katılımcının telefon numarasını saklardık.
    const id = parseMessageId(
      "false_905551112233-1600000000@g.us_3EB0EEEE5555_905559998877"
    );

    assert.equal(id, "3EB0EEEE5555");
    assert.ok(!id.includes("905559998877"), `katılımcı numarası sızdı: ${id}`);
  });

  test("eksik veya bozuk data-id için null döndürür", () => {
    assert.equal(parseMessageId("false_905551112233@c.us"), null);
    assert.equal(parseMessageId(""), null);
    assert.equal(parseMessageId(undefined), null);
  });
});

describe("parseSentAt", () => {
  test("Türkçe biçimi çözer", () => {
    const sentAt = parseSentAt("[19:42, 1.12.2026] Ahmet: ");

    assert.equal(sentAt, new Date(2026, 11, 1, 19, 42, 0, 0).getTime());
  });

  test("başında sıfır olan gün ve saati çözer", () => {
    const sentAt = parseSentAt("[09:05, 02.12.2026] Ayşe: ");

    assert.equal(sentAt, new Date(2026, 11, 2, 9, 5, 0, 0).getTime());
  });

  test("İngilizce arayüzdeki 12 saatlik biçimi çözer", () => {
    // Kullanıcı WhatsApp'ı İngilizce kullanıyorsa biçim M/D/YYYY + AM/PM olur.
    const sentAt = parseSentAt("[7:42 PM, 12/1/2026] Ahmet: ");

    assert.equal(sentAt, new Date(2026, 11, 1, 19, 42, 0, 0).getTime());
  });

  test("gece yarısını (12 AM) doğru çözer", () => {
    const sentAt = parseSentAt("[12:00 AM, 1/1/2026] Ahmet: ");

    assert.equal(sentAt, new Date(2026, 0, 1, 0, 0, 0, 0).getTime());
  });

  test("öğleni (12 PM) doğru çözer", () => {
    const sentAt = parseSentAt("[12:30 PM, 1/1/2026] Ahmet: ");

    assert.equal(sentAt, new Date(2026, 0, 1, 12, 30, 0, 0).getTime());
  });

  test("çözemediğinde null döndürür", () => {
    assert.equal(parseSentAt("gönderen adı yok"), null);
    assert.equal(parseSentAt(""), null);
    assert.equal(parseSentAt(undefined), null);
  });

  test("gönderen adını sonuca taşımaz", () => {
    // parseSentAt yalnızca bir sayı döndürür; ad hiçbir yere sızamaz.
    assert.equal(typeof parseSentAt("[19:42, 1.12.2026] Ahmet: "), "number");
  });
});

describe("readMessage: gelen mesaj", () => {
  test("yön, metin, kimlik ve zamanı okur", () => {
    const result = readMessage(messageNode("incoming-meeting.html"));

    assert.equal(result.direction, "in");
    assert.equal(result.text, "Yarın saat 19:00'da Kadıköy'de buluşalım mı?");
    assert.equal(result.id, "3EB0AAAA1111");
    assert.equal(result.sentAt, new Date(2026, 11, 1, 19, 42, 0, 0).getTime());
  });

  test("sonuçta gönderen adı ya da telefon numarası bulunmaz", () => {
    const result = readMessage(messageNode("incoming-meeting.html"));
    const serialized = JSON.stringify(result);

    assert.ok(!serialized.includes("Ahmet"), `gönderen adı sızdı: ${serialized}`);
    assert.ok(!serialized.includes("905551112233"), `numara sızdı: ${serialized}`);
  });

  test("emojiyi metne katar", () => {
    // Emoji <img alt="🙂"> olarak geliyor; düz textContent onu kaçırır.
    const result = readMessage(messageNode("incoming-with-emoji.html"));

    assert.equal(result.text, "Bugün akşam 8'de görüşelim 🙂");
  });
});

describe("readMessage: işlenmemesi gerekenler", () => {
  test("giden mesajı out olarak işaretler", () => {
    const result = readMessage(messageNode("outgoing-meeting.html"));

    assert.equal(result.direction, "out");
  });

  test("metni olmayan mesajda null döndürür", () => {
    assert.equal(readMessage(messageNode("incoming-no-text.html")), null);
  });

  test("data-id taşımayan düğümde null döndürür", () => {
    const document = loadFixture("incoming-meeting.html");
    const node = document.querySelector("[data-id]");
    node.removeAttribute("data-id");

    assert.equal(readMessage(node), null);
  });

  test("düğüm verilmezse null döndürür", () => {
    assert.equal(readMessage(null), null);
    assert.equal(readMessage(undefined), null);
  });
});

describe("readMessage: zaman damgası yedeği", () => {
  test("data-pre-plain-text yoksa okunma zamanını kullanır", () => {
    const document = loadFixture("incoming-meeting.html");
    const node = document.querySelector("[data-id]");
    node.querySelector("[data-pre-plain-text]").removeAttribute("data-pre-plain-text");

    const before = Date.now();
    const result = readMessage(node);

    assert.ok(result.sentAt >= before, "yedek zaman şimdiki zaman olmalı");
    assert.equal(result.sentAtExact, false, "zamanın tahmini olduğu belirtilmeli");
  });

  test("zaman damgası okunduğunda kesin olarak işaretlenir", () => {
    const result = readMessage(messageNode("incoming-meeting.html"));

    assert.equal(result.sentAtExact, true);
  });
});

describe("findMessageElements", () => {
  test("paneldeki tüm mesaj düğümlerini bulur", () => {
    const document = loadFixture("chat-panel-history.html");

    const elements = findMessageElements(document);

    assert.equal(elements.length, 3);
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
  // Observer'a DOM'a EKLENEN düğüm geliyor. O düğüm kimi zaman mesajın
  // kendisi, kimi zaman mesajı saran bir satır. İkisini de yakalamalı.

  test("eklenen düğümün kendisi mesajsa onu döndürür", () => {
    const node = messageNode("incoming-meeting.html");

    const found = collectMessageElements(node);

    assert.equal(found.length, 1);
    assert.equal(found[0], node);
  });

  test("eklenen düğüm bir sarmalayıcıysa içindeki mesajı bulur", () => {
    const document = loadFixture("incoming-meeting.html");
    const row = document.querySelector('div[role="row"]');

    const found = collectMessageElements(row);

    assert.equal(found.length, 1);
    assert.equal(found[0].getAttribute("data-id"), "false_905551112233@c.us_3EB0AAAA1111");
  });

  test("aynı mesajı iki kez döndürmez", () => {
    const document = loadFixture("chat-panel-history.html");
    const panel = document.querySelector("#main");

    const found = collectMessageElements(panel);

    assert.equal(found.length, 3);
    assert.equal(new Set(found).size, 3, "tekrar eden düğüm var");
  });

  test("metin düğümünde boş dizi döndürür", () => {
    const document = loadFixture("incoming-meeting.html");
    const textNode = document.createTextNode("merhaba");

    assert.deepEqual(collectMessageElements(textNode), []);
  });

  test("düğüm verilmezse boş dizi döndürür", () => {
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
    // Oturum uzadıkça Set sınırsız büyümesin: bellek sınırlı tutuluyor.
    const tracker = createProcessedTracker(3);

    tracker.seed(["a", "b", "c"]);
    tracker.add("d");

    assert.equal(tracker.size(), 3);
    assert.equal(tracker.has("a"), false, "en eski unutulmalıydı");
    assert.equal(tracker.has("d"), true);
  });

  test("aynı kimliği iki kez eklemek boyutu artırmaz", () => {
    const tracker = createProcessedTracker();

    tracker.add("a");
    tracker.add("a");

    assert.equal(tracker.size(), 1);
  });
});
