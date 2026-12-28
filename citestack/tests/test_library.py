import faulthandler;faulthandler.dump_traceback_later(290,exit=True)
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
    DR=lambda:(pg.wait_for_timeout(200),pg.frame_locator('#citebox-drawer iframe'))[1]
    dt=lambda:DR().locator('body').inner_text()
    # first article: linked from typed text, never formatted
    L=o;L.on('pageerror',lambda e:errs.append('lib '+str(e)));L.set_viewport_size({'width':1360,'height':820});L.bring_to_front()
    L.evaluate("chrome.storage.local.set({['seen:GONE1:t.0']:[{d:'10.1038/s41562-018-0334-3'}]})")
    L.goto(f'chrome-extension://{eid}/library.html');T=lambda s='body':L.locator(s).inner_text()
    F=lambda:L.frame_locator('#side iframe');B=lambda n,**k:F().get_by_role('button',name=n,**k)
    L.get_by_text('Couldn’t open this Doc').first.wait_for(timeout=10000);chk('a deleted Doc says so',True)
    L.locator('#docs .doc',has_text='Couldn’t open').click();F().get_by_text('Document is missing').wait_for(timeout=10000);chk('and why',True)
    L.get_by_role('button',name='More').click();L.get_by_role('menuitem',name='Remove from library').click();L.wait_for_timeout(500);chk('removed from the library','Couldn’t open' not in T(),T())
    L.locator('#addlink').fill('https://example.com/x');L.keyboard.press('Enter');chk('wrong link explained','isn’t a link to a Google Doc' in T('#docs'))
    L.locator('#addlink').fill('https://docs.google.com/document/u/1/d/DOC456/edit?tab=t.0#heading=h.1');L.keyboard.press('Enter')
    L.locator('#main h1',has_text='Second article').wait_for(timeout=20000);L.wait_for_timeout(600);chk('added by link, with its papers',L.locator('.row').count()==2 and 'Folk theories' in T('#main') and 'cited once' in T('#main'),T('#main'))
    chk('no style claimed before formatting',T('.btn.style')=='Citation style',T('.btn.style'))
    # the other article opens from the Doc itself
    pg.bring_to_front()
    with c.expect_page() as np: menu('Open library')
    L2=np.value;L2.locator('#main h1',has_text='Test').wait_for(timeout=20000);L2.wait_for_timeout(500);chk('opens on the Doc you came from','No linked citations' in L2.locator('#main').inner_text(),L2.locator('#main').inner_text());L2.close()
    L.bring_to_front();L.wait_for_timeout(300);chk('library updates by itself',L.locator('#docs .doc').count()==3,T('#docs'))
    L.locator('#docs .doc',has_text='Test').click();L.get_by_role('button',name='More').click();L.get_by_role('menuitem',name='Link typed').click();F().get_by_role('heading',name='Review before linking').wait_for(timeout=60000)
    F().get_by_role('button',name='Link ',exact=False).last.click();F().get_by_role('heading',name='Linked').wait_for(timeout=40000);F().get_by_role('button',name='Close',exact=True).last.click();L.wait_for_timeout(2500)
    n=L.locator('.row').count();chk('linked papers listed',n>=10,T('#main'));L.screenshot(path='/tmp/lib1.png')
    L.locator('.row',has_text='Folk theories').click();B('Edit details').wait_for();L.wait_for_timeout(300);chk('paper with its citations','Cited' in F().locator('body').inner_text() and F().locator('.hub .row').count()>=1,F().locator('body').inner_text());L.screenshot(path='/tmp/lib2.png')
    # first edit in an article that was never formatted: nothing is restyled without a choice
    before=api('/dump');two=api('/dump2');B('Edit details').click();F().get_by_label('Title').fill('Folk theories of nationality, corrected');B('Save',exact=True).click();F().get_by_role('heading',name='Choose a style first').wait_for(timeout=15000);chk('asks for a style before the first change',api('/dump')==before);L.screenshot(path='/tmp/lib3.png')
    B('Another style').click();F().locator('input').first.fill('proceedings of the national academy of sciences');L.wait_for_timeout(700);L.keyboard.press('Enter');F().get_by_role('heading',name='Done').wait_for(timeout=40000);d=api('/dump');chk('edit kept','nationality, corrected' in d,d[-900:]);L.wait_for_timeout(500);chk('style shown once formatted','Proceedings' in T('.btn.style'),T('.btn.style'));chk('the other article is untouched',api('/dump2')==two)
    B('Close',exact=True).last.click();L.wait_for_timeout(1500);chk('list shows the edit','corrected' in T('#main'),T('#main'))
    # filters
    q=L.get_by_label('Search papers');q.fill('henrich');L.wait_for_timeout(200);m=L.locator('.row').count();chk('search narrows the list',0<m<n,m);q.fill('')
    L.get_by_label('Sort by').select_option('year');L.wait_for_timeout(200);chk('sort by year',L.locator('.row').first.inner_text()!='')
    # one citation's page
    L.locator('.row',has_text='corrected').click();F().locator('.hub .row').first.click();F().get_by_label('Page',exact=True).fill('343');B('Save',exact=True).click();F().get_by_text('Cited').first.wait_for(timeout=40000);d=api('/dump');chk('page saved on one citation','343' in d and api('/dump2')==two,d[:900]);L.wait_for_timeout(1500)
    chk('one citation, one hint','Click it to' in F().locator('body').inner_text() or 'Click one' in F().locator('body').inner_text())
    # all papers, then across to the second article
    L.locator('#docs .doc',has_text='All papers').click();L.wait_for_timeout(300);L.get_by_label('Search papers').fill('nationality');L.wait_for_timeout(200);chk('all papers counts articles','2 articles' in T('.rows'),T('.rows'));L.locator('.row').first.click();L.screenshot(path='/tmp/lib4.png');chk('names both articles','Second article' in T('#side') and 'Test' in T('#side'),T('#side'))
    L.locator('#side .doc',has_text='Second').click();B('Replace paper').wait_for(timeout=15000);chk('jumps to the paper there','Second article' in T('#main h1') and 'Folk theories' in F().locator('body').inner_text())
    # replace a paper, keeping the page number
    L.locator('.row',has_text='dictator').click();one=api('/dump');B('Replace paper').click();F().get_by_label('Search for a paper').fill('10.1177/01461672211070385');F().locator('.row',has_text='Temporary').click();chk('says what will change','changes 1 citation' in F().locator('body').inner_text(),F().locator('body').inner_text());L.screenshot(path='/tmp/lib5.png')
    B('Replace',exact=True).click();F().get_by_role('heading',name='Choose a style first').wait_for(timeout=20000);B('Another style').click();F().locator('input').first.fill('apa style 7th edition');L.wait_for_timeout(700);L.keyboard.press('Enter');F().get_by_role('heading',name='Done').wait_for(timeout=40000);d=api('/dump2');chk('replaced, page kept','dictator' not in d and 'Temporary' in d and 'p. 4' in d,d);chk('first article untouched',api('/dump')==one)
    B('Close',exact=True).last.click();L.wait_for_timeout(1500);chk('list follows the replacement','Temporary' in T('#main') and 'dictator' not in T('#main') and L.locator('.row[aria-current=true]').inner_text().startswith('Temporary'),T('#main'));L.screenshot(path='/tmp/lib6.png')
    # export, and a reload
    L.get_by_role('button',name='More').click();L.get_by_role('menuitem',name='Export').click();B('BibTeX').wait_for(timeout=15000)
    with L.expect_download() as dl: B('BibTeX').click()
    chk('exports this article',dl.value.suggested_filename=='Second article.bib');L.reload();L.wait_for_timeout(700);chk('still there after a reload','Second article' in T('#docs') and 'Test' in T('#docs'));L.set_viewport_size({'width':900,'height':760});L.locator('#docs .doc',has_text='Second').click();L.locator('.row').first.click();L.wait_for_timeout(2500);L.screenshot(path='/tmp/lib7.png');chk('fits a narrow window',L.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    print('errors',[e for e in errs if '404' not in e][:5]);c.close()
except Exception as ex:
    print('EXC',str(ex)[:300]);
    try: pg.screenshot(path='/tmp/fail.png');print(P().locator('body').inner_text(timeout=2000))
    except Exception as e2: print('nopanel')
    raise
finally:
  srv.kill();print(ok,'passed',bad,'failed')
