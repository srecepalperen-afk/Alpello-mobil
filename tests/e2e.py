"""ALPELLO Mobil uçtan uca testi (Chrome/Chromium, iPhone ekran boyutu).

Kullanım:  python3 tests/e2e.py <v0.1-dosyalari-klasoru> <fis-gorselleri-klasoru> [chrome-yolu]
Gerçek iPhone Safari'nin yerini TUTMAZ; masaüstü Chrome motorunda mantığı doğrular.
"""
import json, os, shutil, subprocess, sys, time, tempfile
from playwright.sync_api import sync_playwright

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V01, FIS = sys.argv[1], sys.argv[2]
CHROME = sys.argv[3] if len(sys.argv) > 3 else None
SITE = tempfile.mkdtemp(prefix='alpello-site-')
INDIR = tempfile.mkdtemp(prefix='alpello-indir-')
SONUC = []


def sonuc(ad, ok, ek=''):
    SONUC.append((ad, ok))
    print(('GEÇTİ ' if ok else 'KALDI ') + ad + (('  — ' + ek) if ek else ''), flush=True)


def kopyala(kaynak):
    for f in os.listdir(SITE):
        p = os.path.join(SITE, f)
        shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    for f in os.listdir(kaynak):
        if f in ('.git', 'tests', 'node_modules'):
            continue
        p = os.path.join(kaynak, f)
        if os.path.isfile(p):
            shutil.copy(p, SITE)


def diyalog(pg, alanlar=None, evet=True):
    pg.wait_for_selector('#dialog:not([hidden])')
    for ad, deger in (alanlar or {}).items():
        pg.fill(f'#dialogAlanlar [name={ad}]', deger)
    pg.click('#dialogEvet' if evet else '#dialogHayir')


def bekle(pg, kosul, sure=60):
    """CSP (script-src 'self') açıkken wait_for_function çalışmaz; koşulu evaluate ile yoklar."""
    son = time.time() + sure
    while time.time() < son:
        if pg.evaluate(kosul):
            return
        pg.wait_for_timeout(300)
    raise TimeoutError('Beklenen koşul oluşmadı: ' + kosul[:80])


