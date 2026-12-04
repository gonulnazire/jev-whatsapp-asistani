# CLAUDE.md: Jev WhatsApp Eklentisi

Bu dosya, bu depoda çalışan Claude Code için proje talimatıdır. Projenin kök klasörüne `CLAUDE.md` adıyla koy.

## Ben kimim, ne bekliyorum

- Yazılım mühendisliği öğrencisiyim; bu proje hem kişisel kullanımım için hem de bir ders projesi.
- Benimle **Türkçe** konuş. Her adımda yalnızca ne yaptığını değil, **neden öyle yaptığını** da açıkla. Mimariyi öğrenmek istiyorum.
- Önce tasarım, sonra kod. Bir aşamaya başlamadan önce o aşamada hangi dosyalara dokunacağını ve nedenini kısaca anlat.
- Belirsiz bir şey olduğunda varsayım yapmadan önce kısaca sor. Küçük, geri alınabilir kararlarda ise varsayımını açıkça yazarak ilerle.
- Her aşamanın sonunda o aşamanın risklerini belirt: WhatsApp DOM değişiklikleri, gizlilik, WhatsApp kullanım şartları.

## Proje özeti

WhatsApp Web'de karşı taraftan gelen mesajlarda **buluşma niyetini** algılayan bir Chrome eklentisi (Manifest V3). Örnek mesaj: "Yarın saat 19:00'da Kadıköy'de buluşalım mı?". Eklenti bu niyeti fark edince mesaj giriş kutusunun hemen üstünde tek dokunuşluk bir **hap (pill)** gösterir: "Takvime Ekle (Yarın 19:00)". Hap birkaç saniye sonra kendiliğinden kaybolur ve sohbeti bölmez.

Niyet analizi **Jev** ile yapılır. Jev, TypeSafe AI'ın geliştirdiği, serbest metin üretmeyen bir yapay zekâ modelidir. Girdi olarak bir durum (`state`) ve önceden tanımlanmış tipli sorular (`questions`) alır. Çıktı olarak olasılık dağılımları, puanlar ya da seçeneklerden birini döndürür. Yanıt süresi 70–500 ms'dir ve uzak bir API olarak çalışır.

## Verilmiş kararlar (değiştirmeden önce bana sor)

- **Dağıtım:** Eklenti yalnızca kişisel kullanım için. Chrome Web Store'a yüklenmeyecek; "Geliştirici modu → Paketlenmemiş öğe yükle" ile kurulacak.
- **MVP kapsamı:** Yalnızca takvim / buluşma niyeti. Konum ve ödeme eylemleri **sonraya ertelendi**, şimdilik bunlar için kod yazma.
- **Takvim:** Varsayılan yol Google Takvim şablon linki (`https://calendar.google.com/calendar/render?action=TEMPLATE&text=...&dates=...&details=...&location=...`). Yedek olarak `.ics` indirme seçeneği olacak. Calendar API ve OAuth kullanılmayacak.
- **Dil:** Arayüz metinleri ve kod yorumları Türkçe, değişken ve fonksiyon adları İngilizce.
- **Teknoloji:** Saf JavaScript ve ES modülleri. Paketleyici (bundler) ve TypeScript yok. İhtiyaç doğarsa önce bana sor.

## Değişmez tasarım kuralları

1. **Sohbet balonlarının içine asla bir şey yazma** ve WhatsApp'ın kendi DOM düğümlerini değiştirme. Eklentinin çıktısı yalnızca giriş kutusunun üstündeki geçici hap çubuğunda görünür.
2. **Hiçbir mesajı otomatik gönderme** ve giriş kutusuna otomatik metin yazma.
3. **İzinler en az düzeyde olacak.** `host_permissions` yalnızca `https://web.whatsapp.com/*` ve Jev API alan adını içerir. `permissions` yalnızca gerçekten gerekenleri içerir; başlangıçta bu sadece `storage`. Yeni bir izin eklemeden önce gerekçesini açıkla.
4. **Gizlilik:**
   - Jev'e gitmeden önce mesaj **yerel bir ön filtreden** geçer. Tarih, saat ya da buluşma ipucu taşımayan mesajlar cihazdan hiç çıkmaz.
   - Jev'e yalnızca mesaj metni, gönderilme zamanı ve dil gönderilir. Gönderen adı, telefon numarası ve sohbet adı **asla gönderilmez**.
   - Mesaj metinleri `chrome.storage`'a kalıcı olarak yazılmaz. Yalnızca işlenmiş mesaj kimlikleri, oturum süresince bellekte tutulur.
   - Ayarlarda bir "Jev analizini aç" anahtarı bulunur. Bu anahtar kapalıyken eklenti hiçbir ağ isteği yapmaz ve yalnızca yerel mock sınıflandırıcıyla çalışır.
