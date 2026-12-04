# Durum — Jev WhatsApp Eklentisi

> Son güncelleme: **4 Aralık 2026**. Sürüm: `0.6.5` · 387 test geçiyor.
> Devam ederken önce bu dosyayı oku, sonra `CLAUDE.md`'yi.
>
> **KAPSAM KAPATILDI (4 Aralık 2026).** Jev API belgeleri gelmedi ve proje
> bilinçli olarak **yerel mock sınıflandırıcıyla** kapatıldı. Yarım kalan bir
> iş yok: Jev yolunun yalnızca istek/yanıt şeması boş ve o boşluk sessiz
> değil, `JevSchemaUnknownError` ile açıkça bildiriliyor. Kalan tek açık
> kalem tarayıcıda elle denenecek davranış adımları (aşağıda).
>
> **Bu dosya mühendislik kaydıdır, tanıtım değil.** Eklentinin ne yaptığını
> öğrenmek için depo kökündeki `README.md`'ye bak.

## Nerede kaldık

| Aşama | Durum | Not |
|---|---|---|
| 0 — İskelet | ✅ Bitti | Tarayıcıda doğrulandı |
| 1 — Mock sınıflandırıcı + hap | ✅ Bitti | **Hap 4 Aralık 2026'da doğru yerde görüldü** (giriş kutusunun üstünde) |
| 2 — MutationObserver | ✅ Bitti | **4 Aralık 2026'da tarayıcıda doğrulandı** (aşağı bak) |
| 3 — Takvime ekleme | ✅ Kod bitti | Google Takvim sekmesi açıldığı görüldü |
| 4 — Gerçek Jev bağlantısı | ⏸ Mock ile kapatıldı | Taşıma katmanı bitti, **şema boş**; belge gelirse iki fonksiyon doldurulur |
| 5 — Aciliyet skoru | ⛔ Kapsam dışı | 4 Aralık 2026'da kapsam dışı bırakıldı |
| Ön filtre | ✅ Bitti | Aşama 2'den ertelenmişti, sonra yazıldı |

## Teslim sınırı: ne bitti, ne bilerek yapılmadı

**Biten ve testli:** gelen mesajı yakalama (observer + yön zinciri), ön filtre
(gizlilik kapısı), mock niyet sınıflandırma, Türkçe tarih/saat çözümleme
(göreli ifadeler + açık tarihler), hap arayüzü (Shadow DOM, yerleşim, kapanma
kuralları), Google Takvim linki, RFC 5545 uyumlu `.ics`, ayarlar ve options
sayfası, Jev'e giden taşıma katmanı (1 sn zaman aşımı, HTTP hata türleri,
yanıt şekli doğrulaması, gönderilen alanların kısıtlanması). 387 test.

**Bilerek yapılmayan:**

- **Jev istek/yanıt şeması.** Belge yok; uydurulmuş bir şema sessiz yanlış
  sonuçlar üretirdi (CLAUDE.md Aşama 4 bunu açıkça yasaklıyor). Anahtar açık
  olsa bile cihazdan ağ isteği ÇIKMAZ: `buildJevRequest` istek kurulmadan
  hata atıyor, service worker mock'a düşüyor.
- **Aşama 5 (aciliyet skoru).** Kapsamı hiç netleşmedi, kapsam dışı bırakıldı.
- **Konum ve ödeme eylemleri.** CLAUDE.md'de ertelenmiş kalemler.

## "Extension context invalidated" (4 Aralık 2026) — kapatıldı

Uzantılar sayfasında kırmızı hata: `pill-bar.js` içindeki
`chrome.runtime.getURL` satırı.

Nedeni kusur değil, Chrome'un tasarımı: uzantı ↻ ile yenilendiğinde o sırada
açık olan sekmedeki ESKİ içerik betiği sayfada çalışmaya devam ediyor ama
bağlı olduğu uzantı örneği yok. Betiğin her `chrome.runtime.*` çağrısı
atıyor. Kusur olan, yetim betiğin bunu fark etmeden çalışmaya devam etmesiydi:
her yeni mesajda aynı hata yeniden üretiliyordu.

