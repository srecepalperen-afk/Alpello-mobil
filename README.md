# ALPELLO Mobil — v0.9.0

iPhone'da Safari'den açılıp ana ekrana uygulama olarak eklenen fiş tarama, arşiv ve muhasebe hazırlığı uygulaması (PWA).
Bu geliştirme dalında görsel yapay zekâ ALPELLO sunucusunda varsayılan motordur. [Kurulum ve iPhone bağlantısı](YEREL.md) yerel ve sürekli açık sunucu seçeneklerini anlatır. GitHub Pages sürümü yalnızca cihazdaki OCR motorunu çalıştırabilir.

## 0.9.0 ile belge okuma

- Görsel model aynı fişin perspektifi düzeltilmiş ve gölgesi azaltılmış görünümlerini okur. Eksik veya farklı sonuçlar için yerel eşikleme ile üçüncü bir görüntü hazırlanır. Net olmayan harflerin kurtarılması garanti edilemez. Toplam veya kimlik alanlarında çözülemeyen çelişkiler kontrol gerektirir.
- Ekle ekranında motoru seçin. Sunucuda yapay zekâ, isteğe bağlı OCR yedeği ve yalnız OCR seçenekleri vardır. Birincil modda OCR kendiliğinden devreye girmez. Modelin sunucuda bulunması okumanın başarılı olduğu anlamına gelmez.
- Tek başına banka slipi masraf belgesi olarak onaylanamaz. Kart bölümünün de basıldığı mali fişlerde satıcı, mali fiş numarası ve TOPKDV esas alınır. Akaryakıtta litre ve birim fiyat genel toplam yerine kullanılmamalıdır.
- Birden fazla Excel veya CSV dosyası seçilebilir. Tanınmayan başlıkları örnek satır üzerinden eşleştirin. Kaydetmeden önce mükellefi, tutarları ve atlanan satırları inceleyin.
- Detay ekranında asıl fotoğraf ile form yan yana görünür. Orijinal ile kırpılan bölge arasında geçiş yapabilirsiniz. Aynı karede çok küçük veya üst üste binmiş fişler varsa bölge sayısını elle karşılaştırın.
- Görsel modelle toplu onay için iki görüntüden gelen yapılandırılmış sonuçlar aynı olmalı ve belge kontrollerini geçmelidir. Aynı modelin aynı hatayı iki kez yapması mümkündür. Tablodan gelen ve elle değiştirilen satırlar kullanıcı kontrolünde kalır. LUCA şablon doğrulaması korunur.

## GitHub Pages