5. **API anahtarı kaynak koda asla yazılmaz.** Anahtar options sayfasından girilir ve `chrome.storage.local` içinde saklanır. Yalnızca service worker okur; content script'e ya da WhatsApp sayfasına hiç inmez.
6. **Tüm WhatsApp DOM seçicileri `src/content/selectors.js` dosyasında toplanır.** Başka hiçbir dosyada seçici metni olmaz. Mümkün olduğunca `data-*`, `role` ve `aria-*` özniteliklerini kullan; rastgele üretilmiş sınıf adlarından kaçın.

## Mimari

| Katman | Nerede çalışır | Sorumluluğu |
|---|---|---|
| Content script | web.whatsapp.com sekmesi | DOM'u izlemek, yeni gelen mesajı okumak, yerel ön filtreyi çalıştırmak, hap çubuğunu çizmek |
| Sınıflandırıcı arayüzü | Ortak modül | `classify(message)` → `{ intent, confidence, entities }`. Arkasında önce mock, sonra Jev çalışır (adaptör deseni) |
| Service worker | Tarayıcının arka planı | Jev API çağrısı (CORS ve anahtar güvenliği nedeniyle yalnızca burada), ayarlar |
| Options sayfası | Eklenti arayüzü | Jev anahtarı, "Jev analizini aç" anahtarı, eklentiyi açma/kapama |

### Veri akışı

