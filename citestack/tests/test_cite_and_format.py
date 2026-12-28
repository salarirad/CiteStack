import faulthandler;faulthandler.dump_traceback_later(170,exit=True)
import json,os,shutil,subprocess,sys,time,urllib.request
from playwright.sync_api import sync_playwright
W=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));X='/tmp/citestack-ext';shutil.rmtree(X,ignore_errors=True);shutil.copytree(W+'/extension',X)
m=json.load(open(X+'/manifest.json'));m['host_permissions'].append('http://127.0.0.1:8124/*');json.dump(m,open(X+'/manifest.json','w'))
srv=subprocess.Popen(['node',W+'/tests/server.js']);time.sleep(.6)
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
    chk('both menus say CiteStack',pg.locator('#citebox-menu').inner_text()=='CiteStack');chk('menu sits after Extensions',pg.evaluate("document.getElementById('docs-extensions-menu').nextElementSibling.id")=='citebox-menu')
    key();P().locator('input').first.wait_for();pg.wait_for_timeout(300)
    cur=pg.locator('.kix-cursor-caret').bounding_box();bx=pg.locator('#citebox-panel').bounding_box()
    chk('box opens at the cursor',abs(bx['x']-cur['x'])<30 and 0<bx['y']-(cur['y']+cur['height'])<20,(cur,bx))
    pg.keyboard.type('rad ginges 2018 nationality');P().locator('.row').first.wait_for(timeout=20000);pg.wait_for_timeout(300)
    chk('live keyword search','Folk theories of nationality' in P().locator('.row').first.inner_text(),P().locator('body').inner_text())
    pg.screenshot(path='/tmp/s1.png')
    pg.keyboard.press('Enter');pg.wait_for_timeout(500)
    chk('inserted at cursor, box closed',pg.evaluate('pastes')==['(Rad & Ginges, 2018)'] and pg.locator('#citebox-panel').count()==0,pg.evaluate('pastes'))
    chk('focus back in the Doc',pg.evaluate("document.activeElement.className")=='docs-texteventtarget-iframe')
    chk('in right place','cultures (Rad & Ginges, 2018)«blue». And' in api('/dump'),api('/dump'))
    pg.evaluate("window.leak=0;f.contentDocument.addEventListener('keydown',e=>{if(e.key==='Enter')leak++})")
    # DOI + immediate Enter, in a footnote
    api('/at',json.dumps({'p':'fnp','i':14}));key();P().locator('input').first.wait_for();pg.wait_for_timeout(200)
    pg.keyboard.insert_text('https://doi.org/10.1073/pnas.1721165115');pg.keyboard.press('Enter');pg.wait_for_function('pastes.length==2',timeout=15000)
    chk('paste DOI and press Enter at once',pg.evaluate('pastes[1]')=='(Rad et al., 2018)',pg.evaluate('pastes'));pg.wait_for_timeout(300)
    # group with page and prefix, in a table cell
    api('/at',json.dumps({'p':'cell','i':9}));key();P().locator('input').first.wait_for();pg.wait_for_timeout(200)
    pg.keyboard.insert_text('10.1177/01461672211070385');P().locator('.row').first.wait_for();pg.wait_for_timeout(1200);pg.keyboard.press('Shift+Enter');P().locator('.chip').wait_for()
    P().get_by_label('Page',exact=True).fill('420');P().get_by_label('Words before').fill('see');
    P().locator('input').first.click();pg.keyboard.insert_text('10.1016/j.cresp.2023.100152');pg.wait_for_timeout(2000);pg.screenshot(path='/tmp/s2.png');pg.keyboard.press('Shift+Enter');pg.wait_for_timeout(300);pg.keyboard.press('Enter');pg.wait_for_function('pastes.length==3')
    chk('several papers with page',pg.evaluate('pastes[2]')=='(see Rad et al., 2023, p. 420; Rad, 2023)',pg.evaluate('pastes'));pg.wait_for_timeout(200)
    # menu: format without setup
    def menu(t): pg.locator('#citebox-menu').click();pg.locator('.citebox-drop .citebox-item',has_text=t).click()
    pg.locator('#citebox-menu').click();pg.screenshot(path='/tmp/s3.png');pg.locator('.citebox-drop .citebox-item',has_text='Format').click()
    P().get_by_text('One-time setup needed').wait_for();chk('asks for setup',True)
    o=c.new_page();o.goto(f'chrome-extension://{eid}/options.html');o.screenshot(path='/tmp/s4.png',full_page=True)
    o.locator('#url').fill('https://script.google.com/nope');o.locator('#save').click();chk('bad URL refused','look like' in o.locator('#state').inner_text())
    o.evaluate("chrome.storage.local.set({scriptUrl:'http://127.0.0.1:8124/exec',scriptKey:'wrong'})");pg.bring_to_front();pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    if pg.locator('#citebox-panel').count(): (P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    menu('Format');P().get_by_text('different keys').wait_for();chk('wrong key refused',True);(P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    o.evaluate("chrome.storage.local.set({scriptKey:'k'.repeat(48)})")
    def done():
        P().get_by_role('heading',name='Done').wait_for(timeout=40000);t=P().locator('body').inner_text();return t
    menu('Format');t=done();d=api('/dump');print(t,'\n---\n'+d);pg.screenshot(path='/tmp/s5.png')
    chk('APA text','cultures (Rad & Ginges, 2018). And' in d and '(Rad, 2023; see Rad et al., 2023, p. 420)' in d or '(see Rad et al., 2023, p. 420; Rad, 2023)' in d,d)
    chk('reference list added','# References\n>Rad, M. S. (2023)' in d and d.count('\n>')==4,d)
    d1=d;(P().get_by_label('Close').click(),pg.wait_for_timeout(120));menu('Format');done();chk('formatting twice changes nothing',api('/dump')==d1,api('/dump'));(P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # user types after last reference; change style
    api('/typed','x');menu('Citation style');P().locator('input').wait_for();P().locator('input').fill('proceedings of the national academy of sciences of the united');pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/s6.png');print('ROW',P().locator('.row').first.bounding_box(),pg.locator('#citebox-panel').bounding_box());pg.keyboard.press('Enter');t=done();d=api('/dump');print(t,'\n---\n'+d)
    chk('switch to PNAS, renumbered','cultures (1). And' in d and '{fn:Footnote text (2)}' in d and '(see 3, 4)' in d and '\n>1.\tM. S. Rad, J. Ginges' in d,d)
    chk('my own words in the list kept',d.count('MY OWN NOTE')==1,d);chk('no duplicate list',d.count('Folk theories of nationality')==1 and d.count('# References')==1,d)
    (P().get_by_label('Close').click(),pg.wait_for_timeout(120));menu('Citation style');P().locator('input').fill('nature');pg.wait_for_timeout(500);pg.keyboard.press('Enter');done();d=api('/dump');chk('Nature superscripts','^1' in d and '_Nat. Hum. Behav._' in d,d);(P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # new citation earlier in the doc -> renumber
    api('/edit',"const {Para,T}=G;const p=new Para([T('New first ')]);body.add(p,0);S.fnp=p;");api('/at',json.dumps({'p':'fnp','i':10}));key();P().locator('input').first.wait_for();pg.wait_for_timeout(400)
    chk('used-before papers offered',P().locator('.row').count()>=4)
    pg.keyboard.type('shafir');pg.wait_for_timeout(300);chk('used before first',P().locator('.sec').first.inner_text()=='In this Doc');pg.keyboard.press('Enter');pg.wait_for_timeout(500);menu('Format');done();d=api('/dump');chk('renumbered from the top','New first^1' in d and 'cultures^2' in d,d)
    (P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # fix a title
    menu('Citation style');P().locator('input').fill('apa style 7th edition');pg.wait_for_timeout(500);pg.keyboard.press('Enter');t=done();chk('flags Title Case','Title Case' in t,t)
    P().get_by_text('Check titles').wait_for();P().get_by_text('Check titles').click();P().locator('.row').first.wait_for();pg.screenshot(path='/tmp/s7.png');P().locator('.row').first.click();P().get_by_text('Change to sentence case').click();pg.screenshot(path='/tmp/s8.png');P().get_by_role('button',name='Save',exact=True).click();P().get_by_role('button',name='Save and format').click();t=done();d=api('/dump')
    chk('fixed title everywhere','Temporary self-deprivation can impair cognitive control: Evidence from the Ramadan fast' in d and 'Title Case' not in t,t+d)
    (P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # correction survives losing the cache
    o.evaluate("chrome.storage.local.get(null).then(a=>chrome.storage.local.remove(Object.keys(a).filter(k=>k.startsWith('ref:'))))");menu('Format');done();chk('correction lives in the Doc','impair cognitive control: Evidence from the Ramadan fast' in api('/dump'));(P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # edit a citation -> narrative
    menu('Edit citations');P().locator('.row').nth(1).wait_for();P().locator('.row').nth(1).click();P().get_by_label('Author in the sentence').wait_for();P().get_by_label('Author in the sentence').check();P().get_by_role('button',name='Save',exact=True).click();done();d=api('/dump');chk('edit to narrative','cultures Rad and Ginges (2018). And' in d,d);(P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # delete a citation -> ref leaves list
    api('/edit',"const t=S.mid.kids[0];t.c=t.c.filter(x=>!x.link)");menu('Format');done();d=api('/dump');chk('deleted citation leaves the list','Folk theories' not in d,d);(P().get_by_label('Close').click(),pg.wait_for_timeout(120))
    # Extensions menu
    pg.locator('#docs-extensions-menu').click();pg.wait_for_timeout(200);chk('item in Extensions menu',pg.locator('.goog-menu .citebox-ext').count()==1);pg.locator('.citebox-ext').hover();pg.locator('.citebox-drop').wait_for();pg.screenshot(path='/tmp/s9.png');pg.locator('.goog-menu .goog-menuitem').first.hover();chk('Extensions item says CiteStack',pg.locator('.citebox-ext span').inner_text()=='CiteStack');chk('submenu shuts on another item',pg.locator('.citebox-drop').count()==0);pg.locator('.citebox-ext').hover();pg.locator('.citebox-drop .citebox-item').first.click();P().locator('input').first.wait_for();chk('opens the box, menu shut',pg.locator('.goog-menu').count()==0)
    pg.keyboard.press('Escape');pg.wait_for_timeout(200)
    api('/edit',"for(const p of [...body.kids])if(p.kids.some&&p.kids.some(k=>k.c&&k.c.some(x=>x.link&&x.link.includes('#citelist='))))body.kids.splice(body.kids.indexOf(p),1);");api('/at',json.dumps({'p':'new','i':1}));menu('Put reference list here');pg.wait_for_timeout(500);menu('Format');done();d=api('/dump');chk('list goes where asked',d.split('\n')[1].startswith('>Rad') and '[Reference list]' not in d,d);(P().get_by_label('Close').click(),pg.wait_for_timeout(120));key();P().locator('input').first.wait_for();pg.wait_for_timeout(200)
    # by hand, and blocked paste
    P().get_by_text('Add by hand').click();P().get_by_label('Title').wait_for();P().get_by_label('Title').fill('An Unpublished Thing');P().get_by_label('Authors, one').fill('Doe, Jane\nWorld Bank');P().get_by_label('Year').fill('2020');P().get_by_role('button',name='Save',exact=True).click();P().locator('.chip').wait_for();pg.evaluate('window.block=true');P().get_by_role('button',name='Insert',exact=True).click();pg.locator('#citebox-toast').wait_for();chk('falls back to copy when Docs blocks the paste','copied' in pg.locator('#citebox-toast').inner_text());pg.evaluate('window.block=false')
    key();P().locator('.row').first.wait_for();pg.wait_for_timeout(200);pg.keyboard.down('Enter');
    for _ in range(8): pg.wait_for_timeout(60);pg.keyboard.down('Enter')
    pg.keyboard.up('Enter');pg.wait_for_timeout(400);chk('holding Enter adds no blank line, one citation',pg.evaluate('leak')==0 and pg.locator('#citebox-panel').count()==0,pg.evaluate('leak'))
    # bad DOI
    key();P().locator('input').first.wait_for();pg.wait_for_timeout(200);pg.keyboard.insert_text('10.1177/000notreal999');P().locator('.empty').wait_for(timeout=20000);print(P().locator('.empty').inner_text())
    print('page errors:',[e for e in errs][:8]);c.close()
except Exception as ex:
    print('EXC',str(ex)[:300]);
    try: pg.screenshot(path='/tmp/fail.png');print(P().locator('body').inner_text(timeout=2000))
    except Exception as e2: print('nopanel')
    raise
finally:
  srv.kill();print(ok,'passed',bad,'failed')
