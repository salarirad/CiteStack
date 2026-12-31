import faulthandler;faulthandler.dump_traceback_later(170,exit=True)
import json,os,shutil,subprocess,sys,time,urllib.request
from playwright.sync_api import sync_playwright
W=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));X='/tmp/citestack-ext';shutil.rmtree(X,ignore_errors=True);shutil.copytree(W+'/extension',X)
m=json.load(open(X+'/manifest.json'));m['host_permissions'].append('http://127.0.0.1:8124/*');json.dump(m,open(X+'/manifest.json','w'))
srv=subprocess.Popen(['node',W+'/tests/server.js'],env={**os.environ,'DOC':sys.argv[1]});time.sleep(.6)
def api(p,b=''): return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request('http://127.0.0.1:8124'+p,data=b.encode() if b else None)).read().decode()
PAGE='''<!doctype html><html><head><title>Doc</title><style>body{margin:0;font:14px Arial;background:#f8fafd}#docs-menubar{padding:34px 0 6px 50px;background:#f8fafd}.menu-button{display:inline-block;padding:3px 8px}.kix-appview-editor{height:640px;overflow:auto}.pg{width:720px;margin:12px auto;background:#fff;height:900px;padding:80px;box-sizing:border-box;font:16px/1.7 "Times New Roman"}.goog-menu{position:absolute;background:#fff;box-shadow:0 2px 6px #999;padding:6px 0;width:230px}.goog-menuitem{padding:6px 16px}</style></head><body>
<div id="docs-menubar" role="menubar"><div id="docs-file-menu" class="menu-button goog-control">File</div><div class="menu-button">Edit</div><div class="menu-button">Tools</div><div id="docs-extensions-menu" class="menu-button goog-control" aria-expanded="false">Extensions</div><div id="docs-help-menu" class="menu-button goog-control">Help</div></div>
<div class="kix-appview-editor"><div class="pg">People differ across cultures <span class="kix-cursor" style="position:absolute"><span class="kix-cursor-caret" style="display:inline-block;width:2px;height:22px;background:#000"></span><span class="kix-cursor-name"></span></span>. And more text here.</div></div>
<iframe class="docs-texteventtarget-iframe" style="position:absolute;top:-1000px;width:10px;height:10px"></iframe>
<script>const f=document.querySelector('iframe');f.contentDocument.body.innerHTML='<div contenteditable="true"></div>';window.pastes=[];window.block=false;
f.contentDocument.addEventListener('paste',e=>{if(!e.docs_plus_||window.block)return;e.preventDefault();const d=document.createElement('div');d.innerHTML=e.clipboardData.getData('text/html');const a=d.querySelector('a');pastes.push(a.textContent);mockPaste(JSON.stringify({url:a.getAttribute('href'),text:a.textContent}))});
const x=document.getElementById('docs-extensions-menu');let mn;x.addEventListener('mousedown',e=>{e.stopPropagation();if(mn){shut();return}mn=document.createElement('div');mn.className='goog-menu goog-menu-vertical';mn.innerHTML='<div class="goog-menuitem">Add-ons</div><div class="goog-menuitem">Apps Script</div>';const r=x.getBoundingClientRect();mn.style.left=r.left+'px';mn.style.top=r.bottom+'px';document.body.append(mn);x.classList.add('goog-control-open')});function shut(){mn&&mn.remove();mn=null;x.classList.remove('goog-control-open')}document.addEventListener('mousedown',e=>{if(mn&&!mn.contains(e.target))shut()});</script></body></html>'''
ok=bad=0
def chk(n,c,info=''):
    global ok,bad
    if c: ok+=1
    else: bad+=1
    print(('PASS ' if c else 'FAIL ')+n,'' if c else info)
