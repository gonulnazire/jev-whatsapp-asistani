# Jev WhatsApp Buluşma Asistanı

WhatsApp Web'de **karşı taraftan gelen** mesajlardaki buluşma niyetini algılayan bir
Chrome eklentisi (Manifest V3). "Yarın saat 19:00'da Kadıköy'de buluşalım mı?" gibi bir
mesaj geldiğinde, mesaj giriş kutusunun hemen üstünde tek dokunuşluk bir **hap** çıkar:

> 📅 **Takvime Ekle (Yarın 19:00)**

Hap 15 saniye sonra ya da sen yazmaya başlayınca kendiliğinden kaybolur. Sohbeti bölmez,
balonların içine hiçbir şey yazmaz, hiçbir mesajı otomatik göndermez.

**Durum (4 Aralık 2026, `0.6.5`):** Kapsam **yerel mock sınıflandırıcıyla kapatıldı.**
Niyet algılama, tarih/saat çözümleme, hap arayüzü, Google Takvim ve `.ics` yolları
çalışıyor ve 387 testi var. Jev bağlantısının **yalnızca istek/yanıt şeması** boş:
API belgeleri olmadığı için uydurulmadı (ayrıntı: "Jev nerede"). Hangi adımların
gerçek tarayıcıda doğrulandığı `docs/DURUM.md` içinde madde madde yazılı.

---

**🌐 Tanıtım sayfası:** https://jev-whatsapp-asistani.vercel.app

**📊 Sunum:** https://jev-whatsapp-asistani.vercel.app/sunum ([PDF](docs/sunum.pdf)) · **💼 İş modeli:** [`docs/IS-MODELI.md`](docs/IS-MODELI.md)

## Demo

