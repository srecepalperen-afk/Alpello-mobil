"""Run from root with python tests/photo_e2e.py CHROME SINGLE_PHOTO MULTI_PHOTO"""
import os,sys,time,tempfile,subprocess,json
from playwright.sync_api import sync_playwright
import openpyxl
def wait(page,cond,timeout=15000):
    end=time.monotonic()+timeout/1000
    while time.monotonic()<end:
        if page.evaluate(cond): return
        page.wait_for_timeout(250)
    raise TimeoutError(cond)
chrome,single,multi=sys.argv[1:]
srv=subprocess.Popen([sys.executable,'yerel.py'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(.5)
try:
    assert srv.poll() is None
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        b=pw.chromium.launch(executable_path=chrome)
        p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,accept_downloads=True)
        p.set_default_timeout(12000)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto('http://127.0.0.1:8765/')
        p.click('#btnYeniMukellef')
        p.fill('#mukellefFormu input[name=name]','Test')
        p.locator('#mukellefFormu').evaluate('(f)=>f.requestSubmit()')
        p.wait_for_timeout(350)
        p.click('[data-ekran=ekle]')
        p.select_option('#motor','ocr')
        p.set_input_files('#galeri',[single,multi,single])
        wait(p,"""()=> document.querySelectorAll('#seriTablo tr').length>2 &&
          document.querySelector('#rozet').hidden""",timeout=360000)
        print('Finished reading',flush=True)
        records=p.evaluate("""() => new Promise(r => {const q=indexedDB.open('alpello-v2');q.onsuccess=()=>{
        const g=q.result.transaction('kayitlar').objectStore('kayitlar').getAll();
        g.onsuccess=()=>r(g.result.map(x=>x.d));};})""")
        one=[r for r in records if r['fileName']==os.path.basename(single)]
        assert len(one)==1
        print('Regions',len(records),'approved',sum(r['status']=='onaylandi' for r in records),'review',sum(r['status']=='kontrol' for r in records),'unread',sum(r['status']=='okunamadi' for r in records),flush=True)
        print('Single receipt cents',one[0]['fis']['totalCents'],one[0]['fis']['vatCents'],flush=True)
        if os.environ.get('ALPELLO_TRUTH'):
            with open(os.environ['ALPELLO_TRUTH'],encoding='utf8') as stream:
                truth=json.load(stream)
            actual=one+sorted([r for r in records if r not in one],key=lambda r:r['cokluFoto']['sira'])
            assert len(truth)==len(actual)
            for field in ('totalCents','vatCents','date','receiptNo','vkn'):
                checked=[(r,ref) for r,ref in zip(actual,truth) if ref and field in ref]
                wrong=[i for i,(r,ref) in enumerate(checked) if r['fis'].get(field)!=ref[field]]
                unsafe=sum(checked[i][0]['status']=='onaylandi' for i in wrong)
                print(field,len(checked)-len(wrong),'/',len(checked),'wrong approved',unsafe,flush=True)
        p.click('[data-seri-id="'+one[0]['id']+'"]')
        wait(p,'()=>document.querySelector("#detayGorsel").naturalWidth>0')
        assert p.locator('#detayGorsel').bounding_box()['x'] < p.locator('#fisFormu').bounding_box()['x']
        p.click('#detay [data-kapat]')
        p.click('#btnSeriAktar')
        p.uncheck('#aktarFormu [name=sadeceOnayli]')
        with p.expect_download() as d:
            p.click('#btnExcel')
        path=os.path.join(tmp,'check.xlsx')
        d.value.save_as(path)
        rows=list(openpyxl.load_workbook(path,read_only=True).worksheets[0].values)
        assert len(rows)-1==sum(r['status'] in ['kontrol','onaylandi'] for r in records)
        print('Excel rows',len(rows)-1,'JS errors',len(errors),flush=True)
        assert not errors,errors
        b.close()
finally:
    srv.terminate()
    srv.wait()
