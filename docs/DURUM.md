# Durum — Jev WhatsApp Eklentisi

> Son güncelleme: **4 Aralık 2026**. Sürüm: `0.5.4` · 329 test geçiyor.
> Devam ederken önce bu dosyayı oku, sonra `CLAUDE.md`'yi.
>
> **Bu dosya mühendislik kaydıdır, tanıtım değil.** Eklentinin ne yaptığını
> öğrenmek için depo kökündeki `README.md`'ye bak.

## Nerede kaldık

| Aşama | Durum | Not |
|---|---|---|
| 0 — İskelet | ✅ Bitti | Tarayıcıda doğrulandı |
| 1 — Mock sınıflandırıcı + hap | ✅ Kod bitti | Hap tarayıcıda ÇIKTI ama yanlış yerde; neden bulundu ve düzeltildi, onay bekliyor |
| 2 — MutationObserver | ✅ Bitti | **4 Aralık 2026'da tarayıcıda doğrulandı** (aşağı bak) |
| 3 — Takvime ekleme | ✅ Kod bitti | Google Takvim sekmesi açıldığı görüldü |
| 4 — Gerçek Jev bağlantısı | 🟡 Kısmi | **Jev API belgeleri bekleniyor** |
| 5 — Aciliyet skoru | ⬜ Başlanmadı | Kapsamı konuşulacak |
| Ön filtre | ✅ Bitti | Aşama 2'den ertelenmişti, sonra yazıldı |

## Sıradaki iş: tarayıcıda doğrulama

4 Aralık 2026'da ilk iki adım tarayıcıda geçti: seçiciler gerçek DOM'da tutuyor ve observer bağlanıyor (ölçümler aşağıda). Aynı gün A4 denendi: **hap çıktı ama sohbetin tepesinde**. Nedeni ölçüldü ve düzeltildi (aşağıdaki "Flex sırası" bölümü); düzeltmenin kendisi **tarayıcıda henüz görülmedi**. Sıradaki iş: eklentiyi yenile, `Ctrl+Shift+Y` ile hapı çıkar ve giriş kutusunun üstünde olduğunu gör.

Kurulum: `chrome://extensions` → Geliştirici modu → Paketlenmemiş öğe yükle → bu klasör.
**Her kod değişikliğinden sonra: eklenti kartında ↻, sonra WhatsApp sekmesinde F5.**

### Doğrulanacaklar (sırayla)

1. ✅ **Observer tek seferde bağlanıyor mu?** — *4 Aralık 2026'da geçti.*
   Konsolda `[Jev] Observer bağlandı. 18 geçmiş mesaj işaretlendi` görüldü.
   `N = 18`, sıfır değil; tekrarlanan yeniden bağlanma bildirilmedi.
   (18'in ekrandaki 100 satırdan küçük olması kusur değil: tohumlama bağlanma
   anındaki ekrana göre yapılıyor, geri kalanı 5 dakikalık `MAX_MESSAGE_AGE_MS`
   kapısı eliyor.)

2. 🟡 **Hap görünüyor mu?** `Ctrl+Shift+Y` → giriş kutusunun üstünde hap belirmeli.
   15 sn sonra kaybolur · yazmaya başlayınca kaybolur · ESC kapatır · Tab+Enter çalışır.
   *4 Aralık 2026: hap göründü ama **sohbetin en üstünde**, başlığın altında.*
   *Neden bulundu ve düzeltildi (bkz. "Flex sırası"); bu adım yeniden denenecek.*
   *Yeri yanlışsa `Ctrl+Shift+G` raporundaki `hapYerlesimi.gorselSira` listesine bak:*
   *`jev-pill-host` tam `footer`'dan önce olmalı.*

3. **Kendi mesajım tetiklemiyor mu?** Bir mesaj gönder → hap çıkmamalı, konsolda `Giden mesaj atlandı`.

4. **Eski mesajlar tetiklemiyor mu?** Yukarı kaydır, sanallaştırılmış satırlar dolsun → hap yağmamalı.

5. **Gerçek gelen mesaj tetikliyor mu?** Başka bir hesaptan buluşma mesajı → hap çıkmalı.
   *(Kendine gönderdiğin mesajlar "giden" sayılır, işe yaramaz.)*

6. **Takvim açılıyor mu?** Hapa tıkla → Google Takvim sekmesi açılmalı, **dosya inmemeli**.

7. **`.ics` iniyor mu?** `.ics` düğmesi → dosya inmeli, takvim uygulamasında doğru görünmeli.

8. **Options sayfası** → eklenti kartı → Ayrıntılar → Uzantı seçenekleri. İzin akışı ve anahtar kaydı denenmedi.

