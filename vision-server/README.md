# Görsel AI pilotu

Worker, JPEG fiş fotoğraflarını yetkilendirilmiş tarayıcı oturumundan alıp OpenAI Responses API’ye iletir. Model fişte basılı alanları döndürür. KDV hesabını, tutar denetimini ve onay kararını mobil uygulama verir.

## Worker kurulumu

Bu dizinde aşağıdaki komutları çalıştırın. Secret komutlarının sorduğu değerleri terminalde girin.

```sh
npx --yes wrangler@4.173.1 login
npx --yes wrangler@4.173.1 deploy
npx --yes wrangler@4.173.1 secret put OPENAI_API_KEY
npx --yes wrangler@4.173.1 secret put ALPELLO_TOKEN
```

- Uygulama kaynak adresi `ALPELLO_ORIGIN` ve model `OPENAI_MODEL` ile ayarlanır. Bir önizleme barındırıcısı kullanılıyorsa `ALPELLO_ORIGIN` değerini o önizlemenin tam origin değeriyle eşleştirin.
- `ALPELLO_TOKEN` için en az 32 karakterlik, rastgele üretilmiş bir bağlantı kodu kullanın. OpenAI anahtarının tek kopyası sağlayıcı hesabınızda ve Worker secret’ında bulunmalıdır. Bağlantı kodu da depoya yazılmaz.
- Mobil uygulamada **Ayarlar → Görsel AI bağlantısı** ekranına `https://alpello-vision.<hesap>.workers.dev` adresini ve **ALPELLO bağlantı kodunu** girin. Bağlantı kodu sayfa oturumu boyunca bellekte kalır.
- `GET /health`, origin ve bağlantı kodunu denetler, yapılandırılmış iki secret’ın varlığını kontrol eder. Görüntü göndermez ve OpenAI kotası kullanmaz. API anahtarının geçerliliği ilk gerçek pilot okumayla doğrulanır.

## Canlı doğrulama

İlk denemede hassas bilgi içermeyen, %1, %10 ve %20 KDV içeren örnek fotoğrafları kullanın. Belge sayısını, fiş no ve tarihi, matrahı, KDV’yi ve toplamı asıl belgeyle karşılaştırın. A4 PDF’i açın ve LUCA çıktılarını test ortamında doğrulayın. Yerel testler ve sentetik sağlayıcı yanıtları canlı OpenAI veya LUCA testinin yerini tutmaz.

Worker, OpenAI isteğini `store: false` ile gönderir. Bu ayar sağlayıcının tüm veri saklama koşullarını değiştirmez. Yalnızca gönderim yetkisi olan belgeleri kullanın. Worker’ın yerel istek sınırı örnek başınadır. Proje anahtarına ve OpenAI hesabına uygun kullanım sınırları uygulayın.
