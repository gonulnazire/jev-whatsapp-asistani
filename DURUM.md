# Durum — Jev WhatsApp Eklentisi

> Projeye ara verildiğinde yazıldı. Son commit: `b22f059` · Sürüm: `0.5.2` · 323 test geçiyor.
> Devam ederken önce bu dosyayı oku, sonra `CLAUDE.md`'yi.

## Nerede kaldık

| Aşama | Durum | Not |
|---|---|---|
| 0 — İskelet | ✅ Bitti | Tarayıcıda doğrulandı |
| 1 — Mock sınıflandırıcı + hap | ✅ Kod bitti | **Hap tarayıcıda hiç görülmedi** |
| 2 — MutationObserver | ✅ Kod bitti | Tarayıcıda kısmen doğrulandı |
| 3 — Takvime ekleme | ✅ Kod bitti | Google Takvim sekmesi açıldığı görüldü |
| 4 — Gerçek Jev bağlantısı | 🟡 Kısmi | **Jev API belgeleri bekleniyor** |
| 5 — Aciliyet skoru | ⬜ Başlanmadı | Kapsamı konuşulacak |
| Ön filtre | ✅ Bitti | Aşama 2'den ertelenmişti, sonra yazıldı |

## Sıradaki iş: tarayıcıda doğrulama

Kodun tamamı yazıldı ama **uçtan uca hiç çalıştığı görülmedi**. Son oturumda WhatsApp'ın DOM'u değiştiği anlaşıldı ve uyum sağlandı; düzeltmelerden sonraki ilk deneme yapılmadı.

Kurulum: `chrome://extensions` → Geliştirici modu → Paketlenmemiş öğe yükle → bu klasör.
**Her kod değişikliğinden sonra: eklenti kartında ↻, sonra WhatsApp sekmesinde F5.**

### Doğrulanacaklar (sırayla)

1. **Observer tek seferde bağlanıyor mu?**
   Konsolda `[Jev] Observer bağlandı. N geçmiş mesaj işaretlendi` **bir kez** görünmeli.
   Tekrar tekrar "yeniden bağlandı" yazıyorsa ya da N=0 ise dur, daha ileri gitme.

2. **Hap görünüyor mu?** `Ctrl+Shift+Y` → giriş kutusunun üstünde hap belirmeli.
   15 sn sonra kaybolur · yazmaya başlayınca kaybolur · ESC kapatır · Tab+Enter çalışır.

3. **Kendi mesajım tetiklemiyor mu?** Bir mesaj gönder → hap çıkmamalı, konsolda `Giden mesaj atlandı`.

4. **Eski mesajlar tetiklemiyor mu?** Yukarı kaydır, sanallaştırılmış satırlar dolsun → hap yağmamalı.

5. **Gerçek gelen mesaj tetikliyor mu?** Başka bir hesaptan buluşma mesajı → hap çıkmalı.
   *(Kendine gönderdiğin mesajlar "giden" sayılır, işe yaramaz.)*

6. **Takvim açılıyor mu?** Hapa tıkla → Google Takvim sekmesi açılmalı, **dosya inmemeli**.

7. **`.ics` iniyor mu?** `.ics` düğmesi → dosya inmeli, takvim uygulamasında doğru görünmeli.

8. **Options sayfası** → eklenti kartı → Ayrıntılar → Uzantı seçenekleri. İzin akışı ve anahtar kaydı denenmedi.

### Bir şey bozulursa

`Ctrl+Shift+G` → DOM teşhis raporunu panoya kopyalar. Konsola hiçbir şey yazmaya gerek yok.
Rapor kişisel veri içermez: mesaj metni okunmaz, numara ve isim maskelenir.

## Jev için eksik olan tek şey

`src/background/jev-client.js` içinde **iki fonksiyon** boş:

```js
buildJevRequest({ state, endpoint, apiKey })  →  { url, method, headers, body }
parseJevResponse(payload)                     →  { intent, confidence, entities }
```