1. `MutationObserver` yalnızca sohbet paneline bağlanır, tüm `document`'a değil. Sohbet değiştiğinde panel yeniden oluştuğu için observer yeniden bağlanır.
2. `message-reader.js` yeni düğümün **gelen** bir mesaj olup olmadığına bakar, ardından metni ve gönderilme zamanını okur. Daha önce işlenen kimlikler bir `Set`'te tutulur. Sayfa ilk yüklendiğinde geçmiş mesajlar sınıflandırılmaz, yalnızca canlı gelenler sınıflandırılır.
3. `prefilter.js` yerelde çalışır: ipucu yoksa işlem burada biter.
4. Mesaj `chrome.runtime.sendMessage` ile service worker'a iletilir. Service worker Jev'i çağırır; Jev ayarlardan kapalıysa ya da hata verirse mock kullanılır.
5. Güven skoru 0.7'nin altındaysa hiçbir şey gösterilmez.
6. `datetime-tr.js` "yarın 19:00" gibi ifadeleri somut bir tarihe çevirir. Göreli tarihler okunma zamanına göre değil, mesajın **gönderilme zamanına** göre çözülür. Saat dilimi **tarayıcıdan** okunur (4 Aralık 2026'da değiştirildi; önceki karar sabit `Europe/Istanbul`du ve yurt dışında etkinlikleri kaydırıyordu). `Europe/Istanbul` yalnızca Intl bir dilim vermezse ya da verilen dilim tanınmazsa yedek olarak kullanılır.
7. `pill-bar.js` hapı **Shadow DOM** içinde, giriş kutusunun üstüne çizer. WhatsApp yeniden render edip hapın kapsayıcısını silerse kapsayıcı yeniden eklenir.
8. Hapa tıklanınca `calendar.js` doldurulmuş Google Takvim sayfasını yeni sekmede açar. Etkinlik başlığı, mesajın tamamı yerine kısa ve nötr bir metindir (ör. "Buluşma: Kadıköy").

### Klasör yapısı

```
jev-whatsapp/
  CLAUDE.md
  manifest.json
  src/
    background/
      service-worker.js
      jev-client.js       (Jev çağrısı, 1 sn zaman aşımı, hata → mock'a düşme)
    content/
      index.js
      selectors.js
      message-reader.js
      prefilter.js
      pill-bar.js
      pill-bar.css
    intent/
      classifier.js       (ortak arayüz)
      mock-classifier.js
      jev-classifier.js   (service worker'a soran uygulama)
      datetime-tr.js
    actions/
      calendar.js
    options/
      options.html
      options.js
  tests/
    fixtures/             (sadeleştirilmiş WhatsApp DOM anlık görüntüleri)
  .gitignore
```

## Aşamalar

Sırayla ilerle. Bir aşama bitmeden diğerine geçme. Her aşamanın sonunda bana nasıl elle deneyeceğimi adım adım anlat.

### Aşama 0: İskelet
- `manifest.json` (MV3), boş bir service worker ve yüklendiğini konsola yazan bir content script.
- **Bitti sayılır:** Eklenti paketlenmemiş olarak kuruluyor ve WhatsApp Web konsolunda content script'in logu görünüyor.

### Aşama 1: Mock sınıflandırıcı + hap arayüzü
- `classify()` arayüzü ve anahtar kelimelere bakan mock (yarın, bugün, saat, buluşalım, görüşelim, haftaya, gün adları, `HH:MM` biçimi).
- Shadow DOM içinde hap çubuğu: 15 saniye sonra ya da kullanıcı yazmaya başlayınca kaybolur, ESC ile kapanır, Tab ve Enter ile kullanılabilir.
- Arayüzü observer'dan bağımsız denemek için geçici bir test tetikleyicisi eklenebilir.
- **Bitti sayılır:** Test tetikleyicisiyle hap doğru yerde görünüyor ve kayboluyor.

### Aşama 2: MutationObserver ile mesaj yakalama
- Gelen ve giden mesajları ayırma, tekrar işlemeyi önleme, sohbet değişince observer'ı yeniden bağlama.
- `tests/fixtures` altındaki DOM anlık görüntüleriyle `message-reader` için testler yaz.
- **Bitti sayılır:** Başka bir hesaptan gelen buluşma mesajı mock ile hapı tetikliyor; kendi gönderdiğim mesajlar ve eski mesajlar tetiklemiyor.

### Aşama 3: "Takvime Ekle" eylemi
- `datetime-tr.js`: yarın, bugün, gün adları, "haftaya salı", "akşam 7", "19.00" ve "19:00" biçimlerini anlar. Her biri için birim testi yaz.
- Belirsiz ifadelerde (ör. sabah mı akşam mı belli olmayan "7'de") hap "Takvime Ekle (saat?)" gibi bir uyarı gösterir.
- Google Takvim linki ve `.ics` yedeği.
- **Bitti sayılır:** Hapa tıklayınca doğru tarih ve saatle doldurulmuş bir Google Takvim sayfası açılıyor.

### Aşama 4: Gerçek Jev bağlantısı
- **Başlamadan önce benden Jev API belgelerini iste:** uç nokta adresi, kimlik doğrulama yöntemi, `state`/`questions` şeması ve kota. Bu bilgileri uydurma.
- Örnek soru tasarımı (gerçek şemaya göre uyarlanacak): `state = { text, sent_at, locale: "tr-TR" }`. Sorular: `intent` için seçenekler `meeting | none`; `has_specific_time` için evet/hayır.
- `jev-classifier.js`, mock ile aynı arayüzü uygular; arayüz kodunda hiçbir şey değişmemeli.
- Options sayfasında anahtar girişi ve "Jev analizini aç" anahtarı.
- **Bitti sayılır:** Anahtar açıkken Jev cevabı kullanılıyor; kapalıyken ya da hata durumunda ağ isteği yapılmadan mock'a düşülüyor.

### Aşama 5: Aciliyet skoru (sonra, önce bana sor)
- Bu özellik henüz netleşmedi. Bu aşamaya geçmeden önce benimle kapsamını konuş. Not: WhatsApp Web'de aramalar güvenilir şekilde okunamıyor ve bir eklenti telefonun Rahatsız Etme modunu aşamaz.

### Ertelenenler
- Konum ve ödeme eylemleri. Mimari bunlara hazır (`actions/` altına yeni bir dosya ve Jev sorusuna yeni bir seçenek), ama ben istemeden bunlar için kod yazma.

## Çalışma kuralları

- Küçük ve anlamlı commit'ler at; commit mesajları Türkçe olabilir.
- Bir dosyayı yazdıktan sonra kısaca ne işe yaradığını açıkla.
- Test edilebilen her mantık (ön filtre, tarih ayrıştırıcı, mesaj okuyucu) için birim testi yaz. Test aracı olarak bağımlılık gerektirmeyen bir yol tercih et (ör. `node --test`).
- WhatsApp DOM'u değişip bir seçici bozulursa yalnızca `selectors.js` dosyasını düzelt; düzeltmeden önce bana yeni DOM yapısını göster.

## Hâlâ açık sorular (varsayımlarla)

1. Jev API'sine erişim ve belgeler: Henüz yok varsayılıyor; Aşama 1–3 mock ile ilerliyor.
2. Grup sohbetleri: Dahil; yalnızca açık olan sohbetteki yeni gelen mesajlar işleniyor.
3. Mesaj dili: Yalnızca Türkçe.
4. Hap süresi: 15 saniye ya da kullanıcı yazmaya başlayınca kaybolur.
5. GitHub deposu: Açılırsa kod oraya taşınır; `.gitignore` buna hazır olmalı.
