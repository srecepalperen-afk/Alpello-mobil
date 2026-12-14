# ALPELLO Mobil 0.8.0

## Windows'ta yerel çalıştırma

Bu dalı ZIP olarak indirip klasöre çıkarın. Python 3.11 veya üzeri ve görsel okuma için Ollama gerekir. Klasörde PowerShell açın.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install pymupdf xlrd
ollama pull qwen2.5vl:3b
.\.venv\Scripts\python.exe yerel.py
```

Ollama uygulamasını çalışır tutun. Her seferinde aynı bilgisayarda ve aynı tarayıcıda http://127.0.0.1:8765 adresini açın. Sonraki açılışlarda yalnız son komut yeterli. Sunucuyu Ctrl+C ile durdurun. Farklı bir yerel görsel model kullanmak için başlatmadan önce PowerShell'de `$env:ALPELLO_MODEL="model-adı"` ayarlayın.

Telefon ve GitHub Pages farklı arşivler kullanır. Yerel sunucu yalnız bilgisayardan erişilebilir. Eski arşivi taşımadan önce yedek alın. Excel aktarımı fotoğrafları ve onay geçmişini taşımaz.

## Belge yükleme

- Mükellefi seçin. Ekle ekranında yerel yapay zekâyı işaretleyin. Fotoğraf başına tek fiş seçin. PDF için sayfa başına bir fiş, en fazla 15 sayfa ve 8 MB kullanın. Sayfalar görüntüye çevrilir. Yerel model başarısız olursa OCR denenir. Önceden bölünmüş fişler OCR ile okunur.
- Modelin okuduğu kayıtlar kontrol listesine gelir. Model hatalı veya eksik değer üretebilir. Belgeleri karşılaştırın. Uyarısızları toplu onaylama seçeneği vardır.
- Excel veya CSV yükle seçeneğinde ilk sayfanın ilk satırı başlıktır. En çok 1000 fiş ve 8 MB yükleyin. XLSX ve CSV tarayıcıda, eski XLS yerel sunucuda işlenir. Başlık eşleşmesi tanımlı Türkçe adlara dayanır. Zorunlu alanlar tarih, toplam ve satıcı veya VKN'dir. Fiş No ve VKN'yi baştaki sıfırları korumak için metin olarak kaydedin. Formülleri değere çevirin.
- Örnek CSV

```csv
Tarih;Satıcı;Fiş No;VKN;Toplam;KDV;Ödeme
01.01.2025;Örnek Market;001;;110,00;10,00;Kart
```

- Çok oranlı belgelerde KDV %1, KDV %10, KDV %20 ve karşılık gelen Matrah %1, Matrah %10, Matrah %20 sütunlarını ekleyin. Eksik matrahları kontrol edin. Eşleşmeyen sütunlar aktarılmaz. Mükellef sütunu yoksa seçili mükellef kullanılır. Aynı mükellefte aynı VKN, tarih ve fiş numarasıyla kayıtlı belgeler atlanır.
- LUCA için mevcut şablon eşleştirme ve test aktarımı adımlarını izleyin.

## Test

Node.js 24 ile `node import.test.mjs` komutunu çalıştırın.