İkisi de `JevSchemaUnknownError` atıyor; service worker yakalayıp mock'a düşüyor, yani eklenti çalışmaya devam ediyor.

Gereken belgeler: **uç nokta adresi, kimlik doğrulama yöntemi, `state`/`questions` şeması, kota.**
Kota öğrenilince `toJevState`'e metin uzunluğu sınırı da eklenmeli.

Şema dışındaki her şey yazıldı ve test edildi: 1 sn zaman aşımı, HTTP hata türleri, yanıt şekil doğrulaması, Jev'e giden alanların kısıtlanması.

## Açık kararlar

- **Saat dilimi:** `datetime-tr.js` `Europe/Istanbul` varsayıyor (CLAUDE.md kararı). Yurt dışına çıkılırsa etkinlikler saat farkı kadar kayar. Tarayıcının kendi saat dilimini kullanmak 5 satırlık değişiklik — istenirse.
- **Aşama 5 (aciliyet skoru):** kapsamı hiç konuşulmadı.
- **Konum ve ödeme eylemleri:** ertelendi, kod yazılmadı.

## Bilinen eksikler

- `"5.12'de buluşalım"` yanlış okunur (saat `05:12` sanılır). Açık tarih biçimleri desteklenmiyor.
- `.ics` dosyasında RFC 5545 satır katlaması yok (uzun yer adlarında sorun çıkarabilir).
- Grup sohbetlerinde yön tespiti gerçek veriyle doğrulanmadı (`author` etiketi orada farklı davranabilir).
- `optional_host_permissions` bildirimi `https://*/*` — verilen izin dar ama bildirim geniş. Jev alan adı öğrenilince daraltılmalı.

## Mimariyle ilgili bilinmesi gerekenler

Bunlar CLAUDE.md'deki plandan **sapmalar**, nedenleriyle:

- **`src/content/bootstrap.js`** — manifest content script'leri ES modülü olarak yükleyemiyor; bu küçük dosya `index.js`'i dinamik `import` ile ayağa kaldırıyor.
- **`src/background/settings.js`** — service worker en üst düzeyinde `chrome` dinleyicileri olduğu için Node'da import edilemiyor; ayarların saf mantığı test edilebilsin diye ayrıldı.
- **`package.json`** — yalnızca `{"type":"module"}` + `jsdom` geliştirme bağımlılığı. Bundler yok. jsdom eklentiye girmez, sadece test içindir.

**Observer `#main`'e bağlanır, mesaj listesine değil.** Mesaj listesi kapsayıcısı WhatsApp'ın yeniden çizimleri sırasında değişiyor; oraya bağlanmak saniyede bir yeniden bağlanma ve gelen mesajların susturulması demekti. Bu hata bir kez yapıldı ve düzeltildi — geri alma.

**Yön tespiti bir zincir** (`message-reader.js` → `readDirection`): kuyruk → önceki satırdan miras → geometri → teslim durumu etiketi → hiçbiri tutmazsa mesajı atla. `message-in`/`message-out` sınıfları artık yok, sınıf adları karartılmış durumda.

## Komutlar

```bash
npm test          # 323 test, bağımlılık gerektirmeyen node --test
```

Tarayıcıda, eklenti bağlamında (`top` menüsünden eklentiyi seç):

```js
jevTest.status()          // observer bağlı mı, hangi sınıflandırıcı
jevTest.settings()        // ayar özeti (API anahtarı içermez)
jevTest.dom()             // DOM teşhisi
jevTest.prefilter("...")  // ön filtre geçirir mi
jevTest.event("...")      // çözümlenen tarih/saat
jevTest.url("...")        // takvim linki (sekme açmadan)
jevTest.try("...")        // tüm boru hattı
```

Konsola yazmadan: `Ctrl+Shift+Y` hapı test eder, `Ctrl+Shift+G` teşhis raporunu panoya kopyalar.