### Doğrulanmış DOM gerçekleri (4 Aralık 2026, `Ctrl+Shift+G` raporu)

Teşhis raporu, 100 satırlık gerçek bir sohbette şunları ölçtü:

| Seçici / alan | Değer | Sonuç |
|---|---|---|
| `div[data-testid^="conv-msg-"]` | 100 | Birincil seçici çalışıyor |
| `div[data-id]` | 100 | **Aynı düğümler** — kimlik okuması güvenli |
| `data-id` biçimi | düz onaltılık (`ACB9505E...`) | `parseMessageId` destekliyor |
| `[data-testid="selectable-text"]` | 38 | Metin okunuyor |
| `[data-pre-plain-text]` | 32 | Gönderilme zamanı okunuyor |
| `tail-in` / `tail-out` | var | Yön zincirinin 3. halkası çalışıyor |
| `#main` | 1 | Observer hedefi yerinde |

### Flex sırası — hapın tepede çıkmasının nedeni (4 Aralık 2026)

`Ctrl+Shift+G` raporunun `hapYerlesimi` bölümü şunu gösterdi:

| Alan | Değer | Anlamı |
|---|---|---|
| `footerinHemenOncesindeMi` | `true` | Ekleme noktası **doğruydu** |
| `gizliMi` | `false` | Kapsayıcı görünürdü |
| `stiller.ebeveyn` | `display: flex`, `column` | Panel bir flex sütunu |
| `stiller.footer.order` | `3` | WhatsApp çocuklarına **açık order** veriyor |
| `stiller.host.order` | `0` | Bizim kapsayıcı varsayılan değerde |
| `olculer.host` | `ust: 64` | Hap başlığın hemen altında |
| `olculer.footer` | `ust: 666` | Giriş kutusu 600 piksel aşağıda |

Flex kapsayıcıda **görsel sıra DOM sırasını değil `order`'ı izliyor**. `order: 0`
olan kapsayıcımız, footer'ın hemen önüne eklenmiş olmasına rağmen sütunun en
başına fırlıyordu. `insertBefore` hiç bozulmamıştı; hatalı olan varsayım
"DOM'da önce olan ekranda da önce çıkar"dı.

**Düzeltme** (`pill-bar.js` → `matchFooterOrder`): kapsayıcı, footer'ın
hesaplanmış `order` değerini inline stille devralıyor. Eşit `order`'da sıralama
DOM sırasına döndüğü için hap tam footer'ın üstünde kalıyor. Sayı sabit
yazılmadı, her `ensureHost` çağrısında canlı footer'dan okunuyor — WhatsApp
sayıyı değiştirse de yer doğru kalır.

İki şey buna bağlı olarak değişti:

- Teşhis raporu artık her kardeşin `sira` (order) değerini ve hesaplanmış
  `gorselSira` listesini veriyor. Bu tanı için order değerleri elle
  çıkarılmak zorunda kalındı; bir daha gerekmesin.
- `tests/pill-bar.test.js` yerleşimi test ediyor (`hostOrderFor` + jsdom'da
  flex sıralaması). Test, düzeltme geri alınırsa kırmızıya dönüyor — denendi.

**Dürüst sınır:** jsdom düzen hesaplamıyor, yani test "hap ekranda şurada
çıkıyor" demiyor; "flex sıralamasının girdisi doğru" diyor. Gerçek yeri ancak
tarayıcıda görülür.

**Kapanan risk:** Bu dosyanın önceki sürümü, boru hattının "mesaj düğümü hem
`data-testid` hem `data-id` taşıyor" varsayımına yaslandığını ve varsayım
tutmazsa hapın **sessizce** hiç çıkmayacağını yazıyordu. Varsayım gerçek DOM'da
tutuyor; kimliği `data-testid`'den türeten fallback'e gerek kalmadı.

**Yön zincirinin ilk iki halkası artık ölü** (kod değişikliği gerekmiyor, zincir
tam bu durum için yazılmıştı):

- `parseDirection(data-id)` → `null`: yeni düz kimlik biçiminde `false_`/`true_`
  öneki yok, yani `data-id` yön bilgisi taşımıyor.
- `directionFromClass` → `null`: `div.message-in` = **0**, `div.message-out` = **0**.

Yön bu yüzden tamamen şu zincirden geliyor: `tail-in`/`tail-out` → önceki satırdan
miras → geometri (`side`) → teslim durumu. Rapor üçünün de veri taşıdığını
gösterdi. **A6 adımı (kendi mesajım hapı tetiklemiyor) asıl bunu test ediyor.**

`#main div[role="application"]` = 0, yani o seçici ölü — ama `selectors.js:46`'da
bilinçli bir yedek olarak duruyor, aday listesinde sırası gelince atlanıyor.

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