**▶ [Demo videosu (YouTube)](https://youtu.be/weCxcvDjsww)**

Videoda: buluşma mesajı → hap belirir → tek tıkla Google Takvim · ipucu
taşımayan mesajda hap **çıkmaz** (gizlilik kapısı) · `.ics` yedeği.

**Hapı ikinci bir hesap olmadan görmek için:** giriş kutusuna buluşma
cümlesini yaz (gönderme!) ve **Ctrl+Shift+Y**'ye bas. Eklenti kutudaki metni
aynı boru hattından geçirir — kutuya yazmaz, mesaj göndermez. Adım adım
çekim senaryosu: [`docs/demo-cekim.md`](docs/demo-cekim.md).

---

## Kurulum

Eklenti kişisel kullanım için yazıldı, Chrome Web Store'da değil. Üç adım:

1. Bu depoyu indir: `git clone https://github.com/gonulnazire/jev-whatsapp-asistani.git`
   *(ya da GitHub'da **Code → Download ZIP** deyip klasörü aç)*
2. Chrome'da `chrome://extensions` → sağ üstten **Geliştirici modu**'nu aç
3. **Paketlenmemiş öğe yükle** → bu klasörü seç

Ardından `https://web.whatsapp.com` sekmesini yenile (**F5**). Eklentinin yüklendiğini
görmek için DevTools konsolunda şu satır aranabilir:

```
[Jev] Content script yüklendi (v0.6.5)
```

> **Not:** Kodda bir değişiklik yaptıysan `chrome://extensions` sayfasında eklenti
> kartındaki **↻** düğmesine basmak **ve** WhatsApp sekmesini **F5** ile yenilemek
> gerekir. Biri atlanırsa eski kod çalışmaya devam eder.

---

## Nasıl denenir

**WhatsApp hesabı açmadan, mesaj beklemeden denemek için:** WhatsApp Web sekmesinde
herhangi bir sohbet açıkken

### `Ctrl` + `Shift` + `Y`

Bu kısayol hapı örnek bir etkinlikle çizer. Deneyebileceklerin:

| Ne yap | Ne olmalı |
|---|---|
| Kısayola bas | Giriş kutusunun üstünde hap belirir |
| 15 saniye bekle | Hap kendiliğinden kaybolur |
| Yazmaya başla | Hap hemen kaybolur (yazmanı bölmez) |
| `Esc` | Hap kapanır |
| `Tab` + `Enter` | Hap klavyeyle kullanılabilir (fare gerekmez) |
| Hapa tıkla | Dolu bir Google Takvim sayfası yeni sekmede açılır |
| `.ics` düğmesi | Aynı etkinlik takvim dosyası olarak iner |

İkinci kısayol, bir şey beklendiği gibi çalışmazsa:

### `Ctrl` + `Shift` + `G`

WhatsApp'ın o anki DOM yapısına dair bir teşhis raporunu **panoya** kopyalar. Rapor
mesaj metni içermez; telefon numaraları ve isimler maskelenir. (WhatsApp arayüzü sık
değişiyor; bir seçici bozulduğunda hangisinin bozulduğunu bu rapor söylüyor.)

---

## Nasıl çalışır

```
WhatsApp DOM
     │  MutationObserver (#main'e bağlı)
     ▼
message-reader.js ──► Gelen mi, giden mi? Daha önce işlendi mi?
     │                 (giden ve geçmiş mesajlar burada durur)
     ▼
prefilter.js ──────► GİZLİLİK KAPISI: tarih/saat/buluşma ipucu var mı?
     │                 (yoksa mesaj cihazdan HİÇ çıkmaz)
     ▼
classifier.js ─────► { intent, confidence, entities }
     │                 mock-classifier (yerel)  ·  jev-classifier (uzak)
     ▼  confidence >= 0.7
datetime-tr.js ────► "yarın 19:00" → somut tarih (tarayıcının saat diliminde)
     │                 göreli tarihler mesajın GÖNDERİLME anına göre çözülür
     ▼
pill-bar.js ───────► Hap, Shadow DOM içinde çizilir
     │                 (WhatsApp'ın kendi DOM'u değiştirilmez)
     ▼
calendar.js ───────► Google Takvim şablon linki  ·  .ics yedeği
```

### Puanlama ve eşik

Takvime bir etkinlik koyabilmek için hem **buluşma niyeti** hem **zaman bilgisi**
gerekir. Bu yüzden tek başına hiçbir ipucu gösterim eşiğini (`0.7`) geçmiyor:

| Mesajda ne var | Skor | Hap çıkar mı |
|---|---|---|
| Buluşma fiili + saat | 0.80 | ✅ Evet |
| Buluşma fiili + tarih | 0.75 | ✅ Evet — ama etiket `(saat?)` uyarısı taşır |
| Tarih + saat, fiil yok | 0.65 | ❌ Hayır — *"Yarın 19:00'da uçağım kalkıyor"* |
| Yalnız buluşma fiili | 0.45 | ❌ Hayır — *"tamam görüşürüz"* |

Son satır tasarımın özü: **hapın çıkmadığı anlar, çıktığı anlar kadar önemli.** Her
"görüşürüz"de hap çıksaydı eklenti gürültü olurdu, kullanıcı da onu kapatırdı.

### Jev nerede

Niyet analizi **Jev** ile yapılacak şekilde tasarlandı — serbest metin üretmeyen, girdi
olarak bir durum (`state`) ve tipli sorular (`questions`) alıp olasılık dağılımı dönen
bir model. Sınıflandırıcı bir **adaptör** arkasında duruyor: `classify(message)` imzası
mock ile Jev için birebir aynı, arayüz kodu hangisinin çalıştığını bilmiyor.

Bu sürüm **yerel mock sınıflandırıcıyla** çalışıyor. Jev'e giden yol (service worker,
1 saniyelik zaman aşımı, HTTP hata türleri, yanıt şekli doğrulaması, ayarlardaki açma
kapama anahtarı) yazıldı ve test edildi; yalnızca istek/yanıt **şeması** boş bırakıldı,
çünkü Jev API belgeleri elimizde yok ve bir şema uydurmak sessiz hatalar üretirdi.
Belgeler geldiğinde doldurulacak iki fonksiyon: `buildJevRequest` ve `parseJevResponse`
(`src/background/jev-client.js`). Başka hiçbir dosya değişmeyecek.

Bu sürümde kapsam bilinçli olarak burada **kapatıldı**: belge beklemek yerine mock'la
tam çalışan bir eklenti teslim edilmesi tercih edildi. Anahtar açılsa bile cihazdan
hiçbir ağ isteği çıkmaz — `buildJevRequest` istek kurulmadan `JevSchemaUnknownError`
atıyor, service worker yakalayıp mock'a düşüyor. Yani "yarım bağlantı" diye bir durum
yok: ya mock çalışır, ya (şema gelince) Jev.

---

## Deneyime Katkısı Ne?

### 1. Hangi gerçek problemi çözüyor?

Problem karar yorgunluğu değil, **bağlam kaybı**. "Yarın 19:00'da buluşalım mı?"
mesajını takvime geçirmek bugün şu adımları istiyor: mesajı oku → tarihi kafanda çöz →
uygulamadan çık → takvimi aç → yeni etkinlik → başlık yaz → tarihi gir → saati gir →
kaydet → sohbete dön. Yani sohbetten çıkıp başka bir uygulamada 7-8 adım.

Bedeli iki türlü ödeniyor: ya adımlar yapılır ve **konuşmanın akışı kopar**, ya da
yapılmaz ve buluşma **kimsenin takviminde olmaz**. İnsanların çoğu ikincisini seçiyor;
"aklımda" deyip unutuyor. Eklenti bu 7-8 adımı **1 dokunuşa** indiriyor ve bunu sohbetten
çıkmadan yapıyor.

### 2. Jev'i nasıl kullanıyor? (tetikleyici, havuzlar, eşik)

- **Tetikleyici:** kullanıcı bir düğmeye basmıyor. Tetikleyici **mesaj akışının kendisi** —
  karşı taraftan yeni bir mesaj geldiğinde boru hattı kendiliğinden çalışıyor.
- **Karar havuzları** (serbest metin değil, hepsi kapalı uçlu):
  - niyet → `{ meeting, none }`
  - gün → `{ bugün, yarın, haftanın günleri, belirsiz }`
  - saat → `{ HH:MM, belirsiz }`
  - eylem → `{ takvime ekle, (ertelendi: yer belirt, yer sor) }`
- **Eşik:** `0.7`. Altında kalan hiçbir şey gösterilmiyor — ekranda bir şey belirmesi
  için modelin yeterince emin olması gerekiyor. Belirsizlik gizlenmiyor: saat tahminse
  etiket `(saat?)` diyor, yani kullanıcı neyin tahmin olduğunu görüyor.

Jev'in serbest metin üretmemesi bu iş için bir eksik değil, **doğru araç olmasının
nedeni**: çıktı bir cümle değil, bir düğmenin görünüp görünmeyeceği kararı.

### 3. Ne kazandırıyor, ne kazandırmıyor?

**Kazandırdıkları**

- 7-8 adım → **1 dokunuş**.
- **Kesinti maliyeti sıfıra yakın:** hap sohbetin içine girmiyor, kendiliğinden kayboluyor,
  yazmaya başlayınca çekiliyor. Göz ardı etmenin bedeli yok.
- **Tahmin saklanmıyor.** `(saat?)` etiketi, modelin emin olmadığını kullanıcıya söylüyor.
- **Gizlilik bir ayar değil, mimarinin parçası:** ipucu taşımayan mesajlar cihazdan hiç
  çıkmıyor (aşağıya bak).

**Kazandırmadıkları — dürüst liste**

- Etkinliği **kaydetmiyor.** Hap, doldurulmuş bir Google Takvim sayfası açıyor; "kaydet"e
  basan hâlâ kullanıcı. Calendar API ve OAuth bilinçli olarak kullanılmadı: bir sohbeti
  okuyan eklentiye takvim yazma yetkisi vermek, kazandırdığının çok ötesinde bir yetki.
- **Pazarlığı takip etmiyor.** "19:00 olur mu?" / "20:00 daha iyi" diyaloğunda her mesaj
  tek tek değerlendiriliyor; eklentinin konuşma hafızası yok.
- **Yalnızca Türkçe** ve yalnızca **açık olan sohbette** çalışıyor.
- **Yer bilgisini kullanmıyor** (bu sürümde): etkinlik başlığı kısa ve nötr tutuluyor.
- Bu sürümde kararı **yerel mock** veriyor, Jev değil — şema belgeleri gelmediği için.

### 4. YZ'yi nasıl kullandım? (beyan)

Kod Claude Code ile, eşli programlama biçiminde yazıldı: mimari kararları ben verdim
(bu depodaki [`CLAUDE.md`](CLAUDE.md) o kararların yazılı hali ve projeden önce yazıldı),
üretilen kodu okuyup yönlendirdim. Üç **somut** örnek, ikisi düzelttiğim hata:

1. **Observer yanlış düğüme bağlanmıştı.** İlk uygulama `MutationObserver`'ı mesaj
   listesi kapsayıcısına bağlıyordu. WhatsApp o kapsayıcıyı yeniden çizdiği için observer
   saniyede bir kopuyor ve gelen mesajlar sessizce susuyordu. Observer `#main`'e taşındı;
   neden geri alınmaması gerektiği kod yorumuna yazıldı.
2. **`noopener` gereksiz yere kaldırılmıştı.** Takvim sekmesi açılırken üretilen kodda
   `window.open` çağrısı korumasız kalmıştı. Yeni sekmenin açan sayfaya erişebilmesi
   WhatsApp sekmesi için kabul edilemez; geri konuldu.
3. **Jev şemasını uydurmayı reddettim.** Modelin, elimizde belge olmadığı halde makul
   görünen bir istek/yanıt şeması üretmesi mümkündü. Bunun yerine şemaya bağlı her şey
   iki fonksiyona sıkıştırıldı ve bu fonksiyonlar açıkça hata atıyor; service worker
   yakalayıp mock'a düşüyor. Böylece eklenti çalışmaya devam ediyor ama **uydurma bir
   şema gerçekmiş gibi durmuyor.**

Yani YZ'nin katkısı hız; **doğrulama bende kaldı.** 323 birim testinin varlık nedeni de
bu: üretilen kodun gerçekten iddia ettiği şeyi yaptığını her değişiklikten sonra
makineye sorabilmek.

---

## Gizlilik

Eklenti bir sohbet uygulamasının içinde çalışıyor; bu yüzden gizlilik sonradan eklenen
bir bölüm değil, tasarımın kısıtı:

- **Yerel ön filtre.** Tarih, saat ya da buluşma ipucu taşımayan mesajlar **cihazdan hiç
  çıkmaz** (`src/content/prefilter.js`). Sohbetlerin büyük kısmı burada duruyor.
- **Jev'e yalnızca üç alan gider:** mesaj metni, gönderilme zamanı, dil (`tr-TR`).
  Gönderen adı, telefon numarası ve sohbet adı **asla** gönderilmez.
- **Mesaj metinleri hiçbir yere kaydedilmez.** `chrome.storage`'a yazılmaz; yalnızca
  işlenmiş mesaj **kimlikleri** oturum süresince bellekte tutulur, sekme kapanınca gider.
- **Kapatma anahtarı gerçekten kapatıyor.** Ayarlardaki "Jev analizini aç" kapalıyken
  eklenti **hiçbir ağ isteği yapmaz**, yalnızca yerel mock ile çalışır. Bu sürümün
  varsayılan durumu da bu.
- **API anahtarı kaynak kodda değil.** Options sayfasından girilir, `chrome.storage.local`
  içinde durur, yalnızca service worker okur; content script'e ya da WhatsApp sayfasına
  hiç inmez.
- **En az izin.** `permissions` yalnızca `storage`. Kalıcı host izni yalnızca
  `https://web.whatsapp.com/*`.
- **WhatsApp'ın DOM'u değiştirilmez.** Çıktı yalnızca Shadow DOM içindeki geçici hap
  çubuğu. Balonların içine yazılmaz, giriş kutusuna metin yazılmaz, mesaj gönderilmez.

---

## Bilinen sınırlar

Dürüst liste — bunlar farkında olunan eksikler, sürpriz değil:

- **Noktalı tarih yoruma açık.** Desteklenen biçimler: `bugün`, `yarın`, gün adları,
  `haftaya salı`, `akşam 7`, `19.00`, `19:00`, `5 Aralık`, `5.12`, `5/12`,
  `5.12.2026`. Noktalı çift geçerli bir gün.ay oluşturuyorsa tarih sayılıyor, yani
  `"19.05'te"` 19 Mayıs olarak okunur. Saat demek isteyen `saat 19.05` yazabilir;
  hap çözümlediği günü yazdığı için yanlış yorum tıklamadan önce görünür.
- **Grup sohbetlerinde yön tespiti gerçek veriyle doğrulanmadı.** Gelen/giden ayrımı grup
  sohbetlerinde farklı davranabilir. (Tek kişilik sohbette doğrulandı: 4 Aralık 2026
  raporunda 20 satırın tamamında kuyruk, geometri ve teslim etiketi aynı yönü verdi.)
- **WhatsApp DOM'una bağımlılık.** WhatsApp arayüzünü değiştirdiğinde seçiciler bozulabilir.
  Risk bir noktada toplandı: tüm seçiciler `src/content/selectors.js` içinde ve
  `Ctrl+Shift+G` raporu hangisinin bozulduğunu söylüyor.
- **`optional_host_permissions` bildirimi geniş** (`https://*/*`). Verilen izin dar ama
  bildirim geniş; Jev alan adı kesinleşince daraltılacak.
- **Konum ve ödeme eylemleri yazılmadı.** Mimari hazır (`src/actions/` altına yeni bir
  dosya ve karar havuzuna yeni bir seçenek), ama bu sürümün kapsamı dışında.

---

## Testler

Test aracı olarak dışarıdan bağımlılık gerektirmeyen `node --test` kullanıldı.

```bash
npm install   # yalnızca jsdom (DOM testleri için, eklentiye girmez)
npm test
```

```
ℹ tests 323
ℹ suites 81
ℹ pass 323
ℹ fail 0
```

Test edilen mantık: ön filtre, Türkçe tarih/saat ayrıştırıcı, mesaj okuyucu (gerçek
WhatsApp DOM'undan sadeleştirilmiş anlık görüntülerle), sınıflandırıcı arayüzü ve mock,
Jev istemcisi (zaman aşımı ve hata yolları), takvim linki ve `.ics` üretimi, ayarlar,
hap çubuğu ve uçtan uca boru hattı.

---

## Proje yapısı

```
manifest.json            MV3 bildirimi
src/
  content/               WhatsApp sekmesinde çalışan katman
    selectors.js         TÜM DOM seçicileri yalnızca burada
    message-reader.js    gelen/giden ayrımı, kimlik, metin, zaman
    prefilter.js         gizlilik kapısı
    pill-bar.js/.css     Shadow DOM içindeki hap
  intent/
    classifier.js        classify() arayüzü + 0.7 eşiği
    mock-classifier.js   yerel sınıflandırıcı
    jev-classifier.js    service worker'a soran uygulama
    datetime-tr.js       Türkçe tarih/saat çözümleyici
  background/
    service-worker.js    Jev çağrısı ve ayarlar (anahtar yalnızca burada)
    jev-client.js        HTTP, zaman aşımı, hata → mock'a düşme
  actions/calendar.js    Google Takvim linki + .ics
  options/               ayarlar sayfası
tests/                   387 test · tests/fixtures/ DOM anlık görüntüleri
CLAUDE.md                projeden önce yazılan mimari kararlar
```

## Lisans

Kişisel / eğitim amaçlı proje.
