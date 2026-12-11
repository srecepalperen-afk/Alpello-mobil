# ALPELLO Mobil — v0.2

iPhone'da Safari'den açılıp ana ekrana uygulama olarak eklenen fiş tarama, arşiv ve muhasebe hazırlığı uygulaması (PWA).
Sunucu, ücretli API veya hesap gerektirmez. Fişler, fotoğraflar ve OCR tamamen telefonda kalır.

## Yayınlama (GitHub Pages) — 404 hatasının çözümü

Depoda `index.html` ana dizinde ve `.nojekyll` mevcut; 404'ün nedeni Pages'in **açılmamış** olmasıdır (depoda hiç "Deployments" kaydı yok).

1. Depo → **Settings → Pages**
2. **Build and deployment → Source: Deploy from a branch**
3. **Branch: `main`**, klasör **`/ (root)`** → **Save**
4. **Actions** sekmesinde "pages build and deployment" işi yeşil olana kadar bekleyin (1–5 dk).
5. Pages ekranında görünen adresi açın: `https://srecepalperen-afk.github.io/Alpello-mobil/`

> Pages yalnızca seçilen daldan yayın yapar. Bu sürüm bir geliştirme dalındaysa, önce `main` dalına birleştirin.

## iPhone'a kurulum

1. Adresi **Safari**'de açın → **Paylaş** → **Ana Ekrana Ekle**.
2. Ana ekrandaki **ALPELLO** simgesinden açın. (Ana ekrana eklenmiş uygulamaların verisi Safari tarafından silinmez; eklenmemiş sitelerin verisi bir süre kullanılmazsa silinebilir.)
3. **Mükellef** ekleyin, ardından **Ayarlar → Güvenlik → Şifrelemeyi aç** ile verileri şifreleyin.

## Özellikler