Uygulamayı [Alpello Mobil yayın adresinden](https://srecepalperen-afk.github.io/Alpello-mobil/) açın. Yayın, `main` dalının kök dizinindeki dosyaları kullanır.

Yeni sürümün uygulama dosyaları internet varken birlikte indirilir. Yeni sürüme geçmek için uygulamayı ve açık Safari sekmelerini kapatıp yeniden açın. İndirilmiş sürüm çevrimdışı açılabilir.

## iPhone'a kurulum

1. Adresi **Safari**'de açın → **Paylaş** → **Ana Ekrana Ekle**.
2. Ana ekrandaki **ALPELLO** simgesinden açın.
3. **Mükellef** ekleyin (hesap kodlarıyla), ardından **Ayarlar → Güvenlik → Şifrelemeyi aç**.
4. **Ayarlar → Fiş okuma → Çevrimdışı kullanım için şimdi indir** (OCR dosyaları, ~11 MB, bir kez).

## Kullanım akışı

1. **Ekle → Seri fiş çek**: kamera açık kalır. **Otomatik çekim** açıksa fiş kadrajda sabit durduğunda dokunmadan çekilir; sahne değişene kadar aynı fiş tekrar çekilmez. Dokunarak çekim ve galeriden toplu seçim de olur.
   - **Tek fotoğrafta birden fazla fiş** varsa her fiş otomatik bulunur, ayrı kırpılır ve ayrı kayıt olur. Aralarında boşluk olan fişler kâğıt sınırından, **birbirine değen / üst üste binen fişler yazı düzeninden** (satır hizası ve aradaki ince kâğıt kenarı çizgisi) ayrılır. Orijinal fotoğraf bir kez saklanır, kayıtlar onu paylaşır.
   - Kesik parçalar okunamadı olarak işaretlenebilir. POS slipleri ayrı kontrol edilir. Aynı fişin ikinci fotoğrafı mükerrer olarak işaretlenir.
2. Fişler arka planda sırayla okunur. Uygulama kapanırsa okunmamış fişler kaybolmaz.
3. OCR otomatik onayı açıksa yalnız gerekli koşulları sağlayan OCR kayıtları otomatik onaylanır. Yapay zekâ sonuçları kontrol listesine gelir.
4. Bir parti okunup bitince **A4 PDF otomatik hazırlanır** (Ayarlar'dan kapatılabilir); bildirimden paylaşılır.
5. **Excel / CSV / LUCA / A4 PDF** çıktıları "Fişler → Excel / CSV / LUCA" ekranından, mükellef, tarih ve onay filtresiyle alınır.
   - **LUCA muhasebe önizlemesi**, seçili mükellef için tutarları, borç/alacak toplamını, hesap kodlarına göre satırları ve aktarım dışında kalan fişlerin nedenlerini gösterir. Excel dosyası için doğrulanmış LUCA şablonu gerekir.

## Fiş okuma (OCR) hattı

| Adım | Ne yapar |
|---|---|
| Fiş bulma | Parlaklığın logaritmasında kenar haritası (gölge çarpımsal ve yumuşak olduğu için kaybolur) + parlaklık eşiği; iki aday arasından dörtgene en iyi uyan seçilir |
| Perspektif düzeltme | Fişin 4 köşesinden homografi; fiş ~1300 px genişliğe getirilir |
| Gölge giderme | Kâğıt parlaklığı bölgesel olarak tahmin edilip bölünür; ardından kontrast germe ve keskinleştirme |
| Okuma | Tesseract (Türkçe + İngilizce), fişe uygun sayfa düzeni |
| Hedefli düzeltme | TOPKDV, TOPLAM, KDV, ödeme, tarih, fiş no ve VKN satırlarının sayı kısmı yalnızca rakam kabul edilerek yeniden okunur |
| 2. geçiş | Alan eksikse veya bir tutar düzeltilmişse Sauvola ikilileştirme ve farklı sayfa düzeniyle yeniden okur. İkinci okuma hata verirse ilk okumada elde edilen alanlar korunur. |
| Satıcı hafızası | VKN'si daha önce kullanıcı tarafından onaylanmış satıcının doğru ünvanı kullanılır |

Değerlendirilen alternatifler: `tessdata_best` Türkçe modeli bu fişlerde daha isabetli olmadı ve ~2 kat yavaştı; PaddleOCR (ONNX) daha isabetli olabilir ancak ~20 MB ek model ve çalışma zamanı gerektirir ve bu ortamda paketlenemedi. Tesseract + fişe özel ön işleme seçildi.

## Muhasebe ve KDV motoru

- Fişte oran bazında KDV yazmaz (GİB YN ÖKC biçimi: ürün satırında `%1/%10/%20`, sonra `TOPKDV`, `TOPLAM`). Dağılım ürün satırlarından hesaplanır ve **TOPKDV ile kuruşu kuruşuna tutmazsa kabul edilmez**.
- Bir ürün tutarı yanlış okunduysa: iki oranlı fişte `TOPLAM` ve `TOPKDV`'den kesin çözüm; çok oranlı fişte tek bir oran geriye hesaplanır — **yalnızca tek tutarlı çözüm varsa**.
- **Oranı okunamayan bir ürün satırı varsa hiçbir çıkarım yapılmaz** (yanlış dağılım üretmemek için); fiş kontrole düşer.
- Tek oranlı fişte oran, toplam ve KDV'den kuruşu kuruşuna belirlenebiliyorsa otomatik hesaplanır.
- **KDV'siz fiş** (TOPKDV `0,00` okundu) ile **KDV'si okunamayan fiş** ayrı tutulur; ikincisi onaylanamaz, değer uydurulmaz ya da sıfır yazılmaz.
- **Konaklama vergisi**: KDV hariç bedel üzerinden hesaplanır, KDV matrahına girmez (matrah = toplam − KDV − konaklama vergisi). Oran fiş tarihine göre: 01.01.2023–30.04.2026 %2, 01.05.2026–31.12.2027 %1; 2028 için yeni karar çıkmazsa %2 varsayılır ve uyarı verilir. Örnek: 3 gece × 4.000 TL → matrah 12.000, KDV 1.200, konaklama vergisi 120, toplam 13.320. Okunan değer hesapla birkaç kuruş ya da 1–2 rakam farklıysa hesaplanan değer yazılır ama fiş **otomatik onaylanmaz**, kontrole düşer; büyük fark hata olarak gösterilir.
- Belgedeki konaklama vergisi oranı yürürlükteki orandan farklıysa (ör. Kasım 2026'da %2 kesilmiş) tutar belgedeki gibi kaydedilir ve uyarı verilir; hesapla değiştirilmez.
- **Tutar oylaması**: toplam fişte birkaç kez yazılır (ürün satırı, ARATOPLAM, TOP, NAKİT/KART). Tutarın önündeki "*" işareti OCR'da sık sık "4"/"1" okunduğundan ("*250,00" → "4250,00"), toplam bu satırların çoğunluğu ve KDV'nin kuruşu kuruşuna uyumuyla belirlenir. Tek rakamı yanlış okunan KDV düzeltilir ama o fiş otomatik onaylanmaz.
- **Bilgi fişi** (e-Arşiv fatura bilgi fişi) uyarı verir: gider belgesi faturadır.
- Desteklenen oranlar: %0, %1, %10, %20 (eski fişler için %8, %18; 10.07.2023 sonrası uyarı).
- **Gerekçeli onay**: fiş no veya VKN belgede gerçekten yoksa gerekçe yazılarak onaylanır ve gerekçe kayıtta saklanır. Tutarsız tutar, geçersiz VKN gibi hatalar gerekçeyle aşılamaz.
- **Otomatik onay** koşullarının hepsi gerekir: VKN kontrol hanesi doğru, tarih geçerli, toplam/KDV/oran dağılımı tutarlı (ya da KDV'siz), fiş no var, mükerrer değil, hiçbir uyarı yok, sayfanın OCR güveni ≥ %70, **tarih kelimesinin OCR güveni ≥ %85** (tarih, hesapla doğrulanamayan tek mali alandır; gerçek fotoğraflarda soluk "20-10-2026" iki kez "21-10" / "02-10" okundu ve yalnızca bu güvenle yakalandı), hiçbir değer hesapla onarılmamış. Otomatik onaylanmayan fişte nedeni not olarak yazılır. Otomatik onaylananlar listede ve Excel'de ayrıca işaretlenir.

## A4 PDF arşivi

Kırpılmış ve düzeltilmiş fiş görüntüleri A4'e 3 (ya da 2) sütun halinde yan yana yerleşir; en-boy oranı korunur. Sayfaya sığmayan uzun fiş küçültülmez, parçalanıp sonraki sütun/sayfada "devam" etiketiyle sürer. PDF sayfa sayfa yazılır, bellekte tek fiş görseli tutulur. Orijinal fotoğraflar değişmeden saklanır.

## LUCA

LUCA'nın "Excel'den fiş aktarımı" şablon dosyası uygulamaya yüklenir, sütunlar eşleştirilir. **LUCA'da bir test aktarımı yapılıp şablon onaylanmadan LUCA dosyası üretilmez.** Yalnızca onaylı (otomatik, kullanıcı ya da gerekçeli) ve tutarlı fişler aktarılır; borç = alacak kuruşu kuruşuna.

**v0.7 — LUCA Fiş Detayı uyumu.** LUCA'da elle girilmiş örnek fiş (3 satıcı, %1/%10/%20, her biri 1.000 TL) ekrandan okundu ve uygulamanın ürettiği satırlar onunla kuruşu kuruşuna karşılaştırıldı (`tests/luca.test.mjs`). Buna göre eklenenler:

| Ayar (LUCA şablonu ekranı) | Seçenekler | Varsayılan |
|---|---|---|
| Muhasebe fişi | her fiş ayrı · aynı günün fişleri tek fiş · seçilen fişler tek fiş (ay bazında; bir muhasebe fişi iki ayı kapsamaz) | her fiş ayrı |
| Satır açıklaması | satıcı · fiş no · oran · yalnızca satıcı adı | ayrıntılı |
| VKN/TCKN yazılacak satır | her satır · yalnızca fişin ilk gider satırı | her satır |
| BA/BS değeri | fişin ilk gider satırına yazılacak değer (LUCA şablonundaki değer) | boş |

- **"LUCA Fiş Detayı düzeniyle başla"**: LUCA ekranının sütunlarını (Hesap Kodu, Hesap Adı, Evrak No, Evrak Tarihi, BT, TC/Vergi No, Açıklama, Borç, Alacak, Miktar, BaBs) ve örnek fişin düzenini (tek muhasebe fişi, satıcı adı açıklama, VKN yalnızca gider satırında, BT "YZ") hazır getirir. LUCA örneğinde BaBs kutusu gider satırında işaretliydi; Excel'de bunun hangi değerle yazıldığı bilinmediği için BA/BS değeri boş gelir, şablondaki değer girilmelidir. Bu düzen **doğrulanmamıştır**; Excel aktarım şablonu ekrandan farklı olabilir.
- Çok oranlı fişte (ör. otel: %10 konaklama + %1 ürün) birden fazla gider satırı olur; VKN (gider modunda) ve BA/BS yalnızca ilk gider satırına yazılır, böylece belge bir kez sayılır. LUCA'nın BA/BS'yi satırdan mı belgeden mi saydığı doğrulanmadı.
- **Hesap adları**: Mükellef ekranında her hesabın adı yazılabilir ya da LUCA hesap planından iki sütun yapıştırılabilir; "Hesap Adı" sütunu buradan doldurulur.
- **LUCA önizleme**: Dışa aktar ekranında, dosyaya girecek satırlar LUCA Fiş Detayı görünümünde gösterilir (şablon onaylı olmasa da); fiş başına toplam, 191 toplamı, borç/alacak dengesi ve adı tanımlı olmayan hesaplar.
- **50 fiş sınırı**: LUCA bir yüklemede en çok 50 fiş kabul ettiği için (masaüstü ALPELLO ile aynı) dosyalar 50 muhasebe fişinde bölünür ve sırayla numaralanır.
- **Onay**: Çıktıyı değiştiren her ayar (sütunlar, tarih/tutar biçimi, belge türü, gruplama, açıklama, VKN satırı, BA/BS) değişince şablon onayı düşer. v0.6'daki bir hata da giderildi: onaylı şablon aynı sayfada düzenlenmeye devam edildiğinde kayıtlı şablon da değişiyor ve onay düşmüyordu.
- Toplu muhasebe fişinin tarihi o aydaki son fiş tarihidir; her satırın evrak tarihi kendi fişinin tarihidir. Sıfır tutarlar (borç ya da alacak tarafı) v0.6'daki gibi boş hücre olarak yazılır.

LUCA'nın resmi Excel aktarım şablonuyla gerçek aktarım **hâlâ test edilmedi**.

## Test durumu

### 0.9.0

Node.js 24 üzerinde `npm test` hem kökteki aktarım testini hem tests klasöründeki testleri bulur. `python tests/photo_e2e.py CHROME TEK_FOTO ÇOKLU_FOTO` özel fotoğraflarla OCR, tekrar yükleme, bölge ayırma, karşılaştırma ve Excel akışını sınar. Playwright ve openpyxl gerekir. ALPELLO_TRUTH ortam değişkeni verilirse tek fotoğraf ve ardından bölge sırasındaki referans değerleri içeren JSON dizisiyle alanları karşılaştırır. Referansı belirsiz bir belge için null kullanın. Fotoğrafları ve bu dosyayı depoya koymayın.

`tests/e2e.py` önceki sürümden geçiş, şifreleme ve yedek için v0.1 kaynaklarıyla üç örnek görüntü gerektirir. Chromium iPhone ölçülerinde çalıştırılsa da Safari testi sayılmaz. Aşağıdaki eski ölçümler yalnız adı geçen sürümlere aittir.

### v0.7

- `npm test` — 40 test geçti: depodaki v0.2 paketinden (`Alpello-v0.2.bundle`) geri alınan 21 test (v0.6 kodu üzerinde), v0.6.2'nin çevrimdışı sürüm (4) ve LUCA temel (3) testleri ile 12 yeni LUCA testi (ekran örneğiyle tutar ve hesap eşleşmesi, gruplama ve ay sınırı, çok oranlı/konaklama vergili fiş, 50 fiş bölme, onay imzası, hesap adları, formül enjeksiyonu). v0.6'nın 47 testi ve `tests/tools/` ölçüm araçları bu depoya hiç yüklenmemiş; v0.6'yı geliştiren ortamda duruyor olabilirler.
- Uygulama içinden (Chrome, iPhone ekran boyutu): mükellef + hesap adları kaydı, LUCA Fiş Detayı düzeni, önizleme (9 satır, 191 toplam 267,48, borç/alacak 3.000,00), onaysız şablonda dosya düğmesinin kapalı olması, ayar değişince onayın düşmesi, onaylı şablonla dosya üretimi; konsolda hata yok. Üretilen .xlsx openpyxl ile okundu: tutarlar sayı, tarihler tarih, "=" ile başlayan satıcı adı metin.
- `tests/e2e.py` bu turda çalıştırılmadı (gerçek fiş fotoğrafları ve Python Playwright gerekir).

### v0.6 — gerçek fiş fotoğraflarıyla (kullanıcının gönderdiği 4 fotoğraf, 37 fiş)

Fotoğraflar: tek fiş + kredi kartı slipi; birbirine değen 13 fişlik ızgara; aynı ızgaranın ikinci fotoğrafı; 11 fiş + kesik bir akaryakıt fişi parçası. Doğru değerler fotoğraflardan elle okundu (15 VKN/TCKN'nin hepsi kontrol hanesinden geçti); insanın da okuyamadığı alanlar puanlanmadı.

| Ölçüt | Sonuç |
|---|---|
| Fişin bulunup ayrı kayıt olması | 30/37 (13'lük ızgaralarda 11–12/13; 11'lik karışık karede 6/10) |
| Bulunan fişlerde alan doğruluğu (tarih, fiş no, VKN, toplam, KDV, oran, konaklama v.) | %82 (148/181) |
| Otomatik onaylanan fiş | 10 — **hiçbirinde yanlış alan yok** |
| Yanlış değerle doldurulan alan | 11 — hepsi "Kontrol" durumundaki fişlerde, kullanıcıya gösterilir |
| Kredi kartı slipi / kesik parça | kayıt oluşturmadı |
| Aynı fişlerin ikinci fotoğrafı | 11/11 mükerrer olarak işaretlendi |

Uygulamanın içinden (Chrome, iPhone ekran boyutu) aynı 4 fotoğraf: 31 kayıt, 8 otomatik onay (mali alanların hepsi doğru), parti A4 PDF'i 5 sayfa (qpdf ile geçerli), 4 fotoğraf bu makinede yaklaşık 43 saniyede okundu. Ölçüm aracı: `tests/tools/gercek_olcum.mjs`. Gerçek fotoğraflar kart numarası son haneleri ve alışveriş bilgisi içerdiği için **herkese açık depoya eklenmedi**.

**Gerçek fotoğraflarda görülen eksikler (kullanıcı müdahalesi gerekir):**

- Soluk, buruşuk ya da başka fişin altında kalan fişler (örnekte 4 fiş) bulunamadı ya da ikiye bölündü; bunlar elle eklenmeli/düzeltilmeli. En iyi sonuç için: bir karede 6'dan az fiş, fişler üst üste binmeden, düz ve aydınlık.
- Satıcı adının başında/sonunda harf çöpü kalabiliyor ("o BC TEKSTİL j"); satıcı adı mali kontrole girmediği için otomatik onaylı fişte de görülebilir. Bir kez düzeltilen ünvan aynı VKN için hatırlanır.
- Çok fişli karede yazı yüksekliği 10–14 piksele iniyor; uygulama fotoğrafı 2400 piksel saklıyor. Daha yüksek çözünürlüğün etkisi ölçülemedi (gönderilen görseller 2576 piksel).

### v0.6 — sentetik fotoğraflarla

- `npm test` — 47 birim testi geçti (gerçek fiş metinlerinden çıkan durumlar, konaklama vergisi oranları ve örneği, OCR düzeltmesi, çoklu fiş ayırma, tek fişte yanlış çoklu algılamama dahil).
- `tests/e2e.py` — 45/45 adım geçti: 3 fotoğraftan 6 ayrı fiş kaydı; çoklu ve otel fişlerinde 26/26 alan doğru, yanlış değer 0; otomatik çekim dokunmadan bir kez çekti ve tekrar etmedi; parti A4 PDF'i otomatik hazırlandı ve geçerli; çevrimdışı açılış ve OCR; şifreleme; yedek geri yükleme.
- Sentetik ölçüm: çoklu fiş seti 7/7 fiş ayrıldı, 50/50 alan doğru; 36 tek fişli fotoğrafta yanlış çoklu algılama 0; otel dahil tek fiş seti %100; görülmemiş set %99; sert set %97 (yanlış değer yalnızca 2 satıcı adında).

### v0.5

**Test edildi:**

- `npm test` — 34 birim testi (v0.5) (ayrıştırma, KDV motoru, ön işleme, PDF yapısı, şifreleme, parçalı yedek, Excel/CSV/LUCA).
- `tests/e2e.py` — Chrome'da (iPhone ekran boyutu) 39 adımlı uçtan uca test: v0.1 verisinin aktarılması, galeriden toplu seçim, okuma sırasında sayfa yenilenmesi, 4 gerçekçi fotoğrafın uygulama içinde okunması, otomatik onay, gerekçeli onay, A4 PDF (qpdf ile doğrulandı), LUCA, sahte kamerayla seri çekim, şifreleme ve kilit, şifreli yedeğin başka profile geri yüklenmesi, **internet kapalıyken açılış ve OCR**.
- OCR doğruluğu (`tests/tools/ocr_olcum.mjs`, telefon fotoğrafına benzeyen **sentetik** fişlerle; her set 12 fiş × 8 alan):

| Set | Eski yöntem (v0.4) | v0.5 | v0.5'te yanlış değerle doldurulan alan |
|---|---|---|---|
| Geliştirme seti | %68 | %100 | 0 |
| Görülmemiş set (farklı yazı tipi/bozulma) | %42 | %99 | 0 |
| Sert set (ayar yapılmadan ölçüldü) | %36 | %97 | 2 (yalnızca satıcı adında harf hatası; mali alanlarda 0) |

**Test edilmedi — gerçek kullanımdan önce denenmeli:**

- **Gerçek iPhone Safari**: seri kamera (iOS'ta ana ekrandan açılan uygulamada kamera izni her açılışta sorulabilir), HEIC dönüşümü, paylaşım menüsü, otomatik kilit, iPhone'da OCR süresi ve bellek kullanımı.
- **Gerçek fiş fotoğrafları**: doğruluk ölçümleri sentetik fotoğraflarla yapıldı; gerçek termal fişlerdeki sonuç farklı olabilir. Gerçek fotoğraflar `tests/tools/ocr_olcum.mjs` ile aynı şekilde ölçülebilir.
- Çoklu fiş ayırma ve okuma gerçek fotoğraflarla bilgisayarda (Node ve Chrome) ölçüldü; iPhone'da süre ve bellek ölçülmedi. Otomatik çekim gerçek iPhone kamerasında denenmedi (Chrome'da sahte kamerayla test edildi).
- Çok keskin kenarlı gölgede (doğrudan güneş) fiş kırpılırken bölünebilir; bu durumda eksik alanlar boş kalır ve fiş kontrole düşer.
- LUCA'ya gerçek aktarım; GitHub Pages üzerinde canlı yayın.

## Geliştirme

Derleme adımı yoktur; uygulama dosyaları ana dizindedir (iPhone'dan GitHub'a yüklenebilmesi için klasör kullanılmadı).

```
npm test                                                     # çevrimdışı sürüm testleri (Node 20+)
python3 -m http.server 8000                                  # yerel çalıştırma
```

Yukarıdaki v0.5 ve v0.6 ölçüm sonuçları önceki geliştirme çalışmalarına aittir. Bu depoda mevcut otomatik testler çevrimdışı uygulama dosyalarının kurulmasını, sunulmasını ve temizlenmesini kapsar.

| Dosya | Görev |
|---|---|
| `onisleme.js` | Fiş bulma (çoklu fiş dahil), perspektif düzeltme, gölge giderme, kontrast, Sauvola |
| `ocr-cekirdek.js` | Okuma, hedefli rakam düzeltmesi, 2. geçiş |
| `ocr.js`, `ocr-worker.js` | OCR işçisi ve sıra yönetimi |
| `parser.js` | Alan ayrıştırma, KDV motoru, doğrulama, yevmiye, mükerrer kontrol |
| `archive.js` | A4 PDF yazıcı |
| `store.js`, `crypto.js`, `backup.js` | Şifreli depolama, yedek |
| `xlsx.js`, `export.js` | Excel, CSV, LUCA |
| `app.js`, `index.html`, `app.css`, `sw.js` | Arayüz, çevrimdışı çalışma |

## Güvenlik notları

- OCR ve XLSX/CSV okuma cihazda çalışır. Görsel model seçildiğinde fotoğraflar, PDF ve eski XLS açılırken dosya içeriği aynı adresteki ALPELLO sunucusuna gönderilir. Model sunucusu o bilgisayarın yerel arayüzünde çalışmalıdır. HTTPS oturum anahtarı tarayıcı veritabanına yazılmaz.
- Gerçek mükellef verisi için şifrelemeyi açın. Yedekler her zaman şifrelidir; Excel/CSV/PDF çıktıları şifresizdir.
- Gerçek mükellef verilerini veya yedekleri bu herkese açık depoya yüklemeyin.

## 0.9.0 ölçüm sınırları

- İki gerçek fotoğrafta Chromium ile OCR yolunda 14 bölge bulundu. Okunamayan bir bölge referans karşılaştırmasına alınmadı. Kalan 13 belgede toplam, tarih ve VKN 13/13, KDV 10/13, fiş numarası 11/13 eşleşti. Bir kayıt otomatik onaylandı. 12 kayıt kontrol listesinde kaldı. Kontrol kayıtları dahil Excel çıktısında 13 satır doğrulandı.
- Qwen2.5-VL 3B Q4_K_M görsel modeline iki gerçek fişin ayrı kırpımları llama.cpp üzerinden birer kez verildi. Toplam ve KDV ikisinde de doğruydu. Tarih ve fiş numarası birinde doğruydu. İki VKN de okunamadı. Model işletme türü ve ödeme biçiminde de hata yaptı. İşlemci üzerinde bu iki deneme yaklaşık 134 ve 107 saniye sürdü. Bu, gerçek modelle tam toplu aktarım veya Safari testi değildir.
- HTTPS ve istemci akışı yerel test sunucusunda örnek model yanıtıyla sınandı. 13 bölge için 26 görsel istek gönderildi. Modelin başarısı bu denemeden çıkarılamaz. Gerçek iPhone, sürekli açık uzak sunucu, canlı LUCA ve gerçek akaryakıt fişi doğrulanmadı.
- Sunucu kontrollerini çalıştırmak için PyMuPDF kurulu ortamda `python -m unittest discover -s tests -p '*_test.py'` kullanın.
