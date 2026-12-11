# ALPELLO Mobil — v0.1
iPhone ve diğer mobil tarayıcılar için yerel fiş arşivi. Sunucu hesabı, ücretli OCR API anahtarı ve masaüstü bilgisayar gerektirmez.

## Yayınlama
GitHub deposu > Settings > Pages > Build and deployment > Source: Deploy from a branch > main > /(root) > Save. Yayın tamamlandığında Pages ekranındaki site adresini Safari'de açın. Paylaş > Ana Ekrana Ekle.

## Kullanım
1. Mükellef adını girin.
2. Kamera veya galeriden fiş seçin. Çoklu seçimde fişler sırayla açılır.
3. Yazıyı oku (OCR) ile Türkçe/İngilizce metni okuyun. İlk kullanımda internet gerekir.
4. Tarih, fiş numarası, satıcı, vergi numarası, toplam ve toplam KDV alanlarını kontrol edin.
5. Kaydedin; sonraki fiş otomatik açılır.
6. Arşivden düzeltme, silme, filtreleme, Excel uyumlu CSV ve fotoğraflı JSON yedek alabilirsiniz.

## Sınırlar ve güvenlik
- Bu bir ilk sürümdür; gerçek iPhone cihaz testi tamamlanmamıştır. HEIC tarayıcıda açılamazsa JPEG seçin.
- OCR Tesseract.js 6.0.1 kullanır. Motor ve dil dosyaları üçüncü taraf CDN üzerinden gelir; görüntü işleme tarayıcıda yapılacak şekilde tasarlanmıştır. Üretim öncesinde bağımlılıkları kendi sunucunuzda barındırıp güvenlik denetimi yapın.
- Arşiv IndexedDB içinde cihaz ve tarayıcı profiline bağlıdır; şifreli kasa, kullanıcı girişi, ofisler arası izolasyon veya bulut eşitleme yoktur. Örnek fişler dışında kullanmadan önce veri güvenliği incelemesi yapın. Yedek dosyaları şifrelenmemiştir. Gerçek mükellef verilerini veya yedekleri bu herkese açık GitHub deposuna yüklemeyin.
- CSV genel veri çıktısıdır, LUCA'nın doğrulanmış içe aktarma şablonu değildir. Doğrudan LUCA aktarımı, muhasebe hesap kodları ve farklı KDV oranı dağılımları uygulanmamıştır. Resmi/yetkili LUCA aktarım formatı ve doğrulama gerekir.
- Üç sentetik metin örneğinde temel ayrıştırma beklentileri geçti. Kamera, Safari, OCR motoru, arşiv ve dışa aktarma için uçtan uca gerçek cihaz testi gereklidir. OCR sonucu her zaman insan tarafından onaylanmalıdır.