Çözüm `src/content/runtime.js` → `isExtensionAlive()`: `chrome.runtime.id`
bağlam geçersizleşince undefined oluyor, tek senkron ve güvenilir gösterge bu.
(`sendMessage`'ın atmasını beklemek yakalanmamış promise reddi üretiyor —
saha hatası tam olarak öyle çıkmıştı.)

- `showPill` bağlam ölüyse hiç denemiyor; `buildHost` ayrıca try/catch'li.
- `onMutations` ve `processMessageElement` yetim betiği bir kez durduruyor
  (`stop()`) ve kullanıcıya ne yapacağını söyleyen tek satır bırakıyor:
  "Uzantı yeniden yüklendi; … sayfayı yenile (F5)."

Testler: `pill-bar.test.js` (hap göstermiyor, hata atmıyor) ve
`pipeline.test.js` sonundaki "yetim betik" bloğu (yeni mesaj gelince hata yok,
hap yok, observer bırakılmış). Her iki kapıyı da kaldırıp testin kırmızıya
döndüğü doğrulandı. Test stub'larına `chrome.runtime.id` eklendi: gerçek
API'de var ve kaybolan şey tam olarak o.

## Canlı test kapandı (4 Aralık 2026) — demo yolu

İkinci hesapla canlı mesaj denemesi artık yapılamıyor. Bunun yerine
**Ctrl+Shift+Y** giriş kutusuna YAZILAN (gönderilmemiş) metni aynı boru
hattından geçiriyor: ön filtre → sınıflandırma → eşik → hap. Okuma yapılıyor,
kutuya yazılmıyor, mesaj gönderilmiyor; üç testi var
(`tests/pipeline.test.js` → "demo kısayolu").

Çekim senaryosu: `docs/demo-cekim.md`.

Gelen mesaj yolunun çalıştığı konsol günlükleriyle kanıtlı (4 Aralık 2026):
`Giden mesaj atlandı`, `Eski mesaj atlandı (4893 dk önce)`,
`Ön filtre geçti (time)` — yani yön tespiti, yaş kapısı ve boru hattına giriş
gerçek DOM'da çalışıyor. Eksik olan yalnızca uçtan uca canlı bir buluşma
mesajı gözlemi.

## Kalan tek iş: tarayıcıda elle denenecek davranış adımları

4 Aralık 2026'da ilk iki adım tarayıcıda geçti: seçiciler gerçek DOM'da tutuyor ve observer bağlanıyor (ölçümler aşağıda). Aynı gün A4 denendi: **hap çıktı ama sohbetin tepesinde**. Nedeni ölçüldü, düzeltildi ve **düzeltme aynı gün tarayıcıda doğrulandı** (aşağıdaki "Flex sırası" bölümü). Sıradaki iş hapın *davranışı*: 15 saniyelik süre, yazmaya başlayınca kapanma, ESC, Tab+Enter — bunların hiçbiri henüz denenmedi. Ardından 3. maddeden devam.

Kurulum: `chrome://extensions` → Geliştirici modu → Paketlenmemiş öğe yükle → bu klasör.

> **İKİ KEZ TUZAĞA DÜŞÜLDÜ — sırayı atlama:** önce eklenti kartında **↻**,
> sonra WhatsApp sekmesinde **F5**. Yalnızca F5 yapmak içerik betiğini
> tazelemez; eski kod çalışmaya devam eder ve düzeltilmiş bir hata
> "düzelmemiş" görünür. 4 Aralık 2026'da tam olarak bu oldu: konsolda
> `confidence=0.35` yazıyordu, oysa yeni kod aynı mesaja 0.80 veriyordu.
> Sürümü konsoldaki `[Jev] Content script yüklendi (vX.Y.Z)` satırından
> doğrula — manifest'teki sürümle aynı değilse kod eskidir.

### Saha hatası ve düzeltmesi: "gelen mesajda hap çıkmıyor" (4 Aralık 2026)

Gerçek mesaj: **"Yarın 17.30 da balık yemeye gidiyo muyuz?"** → hap çıkmadı.

Ölçüm (tahmin değil, boru hattı yerelde koşuldu):