| Alan | v0.2 |
|---|---|
| Fiş alma | Kamera (arka kamera), galeriden **toplu seçim**. Fotoğraflar seçilir seçilmez cihaza kaydedilir. Aynı fotoğraf ikinci kez yüklenirse atlanır. |
| HEIC | Galeri girişi iPhone'un fotoğrafı otomatik JPEG'e çevirmesine izin verecek şekilde ayarlandı; açılamazsa kullanıcıya ne yapacağı söylenir. |
| OCR | Ücretsiz Tesseract (Türkçe + İngilizce), **bu depodan** yüklenir, CDN yok. İlk kullanımdan sonra internetsiz çalışır. Fişler **otomatik ve sırayla** okunur; uygulama kapansa da okunmamış fişler kaybolmaz, açılınca devam eder. |
| Alan okuma | Satıcı, tarih, fiş no, VKN/TCKN, toplam, toplam KDV, **%1 / %10 / %20 KDV dağılımı**, ödeme tipi. OCR'ın sık hataları (`%`→`5`/`&`, `FİŞ NO`→`F1Ş N0`, karşılama satırları, alt satıra kayan tutarlar) tanınır. |
| Doğrulama | VKN ve TCKN kontrol hanesi; ileri tarih; KDV'nin %20'yi aşmaması; oran satırları = KDV toplamı; matrah × oran = KDV; 10.07.2023 sonrası %8/%18 uyarısı. Hatalı fiş onaylanmak istenirse gerekçe istenir ve saklanır. |
| Mükellef | Ayrı mükellef kayıtları (ünvan, VKN, hesap kodları). Aynı ünvan/VKN ikinci kez eklenemez. Fişi olan mükellef silinemez. |
| Mükerrer | Aynı mükellefte aynı VKN + fiş no + tarih → hata; aynı gün/satıcı/tutar → uyarı; başka mükellefte aynı fiş → uyarı. |
| Şifreleme | İsteğe bağlı; açıkken fişler, fotoğraflar ve mükellefler AES-256-GCM ile şifreli saklanır (PBKDF2-SHA256, 600.000 tekrar). Otomatik kilit. Parola kurtarılamaz. |
| Yedek | **Şifreli** `.alpbak` yedeği; büyük arşivler 80 MB'lık parçalara bölünür, geri yükleme parça parça okur (boyut sınırı yok). v0.1 `.json` yedekleri de yüklenebilir. Yedek hatırlatması. |
| Dışa aktarma | Excel (.xlsx: fişler + oran bazında KDV + özet), CSV (v0.1 sütunları korunarak). iPhone **paylaşım menüsü** ile (Dosyalar'a kaydet, Mail, WhatsApp…). |
| LUCA | Şablon altyapısı: LUCA'nın verdiği şablon dosyası yüklenir, sütunlar eşleştirilir, **LUCA'da test aktarımı yapılıp onaylanmadan LUCA dosyası üretilmez**. Yalnızca onaylı ve hatasız fişler alınır; borç = alacak kuruşu kuruşuna. |
| v0.1'den geçiş | v0.1 arşivi ilk açılışta otomatik aktarılır (fotoğraflar dahil). Yeni kontrollerde hata veren fişler "Kontrol" durumuna alınır. |

## Test durumu

**Test edildi** (bu depodaki testlerle):

- `npm test` — 21 birim testi: tutar/tarih ayrıştırma, VKN/TCKN, gerçek OCR çıktıları dahil fiş ayrıştırma, doğrulama, yevmiye dengesi, mükerrer kontrol, şifreleme, parçalı yedek (yanlış parola, eksik/yarım dosya), v0.1 yedeği, LUCA şablon okuma, Excel/CSV/LUCA.
- `tests/e2e.py` — Chrome (iPhone ekran boyutu) üzerinde 28 adımlı uçtan uca test: v0.1 verisinin aktarılması, galeriden toplu seçim, okuma sırasında sayfa yenilenmesi, yerel OCR ile 3 fişin okunması, düzeltme/onay, Excel/CSV/LUCA, şifreleme, kilit, şifreli yedeğin başka profile geri yüklenmesi.
- Performans (masaüstü Chrome): 1.500 fiş açılış + liste 0,3 sn; kilit açma + çözme 0,85 sn; 131 MB / 2 parçalı yedeğin geri yüklenmesi 3,1 sn.

**Test edilmedi — gerçek kullanımdan önce denenmeli:**

- Gerçek iPhone Safari: kamera, HEIC dönüşümü, ana ekrana ekleme, paylaşım menüsü, otomatik kilit, iPhone'da OCR hızı ve bellek kullanımı.
- Gerçek termal yazar kasa fişlerinin fotoğrafları (testlerde bilgisayarda üretilmiş fiş görüntüleri kullanıldı).
- **LUCA'ya gerçek aktarım.** Örnek şablon LUCA'nın resmi şablonu değildir; uygulama bu yüzden onaysız şablonla LUCA dosyası üretmez.
- GitHub Pages üzerinde canlı yayın.

## Geliştirme

Derleme adımı yoktur; dosyalar doğrudan yayınlanır. Tüm uygulama dosyaları ana dizindedir (iPhone'dan GitHub'a yüklenebilmesi için klasör kullanılmadı).

```
npm test                                   # birim testleri (Node 20+)
python3 -m http.server 8000                # yerel çalıştırma: http://localhost:8000
python3 tests/e2e.py <v0.1-klasörü> <fiş-görselleri> [chrome]   # uçtan uca (Playwright)
```

| Dosya | Görev |
|---|---|
| `parser.js` | Tutar/tarih, VKN/TCKN, fiş metni ayrıştırma, doğrulama, yevmiye satırları, mükerrer kontrol |
| `store.js` | IndexedDB, şifreli kasa, v0.1 verisini okuma |
| `crypto.js` | AES-GCM / PBKDF2 yardımcıları |
| `ocr.js`, `ocr-worker.js` | Yerel OCR işçisi ve sıra yönetimi |
| `backup.js` | Şifreli parçalı yedek, v0.1 yedeği |
| `xlsx.js`, `export.js` | Excel yazıcı, LUCA şablon okuyucu, CSV/Excel/LUCA |
| `app.js`, `index.html`, `app.css` | Arayüz |
| `sw.js` | Çevrimdışı çalışma |
| `tesseract-core-*.js/.wasm`, `*.traineddata` | OCR motoru ve dil dosyaları (Apache-2.0, bkz. `THIRD_PARTY.md`) |

## Güvenlik notları

- Uygulama hiçbir veriyi cihaz dışına göndermez; içerik güvenlik politikası (CSP) yalnızca kendi dosyalarına izin verir.
- Şifreleme kapalıyken telefona erişen biri fişleri görebilir. Gerçek mükellef verisi için şifrelemeyi açın.
- Yedek dosyaları her zaman şifrelidir; parolası olmadan açılamaz. Excel/CSV çıktıları şifresizdir.
- Gerçek mükellef verilerini veya yedekleri bu herkese açık depoya yüklemeyin.
