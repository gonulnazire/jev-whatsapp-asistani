# Demo çekim senaryosu

> Amaç: eklentinin değerini **ikinci bir hesap olmadan** göstermek.
> Toplam süre: 2–3 dakika. Her adımın yanında ne söyleyeceğin yazılı.

## Çekimden önce (kamera kapalıyken)

1. `chrome://extensions` → Jev kartında **↻** (yenile).
2. WhatsApp Web sekmesinde **F5**.
3. Konsolu aç (F12) → seviye filtresini **"All levels"** yap.
4. Konsolda şu satırı doğrula: `[Jev] Content script yüklendi (v0.6.5)`.
   **Sürüm tutmuyorsa kod eskidir, 1. adıma dön.** (Bu tuzağa iki kez düşüldü.)
   Eski sekmede `[Jev] Uzantı yeniden yüklendi; … sayfayı yenile (F5)`
   uyarısı görürsen normaldir: ↻'den sonra F5 yapılmamış demektir.
5. Kendi kendine bir sohbet aç (herhangi biri olur; mesaj GÖNDERMEYECEĞİZ).
6. Konsolu yarım ekran bırak: hem WhatsApp hem günlükler görünsün.

## Çekim

### 1) Sorun (15 sn)
Sohbeti göster. *"Buluşma mesajları gelip gidiyor, tarih ve saat mesajın
içinde kalıyor; takvime geçmek için kopyala-yapıştır gerekiyor."*

### 2) Hapın çıkışı (30 sn)
Giriş kutusuna **yaz ama GÖNDERME**:

```
Yarın 17.30 da balık yemeye gidiyo muyuz?
```

**Ctrl+Shift+Y**'ye bas. Giriş kutusunun hemen üstünde hap belirir:
**"Takvime Ekle (Yarın 17:30)"**.

*"Eklenti mesajı yerelde çözümledi: yarın, 17:30. Kısayol demo için —
gerçek kullanımda bunu gelen mesaj kendisi tetikliyor."*

> Dürüst ol: kısayolun demo amaçlı olduğunu söyle. Gelen mesaj yolu da
> çalışıyor (konsolda "Giden mesaj atlandı", "Eski mesaj atlandı",
> "Ön filtre geçti" satırlarıyla kanıtlı) ama canlı mesaj için ikinci bir
> hesap gerekiyor.

### 3) Gizlilik kapısı (30 sn) — projenin en güçlü iddiası
Kutuyu temizle, bu sefer şunu yaz: `Tamam, görüşürüz canım` → **Ctrl+Shift+Y**.

Hap çıkmaz. Konsolda: `[Jev] Ön filtre durdurdu; mesaj cihazdan çıkmadı.`

*"Tarih, saat ya da buluşma ipucu taşımayan mesaj cihazdan hiç çıkmıyor.
Bu bir ayar değil, kodun ilk adımı."*

Sonra: `17:30 da balıkk` → hap yine çıkmaz, konsol:
`Hap gösterilmedi. intent=none confidence=0.35 (eşik 0.7)`.

*"Eşiğin altında hiçbir şey göstermiyoruz: yanlış hap, hiç hap olmamasından
daha kötü."*

### 4) Takvime ekleme (30 sn)
2. adımdaki cümleyi tekrar yaz → **Ctrl+Shift+Y** → hapa tıkla.
Google Takvim sekmesi başlık, tarih ve saat dolu açılır.

*"Tek dokunuş. Mesaj hiçbir yere gönderilmedi; link tarayıcıda üretildi."*

### 5) `.ics` (20 sn, isteğe bağlı)
Hapı tekrar çıkar → **`.ics`** düğmesine bas → inen dosyayı takvim
uygulamasında aç. *"Takvim uygulaması Google olmayanlar için RFC 5545
uyumlu dosya."*

### 6) Kapanış (20 sn)
Konsolda **Ctrl+Shift+S**: son mesajların hangi kapıda durduğu tablosu çıkar
(yön, yaş, filtre, puan). *"Teşhis araçları da içinde; mesaj metni
yazılmıyor, yalnızca uzunluğu ve kararı."*

Ayarlar sayfasını göster (eklenti kartı → Ayrıntılar → Uzantı seçenekleri):
*"API anahtarı yalnızca burada tutuluyor; içerik betiğine hiç geçmiyor."*

## Söyleme / gösterme

- **Mesaj gönderme.** Eklenti hiçbir mesajı göndermiyor; kutuya yazdığın
  cümleyi göndermen gerekmiyor ve göndermemelisin.
- Gerçek bir kişinin adını/numarasını ekranda bırakma (sohbet listesini
  kapatabilir ya da bulanıklaştırabilirsin).
- Jev bağlantısı kapalı; "yapay zekâ servisine bağlanıyor" deme. Şu an
  sınıflandırma **yerel mock** ile yapılıyor.