def kayitlar(pg):
    return pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('alpello-v2'); q.onsuccess = () => {
      const g = q.result.transaction('kayitlar').objectStore('kayitlar').getAll(); g.onsuccess = () => r(g.result); }; })""")


srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8791', '-d', SITE], stdout=subprocess.DEVNULL, stderr=open(os.path.join(INDIR, 'sunucu.log'), 'w'))
time.sleep(1)
URL = 'http://localhost:8791/'
try:
    with sync_playwright() as p:
        tarayici = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch()
        ctx = tarayici.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                   locale='tr-TR', accept_downloads=True)
        pg = ctx.new_page()
        hatalar = []
        pg.on('pageerror', lambda e: hatalar.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'Estimating resolution' not in m.text and hatalar.append(m.text + ' @ ' + str(m.location.get('url'))))

        # ---------------------------------------------------------------- 1) v0.1 verisi oluştur
        kopyala(V01)
        pg.goto(URL); pg.wait_for_timeout(800)
        kabul = lambda d: d.accept()
        pg.on('dialog', kabul)
        pg.fill('#taxpayer', 'Eski Müşteri A.Ş.')
        pg.set_input_files('#gallery', os.path.join(FIS, 'a_market.jpg'))
        pg.wait_for_selector('#editor:not([hidden])'); pg.wait_for_timeout(400)
        for k, v in {'merchant': 'Örnek Gıda', 'date': '2026-12-05', 'receiptNo': '42', 'vkn': '1234567890', 'total': '130,00', 'vat': '20,10'}.items():
            pg.fill('#' + k, v)
        pg.click('#save'); pg.wait_for_timeout(800)
        pg.click('#manual'); pg.wait_for_timeout(200)
        for k, v in {'merchant': 'Hatalı VKN Ltd', 'date': '2026-12-04', 'vkn': '1111111111', 'total': '50,00'}.items():
            pg.fill('#' + k, v)
        pg.click('#save'); pg.wait_for_timeout(800)
        sonuc('v0.1: 2 fiş kaydedildi', '2 fiş' in pg.inner_text('#stats'))

        # ---------------------------------------------------------------- 2) yeni sürüme geç (aynı adres, aynı cihaz verisi)
        kopyala(KOK)
        pg.remove_listener('dialog', kabul)
        hatalar.clear()  # v0.1 aşamasındaki hatalar bu sürüme ait değil
        pg.goto(URL); pg.wait_for_timeout(1500)
        metin = pg.inner_text('#bantlar')
        sonuc('v0.1 verisi otomatik aktarıldı', "v0.1'den 2 fiş aktarıldı" in metin, metin.strip()[:120])
        pg.click('.alt-menu [data-ekran=fisler]')
        liste = pg.inner_text('#fisListesi')
        sonuc('Aktarılan fişler listede, geçersiz VKN\'li fiş "Kontrol"de', 'Örnek Gıda' in liste and 'Hatalı VKN Ltd' in liste and 'Kontrol' in liste)
        sonuc('Mükellef serbest metinden mükellef kaydına dönüştü', 'Eski Müşteri A.Ş.' in pg.inner_html('#aktifMukellef'))

        # ---------------------------------------------------------------- 3) yeni mükellef + hesap kodları
        pg.click('.alt-menu [data-ekran=mukellef]')
        pg.click('#btnYeniMukellef')
        F = '#mukellefFormu '
        for k, v in {'name': 'Yeni Mükellef Ltd. Şti.', 'vkn': '1234567890', 'gider': '770.01', 'kasa': '100.01', 'kart': '102.01', 'kdv': '191.01', 'kdv20': '191.20'}.items():
            pg.fill(F + f'[name={k}]', v)
        pg.click(F + 'button[type=submit]'); pg.wait_for_timeout(400)
        pg.click('#btnYeniMukellef'); pg.fill(F + '[name=name]', 'yeni mükellef ltd. şti.'); pg.click(F + 'button[type=submit]'); pg.wait_for_timeout(300)
        sonuc('Aynı ünvanla ikinci mükellef engellendi', 'zaten kayıtlı' in pg.inner_text('#bildirim'))
        pg.click('#mukellefSayfa [data-kapat]')
        sec = pg.eval_on_selector('#aktifMukellef', "s => [...s.options].find(o => o.text.startsWith('Yeni Mükellef')).value")
        pg.select_option('#aktifMukellef', sec); pg.wait_for_timeout(300)

        # ---------------------------------------------------------------- 4) galeriden toplu seçim + yerel OCR + kalıcı sıra
        pg.click('.alt-menu [data-ekran=ekle]')
        dosyalar = [os.path.join(FIS, f) for f in ('a_market.jpg', 'b_kafe.jpg', 'c_egik.jpg')]
        pg.set_input_files('#galeri', dosyalar + [dosyalar[0]])
        bekle(pg, "() => document.querySelectorAll('#kuyruk li').length >= 3", 30)
        pg.wait_for_timeout(300)
        # Okuma sürerken sayfayı yenile: bekleyen fişler kaybolmamalı
        pg.reload(); pg.wait_for_timeout(1200)
        ham = kayitlar(pg)
        yeni = [r for r in ham if (r.get('d') or {}).get('source') == 'ocr']
        sonuc('Sayfa yenilense de seçilen 3 fiş kayıtlı (mükerrer fotoğraf atlandı)', len(yeni) == 3, f'{len(yeni)} kayıt')
        pg.click('.alt-menu [data-ekran=ekle]')
        t0 = time.time()
        bekle(pg, """() => { const l = [...document.querySelectorAll('#kuyruk .rozet-d')].map(x => x.textContent);
            return l.length >= 3 && !l.some(t => t === 'Sırada' || t === 'Okunuyor'); }""", 240)
        sure = time.time() - t0
        pg.screenshot(path=os.path.join(INDIR, '01_kuyruk.png'))
        ham = {r['d']['fileName']: r['d'] for r in kayitlar(pg) if r.get('d', {}).get('source') == 'ocr'}
        sonuc('Yerel OCR 3 fişi sırayla okudu (CDN yok)', all(r['status'] in ('kontrol', 'onaylandi') for r in ham.values()), f'{sure:.1f} sn')
        a, b, c = ham['a_market.jpg']['fis'], ham['b_kafe.jpg']['fis'], ham['c_egik.jpg']['fis']
        print('   OCR a:', json.dumps(a, ensure_ascii=False))
        print('   OCR b:', json.dumps(b, ensure_ascii=False))
        print('   OCR c:', json.dumps(c, ensure_ascii=False))
        sonuc('Fiş A: satıcı, VKN, tarih, no, toplam, KDV doğru',
              (a['merchant'], a['vkn'], a['date'], a['receiptNo'], a['totalCents'], a['vatCents']) == ('ÖRNEK GIDA SAN. TİC. LTD. ŞTİ.', '1234567890', '2026-12-05', '42', 13000, 2010))
        sonuc('Fiş B: karşılama satırı atlandı, TCKN, %10 KDV, kart', (b['merchant'], b['vkn'], b['totalCents'], b['vatCents'], b['payment']) == ('KAFE LTD ŞTİ', '10000000146', 5500, 500, 'kart')
              and b['vatLines'] == [{'rate': 10, 'baseCents': 5000, 'vatCents': 500}])
        sonuc('Fiş C (eğik, bulanık): toplam ve KDV doğru', (c['totalCents'], c['vatCents']) == (120000, 20000))

        # ---------------------------------------------------------------- 5) düzeltme ve onay
        pg.click('.alt-menu [data-ekran=fisler]'); pg.wait_for_timeout(300)
        pg.click('.fis:has-text("KAFE")'); pg.wait_for_timeout(600)
        pg.screenshot(path=os.path.join(INDIR, '02_detay.png'))
        sonuc('Detayda fotoğraf görünüyor', pg.eval_on_selector('#detayGorsel', 'i => i.naturalWidth > 0'))
        pg.fill('#fisFormu [name=vkn]', '10000000147')
        sonuc('Geçersiz TCKN anında işaretlendi', 'geçersiz' in pg.inner_text('#vknIsaret') and 'TCKN geçersiz' in pg.inner_text('#detayUyari'))
        pg.fill('#fisFormu [name=vkn]', '10000000146')
        pg.click('#btnOnayla'); pg.wait_for_timeout(600)
        pg.click('#detay [data-kapat]') if not pg.is_hidden('#detay') else None
        pg.wait_for_timeout(300)
        for ad in ('ÖRNEK GIDA SAN', 'AKARYAKIT'):
            pg.click(f'.fis:has-text("{ad}")'); pg.wait_for_timeout(500)
            if 'AKARYAKIT' in ad:
                pg.click('#btnKdvTek'); pg.wait_for_timeout(200)
            pg.click('#btnOnayla'); pg.wait_for_timeout(600)
            if not pg.is_hidden('#dialog'):
                print('   onay diyaloğu:', pg.inner_text('#dialogMesaj')[:200]); diyalog(pg, evet=False)
            if not pg.is_hidden('#detay'):
                pg.click('#detay [data-kapat]')
            pg.wait_for_timeout(300)
        pg.click('#durumFiltre [data-durum=onaylandi]'); pg.wait_for_timeout(300)
        onayli = pg.locator('#fisListesi .fis').count()
        sonuc('3 yeni fiş onaylandı', onayli == 3, f'{onayli} onaylı')
        pg.click('#durumFiltre [data-durum=""]')
        pg.screenshot(path=os.path.join(INDIR, '03_liste.png'))

        # ---------------------------------------------------------------- 6) Excel / LUCA kapısı / LUCA
        pg.click('#btnAktar'); pg.wait_for_timeout(300)
        sonuc('LUCA, şablon onaylanmadan kapalı', pg.is_disabled('#btnLuca'), pg.inner_text('#lucaKapi'))
        with pg.expect_download() as dl:
            pg.click('#btnExcel')
        dl.value.save_as(os.path.join(INDIR, 'fisler.xlsx'))
        with pg.expect_download() as dl:
            pg.click('#btnCsv')
        dl.value.save_as(os.path.join(INDIR, 'fisler.csv'))
        pg.click('#aktarSayfa [data-kapat]')
        pg.click('.alt-menu [data-ekran=ayarlar]'); pg.click('#btnLucaSablon'); pg.wait_for_timeout(300)
        pg.set_input_files('#sablonDosya', os.path.join(KOK, 'tests', 'fixtures', 'sentetik-sablon.xlsx')); pg.wait_for_timeout(800)
        sonuc('LUCA şablon dosyasından 11 sütun okundu', pg.locator('#eslesme .esle').count() == 11)
        pg.click('#btnSablonKaydet'); pg.wait_for_timeout(300)
        pg.click('#btnSablonOnayla'); pg.wait_for_timeout(200)
        sonuc('İşaretlemeden onay verilmiyor', 'test aktarımını' in pg.inner_text('#bildirim'))
        pg.check('#sablonOnayKutu'); pg.fill('#sablonOnayNot', 'E2E test onayı'); pg.click('#btnSablonOnayla'); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(INDIR, '04_luca.png'))
        pg.click('#lucaSayfa [data-kapat]')
        pg.click('.alt-menu [data-ekran=fisler]'); pg.click('#btnAktar'); pg.wait_for_timeout(300)
        with pg.expect_download() as dl:
            pg.click('#btnLuca')
        dl.value.save_as(os.path.join(INDIR, 'luca.xlsx'))
        pg.wait_for_timeout(300)
        print('   LUCA raporu:', pg.inner_text('#lucaRapor').replace('\n', ' | '))
        diyalog(pg)
        pg.click('#aktarSayfa [data-kapat]')

        # ---------------------------------------------------------------- 7) şifreleme
        pg.click('.alt-menu [data-ekran=ayarlar]'); pg.wait_for_timeout(300)
        pg.click('#btnSifreAc')
        diyalog(pg, {'p1': 'kisa', 'p2': 'kisa'})
        pg.wait_for_timeout(300)
        sonuc('Zayıf parola reddedildi', '8 karakter' in pg.inner_text('#dialogHata'), pg.inner_text('#dialogHata'))
        pg.fill('#dialogAlanlar [name=p1]', 'Muhasebe2026'); pg.fill('#dialogAlanlar [name=p2]', 'Muhasebe2026'); pg.click('#dialogEvet')
        pg.wait_for_selector('#dialog:not([hidden])', timeout=60000)  # v0.1 verisini sil sorusu
        diyalog(pg)
        bekle(pg, "() => document.querySelector('#guvenlikDurum').textContent.includes('açık')", 60)
        ham = json.dumps(kayitlar(pg), ensure_ascii=False)
        sonuc('Veritabanında düz metin kalmadı', all(s not in ham for s in ('KAFE', 'Örnek Gıda', '1234567890', 'ÖRNEK')))
        foto_sifreli = pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('alpello-v2'); q.onsuccess = () => {
          const g = q.result.transaction('fotolar').objectStore('fotolar').getAll(); g.onsuccess = () => r(g.result.every(f => !(f.full instanceof Blob))); }; })""")
        sonuc('Fotoğraflar şifreli', foto_sifreli)
        v01 = pg.evaluate("() => indexedDB.databases ? indexedDB.databases().then(l => l.map(d => d.name)) : []")
        sonuc('Şifresiz v0.1 veritabanı silindi', 'alpello-mobile-v1' not in v01, str(v01))
        pg.reload(); pg.wait_for_timeout(800)
        sonuc('Yeniden açılışta kilit ekranı', not pg.is_hidden('#kilit'))
        pg.fill('#kilitParola', 'yanlis12345'); pg.click('#kilitFormu button'); pg.wait_for_timeout(2500)
        sonuc('Yanlış parola reddedildi', 'yanlış' in pg.inner_text('#kilitHata'))
        pg.fill('#kilitParola', 'Muhasebe2026'); pg.click('#kilitFormu button'); pg.wait_for_selector('#kilit', state='hidden', timeout=20000)
        pg.click('.alt-menu [data-ekran=fisler]'); pg.select_option('#aktifMukellef', ''); pg.wait_for_timeout(500)
        sonuc('Kilit açılınca 5 fiş görünüyor', pg.locator('#fisListesi .fis').count() == 5)

        # ---------------------------------------------------------------- 8) şifreli yedek ve başka cihaza geri yükleme
        pg.click('.alt-menu [data-ekran=ayarlar]'); pg.click('#btnYedekAl')
        with pg.expect_download() as dl:
            diyalog(pg, {'p1': 'YedekParola1', 'p2': 'YedekParola1'})
        yedek = os.path.join(INDIR, dl.value.suggested_filename); dl.value.save_as(yedek)
        sonuc('Yedek dosyası oluştu', yedek.endswith('.alpbak') and os.path.getsize(yedek) > 50000, f'{os.path.getsize(yedek)} bayt')
        ctx2 = tarayici.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        pg2 = ctx2.new_page(); pg2.on('pageerror', lambda e: hatalar.append('[2] ' + str(e)))
        pg2.goto(URL); pg2.wait_for_timeout(800)
        pg2.click('.alt-menu [data-ekran=ayarlar]')
        pg2.set_input_files('#yedekDosya', yedek)
        diyalog(pg2, {'p': 'YanlisParola1'}); pg2.wait_for_timeout(3000)
        sonuc('Yedek: yanlış parola reddedildi', 'parolası yanlış' in pg2.inner_text('#dialogMesaj')); diyalog(pg2)
        pg2.set_input_files('#yedekDosya', yedek)
        diyalog(pg2, {'p': 'YedekParola1'}); pg2.wait_for_timeout(4000)
        msg = pg2.inner_text('#dialogMesaj'); diyalog(pg2)
        sonuc('Yedek yeni cihaza yüklendi (5 fiş, fotoğraflar tam)', '5 fiş (5 yeni)' in msg and 'bulunamadı' not in msg, msg.replace('\n', ' '))
        pg2.click('.alt-menu [data-ekran=fisler]'); pg2.wait_for_timeout(300)
        pg2.click('.fis:has-text("KAFE")'); pg2.wait_for_timeout(800)
        sonuc('Geri yüklenen fişin fotoğrafı açılıyor', pg2.eval_on_selector('#detayGorsel', 'i => i.naturalWidth > 0'))

        sonuc('Konsolda hata yok', not hatalar, '; '.join(hatalar)[:300])
        tarayici.close()
finally:
    srv.terminate()
    print('ÇIKTI KLASÖRÜ:', INDIR)
    gecen = sum(1 for _, ok in SONUC if ok)
    print(f'SONUÇ: {gecen}/{len(SONUC)} geçti')
