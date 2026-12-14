# ALPELLO Mobil 0.9.0

## Okuma seçenekleri

- GitHub Pages yalnız statik dosyaları çalıştırır. Bu adreste fotoğraflar cihazdaki OCR ile okunur. XLSX ve CSV tarayıcıda işlenir.
- ALPELLO sunucusunda görsel yapay zekâ birincil motordur. Ekle ekranında cihaz OCR'ı veya model hiç sonuç vermezse OCR'a geçen seçeneği belirleyebilirsiniz. Modelin kısmen okuduğu belge kontrol listesinde kalır.
- Her fotoğrafta ayrılan fiş sayısını kontrol edin. Üst üste binmiş veya çok küçük fişler birleşebilir ya da bir fiş iki parçaya ayrılabilir. Orijinal fotoğraf kayıtta tutulur. POS slipi tek başına toplu onaylanamaz.

## Windows bilgisayarda yerel kullanım

Python 3.11 veya üzeri ile Ollama'yı kurun. Bu dalın ZIP dosyasını açtığınız klasörde PowerShell çalıştırın.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install pymupdf xlrd
ollama pull qwen2.5vl:3b
.\.venv\Scripts\python.exe yerel.py
```

Ollama çalışırken http://127.0.0.1:8765 adresini açın. Sonraki başlatmalarda son komut yeterli. Ekle ekranında bağlantıyı denetleyin. Farklı bir Ollama görsel modeli için başlatmadan önce ALPELLO_MODEL ortam değişkenini ayarlayın.

Alternatif olarak llama.cpp kullanıyorsanız görsel modeli ve ona uygun mmproj dosyasını llama-server ile 127.0.0.1 üzerinde 8081 portunda çalıştırın. ALPELLO_ENGINE değerini llama.cpp yapın. Bağlantı kontrolü yalnız sunucu sağlığını gösterir. Görsel okuma doğruluğu için bilinen bir fişi denetleyin.

## iPhone ve bilgisayar kapalıyken kullanım

Uygulamayı ve modeli aynı sürekli açık özel Linux sunucusunda çalıştırın. Ev bilgisayarı yerine bu sunucu işlem yapar. Bu seçenek sunucu, alan adı ve iPhone tarafından güvenilen bir TLS sertifikası gerektirir. Sunucu ücreti doğabilir. Bilgisayarınız açıksa aynı yapıyı özel ağda da kullanabilirsiniz.

1. Sunucuda Ollama'yı yalnız 127.0.0.1 üzerinde başlatın. Modeli indirin. Uygulamayı normal kullanıcı hesabında çalıştırın. Sunucuya yalnız güvenilir cihazların erişmesini sağlayın. Modelin portunu internete açmayın.
2. Telefonun özel ağdan çözebildiği sunucu adı, sunucunun ağ adresi ve uygun sertifika dosyalarını hazırlayın. Örnekteki değerleri kendi bilgilerinizle değiştirin. TLS anahtarını ve oturum anahtarını depo dışında tutun.
3. Aşağıdaki komutları proje klasöründe çalıştırın.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install pymupdf xlrd
ollama pull qwen2.5vl:3b
export ALPELLO_BIND=10.0.0.8
export ALPELLO_ORIGIN=https://fis.example.org:8765
export ALPELLO_CERT=/etc/alpello/fullchain.pem
export ALPELLO_KEY=/etc/alpello/privkey.pem
.venv/bin/python yerel.py
```

4. Safari'de ALPELLO_ORIGIN ile aynı adresi açın. Sertifika uyarısı varsa devam etmeyin. Ekle ekranında sunucunun tek oturumluk bağlantı anahtarını girip **Bağlantıyı denetle** seçeneğine dokunun. Anahtar yalnız bellekte tutulur. Sayfa yenilendiğinde ve kasa kilitlendiğinde tekrar girin. Sunucu yeniden başlatılınca yeni anahtar üretir. Sunucuda kalıcı çalışma için [örnek servis](alpello.service) kullanılabilir.
5. Fotoğrafların kırpılmış görüntüleri modele, PDF ve eski XLS dosyalarının tamamı bu sunucuya iletilir. Sunucu dosyaları diske kaydetmez. Model sunucusunun erişim ve günlük ayarlarını ayrıca kontrol edin. Ortak kullanıma açık bir sunucuya kişisel veri göndermeyin.

GitHub Pages, yerel adres ve özel HTTPS adresi tarayıcıda ayrı arşivler kullanır. Adres değiştirmeden önce şifreli yedek alın. Aynı adreste güncelleme için sekmeleri kapatıp yeniden açın. Site verilerini silmeyin.

## Excel ve PDF

- Birden fazla PDF, XLSX, CSV veya XLS seçebilirsiniz. PDF başına en çok 15 sayfa, tablo başına 1000 kayıt ve dosya başına 8 MB sınırı vardır. Her tablonun ilk sayfasının ilk satırında sütun başlıkları olmalıdır.
- Başlıklar Türkçe eş anlamlılar üzerinden tanınır. Eksik, bilinmeyen veya yinelenen başlıklar için eşleştirme açılır. Eşleştirmeyi elle de açabilirsiniz. Fiş No ve VKN sütunlarını baştaki sıfırlar için metin olarak kaydedin. Formülleri değere dönüştürün.
- Tarih, toplam ve satıcı veya VKN gerekir. Mükellef sütunu yoksa seçili mükellef kullanılır. Aynı mükellefte VKN, tarih ve fiş numarası aynı belgeler atlanır. İçe aktarılan tablo satırları kontrol listesine alınır.
- Çok oranlı belgeler için KDV %1, KDV %10, KDV %20 ve ilgili Matrah %1, Matrah %10, Matrah %20 sütunlarını kullanın. LUCA şablon eşleştirme ve test aktarımı zorunluluğu sürer.

## İsteğe bağlı Linux servisi

Örnek birim dosyası uygulamanın /opt/alpello altında, sanal ortamıyla ve ayrı bir alpello hesabıyla kurulduğunu varsayar. /etc/alpello/server.env içine yukarıdaki dört ALPELLO değişkenini export sözcüğü olmadan yazın. Sertifika dosyaları bu hesap tarafından okunabilmelidir. Servis oturum anahtarını terminal yerine /run/alpello/session dosyasına yazar. Dosyayı yalnız yetkili kullanıcıyla okuyun. Birimi /etc/systemd/system altında kurduktan sonra systemctl daemon-reload ve systemctl enable --now alpello.service çalıştırın.