```
ön filtre : GEÇTİ (date + time)
niyet     : meeting, confidence 0.65
eşik      : 0.70  →  gösterilmedi
```

Tarih 0.3 + saat 0.35 = 0.65; eksik olan 0.45'lik **buluşma ipucu**. Sözlükte
yalnızca "buluşalım/görüşelim" ailesi vardı; Türkçenin en sık davet biçimi olan
**"…-elim mi" / "…-iyo muyuz"** yoktu. Sözlüğe istek/soru kipindeki davet
kalıpları eklendi (gidelim, gidiyo muyuz, çıkalım, içelim, yiyelim, takılalım,
toplanalım, toplantı, davet…). Düz haber kipi **bilerek dışarıda**: "annem
yarın 17:00'de gidiyor" hâlâ hap çıkarmıyor ve bunun testi var.

Sözlük prefilter ile paylaşıldığı için gizlilik kapısı da aynı ölçüde genişledi
— bu zorunlu, çünkü ön filtre sınıflandırıcıdan dar olamaz (değişmez kural).

**Eşiği düşürmek (0.7 → 0.6) bilerek yapılmadı:** o yol tarih+saat taşıyan her
cümleye hap çıkarırdı ("faturayı yarın 17:00'ye kadar öde").

**Yeni araç: `jevTest.sonlar(5)`.** Hapın çıkmamasının sekiz ayrı nedeni var ve
hepsi `console.debug`'a yazılıyor — Chrome bunları "Default levels"ta
**gizliyor**, yani "hiç log yok" bilgisi hiçbir şey ifade etmiyordu. Araç son
satırları `readMessage` gözüyle tablolar: yön, yaş, işaretli mi, filtre
kategorileri, puan ve **hangi kapıda durduğu**. Mesaj metni yazılmaz (yalnızca
karakter sayısı) ve puanlama yerel mock'la yapılır, ağa çıkılmaz.

### Doğrulanacaklar (sırayla)

1. ✅ **Observer tek seferde bağlanıyor mu?** — *4 Aralık 2026'da geçti.*
   Konsolda `[Jev] Observer bağlandı. 18 geçmiş mesaj işaretlendi` görüldü.
   `N = 18`, sıfır değil; tekrarlanan yeniden bağlanma bildirilmedi.
   (18'in ekrandaki 100 satırdan küçük olması kusur değil: tohumlama bağlanma
   anındaki ekrana göre yapılıyor, geri kalanı 5 dakikalık `MAX_MESSAGE_AGE_MS`
   kapısı eliyor.)

2. ✅ **Hap görünüyor mu? — YERİ** *4 Aralık 2026'da geçti.*
   İlk denemede hap sohbetin en üstünde çıktı; nedeni bulunup düzeltildi
   (bkz. "Flex sırası"). İkinci rapor düzeltmeyi ölçtü: `host.order` artık `3`,
   hap `626–666` piksel aralığında, footer `666–730`. Yani tam giriş
   kutusunun üstünde. `gorselSira`: `… > div (3) > jev-pill-host (3) > footer (3)`.

   ⬜ **Hapın DAVRANIŞI henüz denenmedi:** 15 sn sonra kaybolma · yazmaya
   başlayınca kaybolma · ESC ile kapanma · Tab+Enter ile kullanılabilirlik.
   Yeri bir daha bozulursa `Ctrl+Shift+G` raporunda `hapYerlesimi.gorselSira`
   listesine bak: `jev-pill-host` tam `footer`'dan önce olmalı.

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

**Doğrulandı (aynı gün, ikinci `Ctrl+Shift+G` raporu):** `stiller.host.order`
`0` → **`3`**, `olculer.host` `ust: 64` → **`ust: 626, alt: 666`**, footer
`ust: 666`. Hap artık giriş kutusuna piksel piksel dayanıyor ve `gorselSira`
listesinde tam `footer`'dan önce duruyor. Panelin order dağılımı da raporda
görünür oldu: arka plan 0, başlık 0, gövde 2, footer 3.

