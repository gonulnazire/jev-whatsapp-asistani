# DOM anlık görüntüleri (fixtures)

Bu klasördeki HTML dosyaları, WhatsApp Web'in mesaj DOM'unun **sadeleştirilmiş**
kopyalarıdır. `message-reader.js` testleri bunları jsdom ile ayrıştırır.

## Önemli uyarı

Bu dosyalar WhatsApp Web'in bilinen yapısına göre **elle yazıldı**, canlı
uygulamadan yakalanmadı. Yani testler geçiyor olması, gerçek WhatsApp'ta
çalıştığı anlamına **gelmez**. Gerçek doğrulama tarayıcıda yapılır.

Sadeleştirme bilinçli: WhatsApp'ın rastgele üretilmiş sınıf adları (`_akbu`,
`_ao3e` gibi) burada temsilî olarak duruyor ama hiçbir seçici onlara bakmıyor
(CLAUDE.md kural 6). Testlerin dayandığı tek şeyler:

- `data-id` özniteliği (`true_`/`false_` öneki yön veriyor)
- `data-pre-plain-text` özniteliği (zaman damgası)
- `message-in` / `message-out` sınıfları
- `span.selectable-text` (mesaj metni)

## Gerçeğini nasıl yakalarım

WhatsApp DOM'u değişip bir test ya da eklenti bozulduğunda:

1. WhatsApp Web'de bir sohbet aç, F12 → Elements.
2. Bir mesaj balonunun üstünde `data-id` özniteliği taşıyan `div`'i bul
   (balonun kendisi değil, onu saran satır).
3. Sağ tık → **Copy → Copy outerHTML**.
4. Buradaki ilgili dosyanın içine yapıştır.
5. **Yapıştırmadan önce telefon numarasını ve gönderen adını temizle.**
   `data-id` içindeki numarayı `905551112233` gibi uydurma bir değerle,
   `data-pre-plain-text` içindeki adı `Ahmet` ile değiştir. Bu dosyalar
   depoya giriyor; gerçek kişisel veri girmemeli.

## Dosyalar

| Dosya | Ne test ediyor |
|---|---|
| `incoming-meeting.html` | Karşı taraftan gelen, buluşma içeren normal mesaj |
| `outgoing-meeting.html` | Kendi gönderdiğimiz mesaj (tetiklememeli) |
| `incoming-with-emoji.html` | Emoji `<img alt="...">` olarak geliyor, metne katılmalı |
| `incoming-no-text.html` | Yalnızca görsel içeren mesaj (metin yok) |
| `chat-panel-history.html` | Birden çok eski mesaj; observer'ın geçmişi atlaması için |
| `incoming-quoted-reply.html` | Alıntılı yanıt: satırda iki metin bloğu var, okuyucu GÖVDEYİ almalı |
