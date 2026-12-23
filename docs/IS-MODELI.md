# İş modeli: Jev Randevu Asistanı

> Experience dersi için hazırlanan ticari model. Sunum: [`web/sunum.html`](../web/sunum.html)
> (Vercel'de `/sunum`). Bu belgedeki fiyatlar **henüz belirlenmedi**; nasıl belirleneceği
> "Fiyat" bölümünde yazılı. Uydurma rakam kullanılmadı.

## Değer önerisi (tek cümle)

WhatsApp'tan randevu alan küçük işletmeler için, gelen randevu mesajını sohbetten çıkmadan
ve mesajı hiçbir yere göndermeden tek dokunuşla takvime ekleyen Chrome eklentisi.

## Sorun

Kuaförler, klinikler, diyetisyenler ve özel ders verenler gibi küçük işletmeler
randevularının büyük kısmını WhatsApp'tan alıyor. Gelen "Yarın 17:30'a yer var mı?"
mesajını takvime geçirmek bugün 7-8 adım istiyor: mesajı oku, tarihi kafanda çöz,
takvimi aç, yeni etkinlik, başlık, tarih, saat, kaydet, sohbete dön.

Yoğun bir günde bu adımlar ya konuşmayı yavaşlatıyor ya da hiç yapılmıyor. Yapılmayan her
kayıt, unutulan ya da çakışan bir randevu, yani doğrudan kayıp gelir demek.

## Çözüm

Eklenti WhatsApp Web'de karşı taraftan gelen mesajdaki tarih, saat ve buluşma niyetini
yakalar. Giriş kutusunun hemen üstünde tek dokunuşluk bir hap gösterir:
**"Takvime Ekle (Yarın 17:30)"**. Hapa dokununca tarih ve saat dolu bir takvim sayfası açılır.
Hap 15 saniye sonra ya da kullanıcı yazmaya başlayınca kaybolur; sohbeti bölmez.

Bugün çalışan sürüm (0.6.5): Türkçe tarih/saat çözümleme, hap, Google Takvim linki,
`.ics` dosyası, 387 test. Ayrıntı: [`README.md`](../README.md).

## Hedef müşteri

**Birincil: randevuyla çalışan küçük işletmeler.**

| Segment | Neden uygun |
|---|---|
| Kuaför ve güzellik salonları | Günde çok sayıda kısa randevu, çoğu WhatsApp'tan |
| Diş ve sağlık klinikleri, diyetisyenler | Randevu kaçırmanın maliyeti yüksek; gizlilik hassas |
| Veterinerler, oto servisler | Saat bazlı iş planı, telefon yerine yazışma |
| Özel ders verenler, eğitmenler | Tek kişi hem işi yapıyor hem randevuyu yönetiyor |

Ortak özellikleri: resepsiyonda ya da masada bilgisayar açık, WhatsApp Web zaten kullanılıyor,
randevu doğrudan gelir demek.

**İkincil (kullanıcı kazanma kanalı): bireysel kullanıcılar.** Ücretsiz sürümü kullanır,
ürünü tanıtır, işletmelere yayılmayı kolaylaştırır.

## Kim öder, neden öder

Parayı **işletme** öder. Birey için kaçan bir buluşma küçük bir aksilik; işletme için
kaçan bir randevu doğrudan para kaybı. Ödeme isteği bu yüzden işletmede çok daha yüksek.

## Gelir modeli: freemium + işletme aboneliği

| Paket | Kimin için | İçerik |
|---|---|---|
| Ücretsiz | Bireyler | Takvime Ekle hapı, Google Takvim ve `.ics` (bugünkü sürüm) |
| Esnaf (aylık abonelik) | Tek şubeli işletme | Randevu çakışma uyarısı, hizmet türünü başlığa yazma (kesim, muayene...), işletmeye özel takvim, varsayılan randevu süresi |
| Çok şubeli / ekip (aylık, kullanıcı başına) | Birden çok çalışanı olan işletme | Çalışan bazlı takvimler, ortak randevu görünümü |

## Fiyat

Fiyat henüz belirlenmedi. Belirleme yöntemi:

1. Her segmentten en az bir işletmeyle (toplam 5 işletme) kısa görüşme.
2. Sorular: Ayda kaç randevu WhatsApp'tan geliyor? Ayda kaç randevu unutuluyor ya da çakışıyor?
   Bir randevunun ortalama değeri ne? Bu sorunu çözen bir araca ayda ne öderdiniz?
3. İlke: aylık ücret, **ayda kaçan tek bir randevunun bedelinden düşük** olmalı. Böylece
   eklenti ilk ay kendini öder.

## Maliyetler

- Çözümleme cihazda çalıştığı için mesaj başına sunucu maliyeti yok.
- Tanıtım sayfası statik (Vercel).
- Jev bağlandığında: çağrı başına model maliyeti (Jev kotası ve fiyatı henüz bilinmiyor).
  Yerel ön filtre sayesinde yalnızca tarih/saat ipucu taşıyan mesajlar Jev'e gider, maliyet
  bu oranda düşer.
- Ticari sürüm için: Chrome Web Store geliştirici kaydı, gizlilik politikası, destek zamanı.

## Rakipler ve riskler

| Risk | Cevap |
|---|---|
| Meta, WhatsApp Business'a benzer bir özellik ekleyebilir | Fark: Türkçe günlük dile özel çözümleme ("gidiyo muyuz", "akşam 7", "haftaya salı") ve mesajın cihazdan çıkmaması. Hızlı ve niş kalmak |
| WhatsApp Web arayüzü değişir, eklenti bozulur | Tüm seçiciler tek dosyada (`selectors.js`); `Ctrl+Shift+G` teşhis raporu hangisinin bozulduğunu söylüyor |
| Bazı işletmeler WhatsApp'ı yalnızca telefonda kullanıyor | Hedef: resepsiyonda bilgisayar olan işletmeler. Telefon sürümü sonraki aşama |
| Randevu yazılımları (online randevu sistemleri) | Onlar müşteriyi kendi sistemine çekmeye çalışıyor; bu eklenti müşterinin zaten yazdığı yerde çalışıyor |
| WhatsApp kullanım şartları ve Web Store politikaları | Eklenti mesaj göndermiyor, WhatsApp'ın DOM'unu değiştirmiyor, yalnızca okuyup öneri gösteriyor; ticari sürümden önce şartlar yeniden incelenecek |

## Neden reklam ya da veri satışı değil

Ürünün en güçlü yanı "mesajını okumayan, saklamayan asistan" olması. Reklam ya da veri
satışı bu güveni bir anda çürütür. Bu yüzden gelir yalnızca abonelikten gelir.

## Yol haritası

1. 5 işletmeyle görüşme: sorunun ve ödeme isteğinin doğrulanması, fiyatın belirlenmesi.
2. Etiketli Türkçe mesaj setiyle isabet ölçümü (precision / recall).
3. Esnaf paketi özellikleri: çakışma uyarısı, hizmet türü, varsayılan süre.
4. Jev bağlantısı (API belgeleri gelince; `jev-client.js` içindeki iki fonksiyon).
5. Gizlilik politikası, Chrome Web Store yayını, ilk ücretli işletmeler.