**Yan etki (kabul edilmiş):** kapsayıcı bir flex öğesi olduğu için hap
görününce mesaj listesi 40 piksel kısalıyor, yani sohbet biraz yukarı
kayıyor. Tasarım kardeş düğüm dediği için bu doğal; istenirse hapı
`position: absolute` ile footer'ın üstüne bindirmek 5 satırlık bir değişiklik.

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

### Yön zinciri gerçek sohbette doğrulandı (4 Aralık 2026, ikinci rapor)

İkinci rapor, ilki gibi tek yönlü bir sohbette değil, **33 satırlık karşılıklı
bir sohbette** alındı (25'i dolu). Yön işaretleri 20 satırda **hiç çelişmedi**:

| İşaret | Gelen satırlar | Giden satırlar |
|---|---|---|
| `tail-in` / `tail-out` | `tail-in` | `tail-out` |
| `side` (geometri) | hepsi `sol` | hepsi `sağ` |
| `metaStatus` (teslim etiketi) | hepsi `false` | hepsi `true` |
| `ariaSaysSelf` ("siz") | `false` | **1 satırda `false`** |

İki sonuç:

- **Kuyruksuz satırlarda miras doğru çalışıyor.** Kuyruğu olmayan 6 satırın
  her birinde, geriye doğru ilk kuyruklu satır aynı yöne aitti — biri
  mirasını iki satır geriden aldı, `MAX_INHERIT_LOOKBACK = 30` olduğu için
  sorun değil. Aynı 6 satırda `directionFromPreviousRows`, geometri (`side`)
  ve teslim etiketi (`metaStatus`) aynı cevabı verdi: üç halka birbirini
  bağımsız olarak doğruladı.
- **`ariaSaysSelf` güvenilmez:** giden bir satırda `aria-label` "siz"
  içermiyordu. Bu alan yalnızca teşhis raporunda duruyor, yön zincirinde
  KULLANILMIYOR — doğru karar olduğu bu veriyle görüldü.

Raporda ilk kez görülen etiketler: `quoted-message`, `author` (alıntılı
yanıtta, grup sohbeti olmadan da çıkıyor), `reaction-bubble`,
`reaction-bubble-item`, `reaction-entry-point`. `author`'ın alıntılarda da
bulunması, grup sohbeti varsayımını tek başına taşıyamayacağı anlamına
geliyor. Alıntıların yarattığı risk "Bilinen eksikler" bölümünde.

`#main div[role="application"]` = 0, yani o seçici ölü — ama `selectors.js:46`'da
bilinçli bir yedek olarak duruyor, aday listesinde sırası gelince atlanıyor.

### Bir şey bozulursa

`Ctrl+Shift+G` → DOM teşhis raporunu panoya kopyalar. Konsola hiçbir şey yazmaya gerek yok.
Rapor kişisel veri içermez: mesaj metni okunmaz, numara ve isim maskelenir.

## Jev şeması gelirse: tam olarak ne yapılacak

`src/background/jev-client.js` içinde **iki fonksiyon** boş:

```js
buildJevRequest({ state, endpoint, apiKey })  →  { url, method, headers, body }
parseJevResponse(payload)                     →  { intent, confidence, entities }
```

İkisi de `JevSchemaUnknownError` atıyor; service worker yakalayıp mock'a düşüyor, yani eklenti çalışmaya devam ediyor.

Gereken belgeler: **uç nokta adresi, kimlik doğrulama yöntemi, `state`/`questions` şeması, kota.**
Kota öğrenilince `toJevState`'e metin uzunluğu sınırı da eklenmeli.

Belgeler geldiğinde dokunulacak dosya sayısı: **iki** (`jev-client.js` ve
`manifest.json` içindeki `optional_host_permissions` daraltması). Arayüz,
sınıflandırıcı arayüzü ve testlerin hiçbiri değişmez — adaptör deseni tam bu
durum için seçildi. Mock da silinmez: CLAUDE.md'ye göre Jev kapalıyken,
hata verdiğinde ya da zaman aşımına uğradığında yedek olarak kalıyor.

Şema dışındaki her şey yazıldı ve test edildi: 1 sn zaman aşımı, HTTP hata türleri, yanıt şekil doğrulaması, Jev'e giden alanların kısıtlanması.

## Açık kararlar

- **Aşama 5 (aciliyet skoru):** 4 Aralık 2026'da kapsam dışı bırakıldı. Açılırsa
  önce kapsamının konuşulması gerekiyor (WhatsApp Web'de aramalar güvenilir
  okunamıyor ve eklenti telefonun Rahatsız Etme modunu aşamaz).
- **Konum ve ödeme eylemleri:** ertelendi, kod yazılmadı.

## 4 Aralık 2026'da kapatılan dört eksik

Dördü de testle kapandı; hiçbiri tarayıcıda yeniden denenmedi (mantık testleri
jsdom ve saf fonksiyon düzeyinde).

**1. Alıntılı yanıtta yanlış metin okunuyordu.** `readMessage` satırdaki ilk
`selectable-text` düğümünü alıyordu; alıntı DOM'da gövdeden önce geldiği için
yeni mesaj yerine alıntılanan eski metin sınıflandırılıyordu. Kusur
`tests/fixtures/incoming-quoted-reply.html` ile birebir üretildi (test ilk
koşuda "Yarın saat 19:00'da…" okudu, oysa gövde "Olur, cumartesi 14:00…").
Düzeltme `selectors.js` içindeki `findOutsideQuote`: metin ve zaman damgası
artık alıntının dışından okunuyor.

**2. `.ics` dosyası standart dışıydı.** RFC 5545 satırların 75 oktette
katlanmasını istiyor; `DESCRIPTION` alanı tek başına bunu aştığı için üretilen
HER dosya kurallara aykırıydı. `foldIcsLine` eklendi. Üç ayrıntı testle
sabitlendi: ölçü karakter değil OKTET (Türkçe harfler 2 bayt), çok baytlı harf
bölünmüyor, devam satırındaki boşluk da 75'e sayılıyor.

**3. Açık tarih biçimleri desteklenmiyordu.** `"5.12'de buluşalım"` → 05:12
okunuyordu. Artık `5 Aralık`, `5 aralik`, `5.12`, `5/12`, `5.12.2026`,
`5.12.26` çözülüyor; geçmiş tarih yılsız yazılmışsa gelecek yıla kayıyor.
`19.00` ve `20.30` saat kalıyor (ay 00/30 yok), `saat 5.12` ve `sabah 8.10`
da saat kalıyor. Takvimde olmayan gün (`31.02`) hiç çözülmüyor — ayrıca o
aralık maskeleniyor, yoksa "02'de" çıplak saat kuralına takılıp 02:00 olurdu.

**4. Saat dilimi sabitti.** `Europe/Istanbul` yazılıydı; yurt dışındaki bir
kullanıcının etkinlikleri saat farkı kadar kayıyordu. Dilim artık
`detectTimeZone()` ile tarayıcıdan okunuyor, sabit yalnızca yedek
(`FALLBACK_TIME_ZONE`): Intl bir şey döndürmezse ya da verilen dilim
tanınmazsa. Üç tasarım kararı:

- **Dilim parametre olarak geçiyor**, modül düzeyinde tutulmuyor. İki nedeni
  var: testler makinenin ayarından bağımsız geçmeli ve `calendar.js` aynı
  dilimi etkinliğe yazabilmeli.
- **Dilim etkinliğin içinde taşınıyor** (`event.timeZone`). Tüm gün
  etkinliğinin GÜNÜ dilime bağlı; linki üretirken dilimi yeniden algılasak
  hapın yazdığı gün ile takvime düşen gün ayrışabilirdi.
- **Geçersiz dilimde çökmüyor, yedeğe düşüyor.** Intl tanımadığı dilim adına
  hata atıyor; hapın hiç çıkmaması yerine bilinen bir dilimle devam etmek
  daha iyi.

`toInstant` da düzeltildi: provizyon ofseti artık sabit `+03:00` değil, o
tarihin kendi ofseti. Sabit kalsaydı uzak dilimlerde (ör. UTC-10) geçici an
başka bir güne düşüp yanlış ofset okunabilirdi.

Eski ad `formatIstanbulDate` → `formatCivilDate(instant, timeZone)`: artık
İstanbul'a özel olmadığı için eski ad yanıltıcı olurdu.

**Makineden bağımsızlık ölçüldü.** `detectTimeZone` geçici olarak
`America/New_York` döndürecek şekilde değiştirilip tüm set koşuldu. Yalnızca
"varsayılan dilim tarayıcıdan mı geliyor" diye soran dört test kırıldı (ki
stub onları yalanladığı için doğru davranış); sabit `+03:00` varsayan
`pipeline.test.js` testi ise bu sayede yakalandı ve duvar saati ölçecek
şekilde yeniden yazıldı.

Aynı iş sınıflandırıcıda da yapıldı, yoksa çözümleyici anlasa bile güven skoru
eşiği geçmez ve hap hiç çıkmazdı: `mock-classifier.js` artık açık tarihleri
ipucu sayıyor. Ay adı sözlüğü `datetime-tr.js`ten import ediliyor (tek kaynak).
**Ay adı yalnızca önünde gün sayısı varsa** tarih sayılıyor; "ocak", "aralık",
"ekim" günlük sözcükler olduğu için aksi halde ön filtre (gizlilik kapısı)
gereksiz genişler ve alakasız mesajlar cihazdan çıkardı.

## Bilinen eksikler

- Grup sohbetlerinde `author` etiketi alıntılı yanıtlarda da çıkıyor; grup
  varsayımını tek başına taşıyamaz (4 Aralık 2026 raporu).
- Açık tarihlerde noktalı çift yoruma açık: `"19.05'te"` 19 Mayıs sanılır.
  Verilen karar, geçerli gün.ay çiftini tarih saymak; "saat" öneki saat
  okumasına döndürüyor. Hap çözümlenen günü yazdığı için kullanıcı yanlışı
  tıklamadan görebiliyor.
- Kozmetik: `"5.12'de"` ifadesinde sınıflandırıcı hem tarih hem saat ipucu
  sayıyor ("12'de" çıplak saat kuralına da takılıyor). Güven skoru şişiyor
  (0.75 yerine 0.95) ama hapın gösterdiği zamanı etkilemiyor: hap
  `resolveDateTime`'dan geliyor, `entities` yalnızca hata ayıklama günlüğüne
  yazılıyor.
- Grup sohbetlerinde yön tespiti gerçek veriyle doğrulanmadı (`author` etiketi orada farklı davranabilir).
- Alıntılı yanıt kusuru **kapatıldı** (bkz. "kapatılan dört eksik" §1), ama
  düzeltme yalnızca fixture üzerinde doğrulandı; gerçek bir alıntılı yanıtta
  denenmedi.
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
npm test          # 387 test, bağımlılık gerektirmeyen node --test
```

Tarayıcıda, eklenti bağlamında (`top` menüsünden eklentiyi seç):

```js
jevTest.status()          // observer bağlı mı, hangi sınıflandırıcı, hangi saat dilimi
jevTest.settings()        // ayar özeti (API anahtarı içermez)
jevTest.dom()             // DOM teşhisi
jevTest.prefilter("...")  // ön filtre geçirir mi
jevTest.event("...")      // çözümlenen tarih/saat
jevTest.url("...")        // takvim linki (sekme açmadan)
jevTest.try("...")        // tüm boru hattı
jevTest.sonlar(5)         // son satırlar hangi kapıda durdu (metin yazmaz)

// jevTest konsolda "is not defined" diyorsa: içerik betiği İZOLE DÜNYADA
// çalışıyor. Konsolun bağlam seçicisini "top"tan uzantının içerik betiği
// bağlamına çevir — ya da kısayolları kullan, onlar bağlamdan bağımsız:
//   Ctrl+Shift+Y = hapı test et
//   Ctrl+Shift+G = DOM teşhis raporunu panoya kopyala
//   Ctrl+Shift+S = son mesajlar hangi kapıda durdu
```

Konsola yazmadan: `Ctrl+Shift+Y` hapı test eder, `Ctrl+Shift+G` teşhis raporunu panoya kopyalar.