try:
  p=sync_playwright().start()
  if 1:
    args=[f'--disable-extensions-except={X}',f'--load-extension={X}']
    c=p.chromium.launch_persistent_context('/tmp/citestack-profile%d'%time.time(),channel='chromium',headless=True,args=args,viewport={'width':1200,'height':760},**({'proxy':{'server':os.environ['HTTPS_PROXY'],'bypass':'127.0.0.1'}} if os.environ.get('HTTPS_PROXY') else {}),ignore_https_errors=False)
    sw=c.service_workers[0] if c.service_workers else c.wait_for_event('serviceworker')
    eid=sw.url.split('/')[2];time.sleep(2)
    c.route('https://docs.google.com/**',lambda r:r.fulfill(body=PAGE,content_type='text/html',headers={'content-security-policy':"object-src 'none'; frame-ancestors 'self'"}))
    import hashlib;os.makedirs('/tmp/citestack-crossref',exist_ok=True);fromnet=[0]
    def cr(r):
        f='/tmp/citestack-crossref/'+hashlib.md5(r.request.url.encode()).hexdigest()
        for k in range(6):
            if os.path.exists(f): break
            x=subprocess.run(['curl','-s','-w','\n%{http_code}',r.request.url],capture_output=True,text=True).stdout.rsplit('\n',1)
            if x[1]=='200': open(f,'w').write(x[0]);fromnet[0]+=1
            else: time.sleep(3)
        r.fulfill(body=open(f).read(),content_type='application/json',headers={'access-control-allow-origin':'*'}) if os.path.exists(f) else r.abort()
    c.route('https://api.crossref.org/**',cr)
    c.route('https://citation.doi.org/**',lambda r:r.fulfill(status=404,body='x'));c.route('https://doi.org/**',lambda r:r.fulfill(status=404,body='x'))
    pg=c.new_page();errs=[];pg.expose_function('mockPaste',lambda b:api('/paste',b))
    pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.goto('https://docs.google.com/document/u/1/d/DOC123/edit?tab=t.0');pg.wait_for_selector('#citebox-menu')
    P=lambda:(pg.wait_for_timeout(200),pg.frame_locator('#citebox-panel iframe' if pg.locator('#citebox-panel').count() else '#citebox-drawer iframe'))[1]
    key=lambda:(pg.evaluate("document.querySelector('iframe.docs-texteventtarget-iframe').contentDocument.querySelector('div').focus()"),pg.keyboard.press('Control+Alt+KeyP'))
    o=c.new_page();o.goto(f'chrome-extension://{eid}/options.html');o.evaluate("chrome.storage.local.set({scriptUrl:'http://127.0.0.1:8124/exec',scriptKey:'k'.repeat(48)})");pg.bring_to_front()
    def menu(t): pg.locator('#citebox-menu').click();pg.locator('.citebox-drop .citebox-item',has_text=t).click()
    def done(): P().get_by_role('heading',name='Done').wait_for(timeout=40000);return P().locator('body').inner_text()
    def style(q): P().locator('input').first.fill(q);pg.wait_for_timeout(600);pg.keyboard.press('Enter');return done()
    key=lambda:(pg.evaluate("document.querySelector('iframe.docs-texteventtarget-iframe').contentDocument.querySelector('div').focus()"),pg.keyboard.press('Control+Alt+KeyP'))
    btn=lambda n,**k:P().get_by_role('button',name=n,**k)
    text=lambda:P().locator('body').inner_text()
    import urllib.request as U
    def cites(): return json.loads(api('/exec',json.dumps({'action':'read','key':'k'*48,'docId':'x','tab':''})))['cites']
    ex=lambda:P().locator('.ways .ex').all_inner_texts()
    pg.evaluate("""()=>{const pgx=document.querySelector('.pg');let b;document.addEventListener('mousedown',()=>{const o=b;setTimeout(()=>o&&o.remove(),60)},true);pgx.addEventListener('click',e=>{if(!window.nextUrl)return;setTimeout(()=>{b=document.createElement('div');b.className='docs-linkbubble-bubble';b.style.cssText='position:fixed;background:#fff;border:1px solid #ccc;padding:8px;left:'+(e.clientX-20)+'px;top:'+(e.clientY+14)+'px';const a=document.createElement('a');a.href=window.wrap?'https://www.google.com/url?q='+encodeURIComponent(nextUrl)+'&sa=D':nextUrl;a.textContent='doi.org';b.append(a);document.body.append(b)},120)})}""")
    # The pause matters: automation loses a mouse event aimed at a frame that is just being removed.
    def click(url,wrap=False): pg.wait_for_timeout(400);pg.evaluate("([u,w])=>{window.nextUrl=u;window.wrap=w}",[url,wrap]);pg.mouse.click(500,300);pg.wait_for_timeout(900)
    # --- on insert
    key();P().locator('input').first.wait_for();pg.wait_for_timeout(300);pg.keyboard.type('rad ginges 2018 nationality');P().locator('.row',has_text='Folk theories of nationality').first.wait_for(timeout=20000);pg.wait_for_timeout(400);pg.screenshot(path='/tmp/m1.png')
    pg.keyboard.press('Shift+Enter');P().locator('.set').wait_for();pg.wait_for_timeout(300);e=ex();print(e);pg.screenshot(path='/tmp/m2.png')
    chk('previews use the real paper',e==['(Rad & Ginges, 2018)','Rad and Ginges (2018)','(2018)','Rad and Ginges','(Rad & Ginges, 2018)'],e)
    f=[x for x in pg.frames if 'panel.html' in x.url][0];w=f.evaluate("[document.documentElement.scrollHeight,innerHeight,document.querySelector('.opts').scrollHeight,document.querySelector('.opts').clientHeight]");chk('card fits without scrolling',w[0]<=w[1] and w[2]<=w[3]+1,w)
    P().get_by_label('Kind of place').select_option('chapter');P().get_by_label('Page',exact=True).fill('3');P().get_by_label('Author in the sentence').check();chk('live reading','Rad and Ginges (2018, chapter 3)' in P().locator('.now').inner_text(),P().locator('.now').inner_text())
    P().get_by_label('Page',exact=True).press('Enter');pg.wait_for_function('pastes.length==1');chk('inserted as chosen',pg.evaluate('pastes[0]')=='Rad and Ginges (2018, chapter 3)',pg.evaluate('pastes'))
    # list-only paper
    api('/at',json.dumps({'p':'fnp','i':0}));key();P().locator('input').first.wait_for();pg.wait_for_timeout(300);chk('papers in this Doc come first',P().locator('.sec').first.inner_text()=='In this Doc');pg.keyboard.insert_text('10.1177/01461672211070385');P().locator('.row',has_text='Temporary').wait_for(timeout=15000);pg.wait_for_timeout(200);pg.keyboard.press('Shift+Enter');P().get_by_label('No citation, in the reference list only').check();P().get_by_role('button',name='Insert',exact=True).click();pg.wait_for_function('pastes.length==2');chk('list-only marker is visible until formatted',pg.evaluate('pastes[1]')=='[In reference list only: Rad et al., 2023]',pg.evaluate('pastes'))
    pg.wait_for_timeout(300)
    # --- click an unformatted citation: only its words change
    u=[c for c in cites() if 'chapter 3' in c['text']][0]['url'];before=api('/dump');click(u)
    P().locator('.about').wait_for();pg.screenshot(path='/tmp/m3.png');t=P().locator('body').inner_text();chk('card opens on click','Folk theories of nationality' in t and P().get_by_label('Author in the sentence').is_checked() and P().get_by_label('Kind of place').input_value()=='chapter' and P().get_by_label('Page',exact=True).input_value()=='3',t)
    chk('typing stays in the Doc',pg.evaluate("document.activeElement.tagName")!='IFRAME' or 'panel' not in pg.evaluate("document.activeElement.src||''"))
    P().get_by_label('Page',exact=True).fill('');P().get_by_label('Year only').check();P().get_by_role('button',name='Save',exact=True).click();pg.wait_for_function("!document.querySelector('#citebox-panel')");d=api('/dump');chk('saved without formatting the rest',' (2018)' in d and '[In reference list only' in d and '# References' not in d,d)
    # --- format, APA then Nature
    menu('Format');done();P().get_by_role('button',name='Close',exact=True).last.click();d=api('/dump');print(d);chk('list-only paper: in list, not in text','Temporary' in d and 'In reference list only' not in d and 'Rad et al., 2023' not in d and '\u200b' in d,d)
    def setto(label,fill=None,wrap=False):
        u=[c for c in cites() if c['text']!='\u200b'][0]['url'];click(u,wrap);P().locator('.about').wait_for()
        if label: P().get_by_label(label).check()
        if fill is not None: P().get_by_label('Own text').fill(fill)
        P().get_by_role('button',name='Save',exact=True).click();pg.wait_for_function("!document.querySelector('#citebox-panel')",timeout=20000);return api('/dump')
    d=setto('Author only',wrap=True);chk('author only (Google-wrapped link)','cultures Rad and Ginges. And' in d,d)
    d=setto('The style’s usual form');chk('usual form','(Rad & Ginges, 2018)' in d,d)
    menu('Citation style');P().locator('input').first.wait_for();style=lambda q:(P().locator('input').first.fill(q),pg.wait_for_timeout(600),pg.keyboard.press('Enter'),done(),P().get_by_role('button',name='Close',exact=True).last.click());style('proceedings of the national academy of sciences of the united');d=api('/dump');chk('numbers','cultures (1).' in d and 'Temporary' in d,d)
    d=setto('even in numbered styles');chk('author and year in a numbered style','(Rad & Ginges, 2018)' in d and '1.\t' in d,d)
    d=setto('Author in the sentence');chk('author plus number','Rad and Ginges (1)' in d,d)
    d=setto('The style’s usual form','(see the 2018 study)');chk('own text','(see the 2018 study)' in d and 'Folk theories' in d,d)
    menu('Citation style');P().locator('input').first.wait_for();style('nature');chk('own text survives a style change','(see the 2018 study)' in api('/dump'),api('/dump'))
    d=setto(None,'');chk('own text removed again','^1' in d and 'see the' not in d,d)
    # bring the list-only paper back into the text
    menu('Edit citations');P().locator('.row',has_text='In reference list only').click();P().get_by_label('The style’s usual form').check();P().get_by_role('button',name='Save',exact=True).click();P().get_by_role('heading',name='Done').wait_for(timeout=20000);d=api('/dump');chk('list-only paper back in the text','\u200b' not in d and '^1' in d and '2' in d,d)
    P().get_by_label('Close sidebar').click() if P().get_by_label('Close sidebar').count() else P().locator('.x').click();pg.wait_for_timeout(200)
    # copies, typing, ordinary links, switched off
    u=cites()[0]['url'];api('/at',json.dumps({'p':'cell','i':0}));api('/paste',json.dumps({'url':u,'text':'1'}));click(u);P().get_by_label('Page',exact=True).fill('5');P().get_by_role('button',name='Save',exact=True).click();P().get_by_text('There are copies').wait_for();chk('copied citation: asks to format first',True);P().get_by_role('button',name='Format citations').click();done();P().get_by_role('button',name='Close',exact=True).last.click()
    u=cites()[0]['url'];click(u);P().locator('.about').wait_for();pg.evaluate("document.querySelector('iframe.docs-texteventtarget-iframe').contentDocument.querySelector('div').focus()");pg.keyboard.press('a');pg.wait_for_timeout(200);chk('typing closes the card',pg.locator('#citebox-panel').count()==0)
    click('https://example.org/page');chk('ordinary links are left alone',pg.locator('#citebox-panel').count()==0)
    o.locator('#card').uncheck();pg.wait_for_timeout(200);click(u);chk('can be switched off',pg.locator('#citebox-panel').count()==0);o.locator('#card').check()
    menu('Open sidebar');pg.wait_for_timeout(1500);P().get_by_role('button',name='More').click();P().get_by_role('menuitem',name='Edit citations').click();P().locator('.row').first.click();P().locator('.set').wait_for();pg.wait_for_timeout(200);pg.screenshot(path='/tmp/m4.png');chk('options in the drawer too',True)
    print('errors',[e for e in errs if '404' not in e][:5]);c.close()
except Exception as ex:
    print('EXC',str(ex)[:300]);
    try: pg.screenshot(path='/tmp/fail.png');print(P().locator('body').inner_text(timeout=2000))
    except Exception as e2: print('nopanel')
    raise
finally:
  srv.kill();print(ok,'passed',bad,'failed')
