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
    btn=lambda n,**k:P().get_by_role('button',name=n,**k)
    text=lambda:P().locator('body').inner_text()
    before=api('/dump');menu('Link typed');P().get_by_role('heading',name='Review before linking').wait_for(timeout=150000);pg.wait_for_timeout(300)
    t=text();print(t);pg.screenshot(path='/tmp/r1.png');chk('scan changes nothing',api('/dump')==before)
    if sys.argv[1]=='apa':
        P().get_by_role('tab',name='Citations').click();pg.wait_for_timeout(300);t=text();print(t);pg.screenshot(path='/tmp/r2.png')
        for w in ['(Henrich, 2009; Sosis & Ruffle, 2003)','Rad and Ginges (2018)','(e.g., Medin & Ortony, 1989, p. 180; see also Gelman, 2003)','(Henrich et al., 2010a, 2010b; Rad et al., 2018)','Rad, Ansarinia, and Shafir (2021)','Henrich (2009)','Kahneman’s (2011)','(R Core Team, 2023)','(Xygalatas et al., 2013)','(Norenzayan & Shariff, 2008)','(Smithers, 2017)']: chk('ready: '+w,w in t)
        t=' '.join(P().locator('.row b').all_inner_texts());chk('not ready ones held back','Nobody' not in t and '(Henrich et al., 2010)' not in t and 'collected' not in t and 'Durkheim' not in t,t)
        P().get_by_role('tab',name='To check').click();pg.wait_for_timeout(300)
        chk('2010 offers 2010a/b',P().locator('.row',has_text='(Henrich et al., 2010)').locator('.pick .btn').count()==2);chk('missing paper reported','(Nobody & Else, 2015)' in text() and 'Not in your list' in text(),text());chk('invented paper flagged','No online record' in text());chk('year change flagged','2021 → 2023' in text())
        P().locator('.row',has_text='elementary forms').click();pg.wait_for_timeout(200);pg.screenshot(path='/tmp/r3.png');btn('Type the details').click();P().get_by_label('Title').wait_for();btn('Save').click();pg.wait_for_timeout(300)
        P().get_by_role('tab',name='Citations').click();chk('typed details unlock the citation','(Durkheim, 1912/1995)' in text(),text())
        P().get_by_role('tab',name='To check').click();P().locator('.row',has_text='Temporary self').click();P().get_by_text('Keep 2021').click();pg.wait_for_timeout(200)
        chk('kept year clears the flag','2021 → 2023' not in text())
        P().get_by_role('tab',name='Citations').click();P().locator('.row',has_text='Xygalatas').locator('input').uncheck();n=btn('Link ').inner_text();print(n);btn('Link ').click()
        P().get_by_role('heading',name='Linked').wait_for();print(text());pg.screenshot(path='/tmp/r4.png');d=api('/dump')
        chk('wording and look unchanged',d==before,d)
        btn('Choose a style').click();P().locator('input').first.wait_for();t=style('proceedings of the national academy of sciences of the united');print(t);d=api('/dump');print(d);pg.screenshot(path='/tmp/r5.png')
        chk('PNAS numbers','costly (1, 2). As Rad and Ginges (3) show' in d and 'Rad, Ansarinia, and Shafir (' in d,d);chk('right chapter','Medin' in d and 'Psychological essentialism' in d,d);chk('unticked one stays typed','Rituals (Xygalatas et al., 2013)' in d);chk('missing one stays typed','(Nobody & Else, 2015)' in d);chk('appendix kept after list',d.index('Appendix A')>d.index('1.\t') and 'Extra note (' in d);l=d.split('# References')[1].split('# Appendix')[0].strip().split('\n');nn=[i for i,x in enumerate(l) if x.startswith('>')];chk('uncited entries kept, below the list',nn==list(range(len(nn))) and any('Atkinson' in x for x in l[len(nn):]) and any('Haslam' in x for x in l[len(nn):]),d);chk('one list only',d.count('Folk theories of nationality')==1 and d.count('# References')==1,d)
        btn('Close',exact=True).last.click();menu('Citation style');P().locator('input').first.wait_for();style('nature');d=api('/dump');chk('Nature: raised, no space','costly^1,2. As' in d and 'Ginges^3 show' in d,d)
        btn('Close',exact=True).last.click();menu('Citation style');P().locator('input').first.wait_for();style('apa style 7th edition');d=api('/dump');print(d)
        a=lambda x:x.split('# References')[0];chk('back to APA gives the original wording',a(d)==a(before),a(d)+'\n=====\n'+a(before))
        # second scan offers only what is left
        btn('Close',exact=True).last.click();menu('Link typed');P().get_by_role('heading',name='Review before linking').wait_for(timeout=60000);P().get_by_role('tab',name='Citations').click();t=text();print(t);chk('second scan finds only the leftover',t.count('Xygalatas')==1 and 'Sosis' not in t,t)
        api('/edit',"body.kids.find(k=>k.t==='TABLE').kids[0].kids[0].kids[0].kids[0].insertText(0,'X')") ;btn('Link ').click();btn('Scan again').wait_for();chk('edit during review is caught',True)
    elif sys.argv[1]=='sci':
        chk('nothing to check',"To check (0)" in ' '.join(t.split()),t);chk('back matter is not a paper','Competing' not in t)
        P().get_by_role('tab',name='Papers').click();pg.wait_for_timeout(300);t=text();chk('five papers','Papers (5)' in ' '.join(t.split()),t);chk('chapter has its year','Clark, Mills · 2012' in t,t);chk('full book title found','The Ritual Animal: Imitation' in t,t);pg.screenshot(path='/tmp/r_sci.png')
        P().get_by_role('tab',name='Citations').click();pg.wait_for_timeout(300);P().locator('.row',has_text='Three points').last.locator('input').uncheck();pg.wait_for_timeout(200);chk('warns about numbers left behind','keep their old number' in text(),text())
        btn('Link ').click();P().get_by_role('heading',name='Linked').wait_for();chk('unchanged',api('/dump')==before)
        btn('Choose a style').click();P().locator('input').first.wait_for();style('apa style 7th edition');d=api('/dump');print(d)
        chk('year from the list used','Mills, J. R. (2012)' in d and 'n.d.' not in d,d);chk('editors from the list used','Van Lange' in d and 'Higgins' in d,d);chk('books','Basic Books' in d and '(Boyer, 2007; Camerer, 2011)' in d,d);chk('enumeration left alone','Three points: (1) one' in d,d);chk('back matter stays last',d.strip().endswith('are available.') and d.count('Competing interests')==1,d)
    else:
        P().get_by_role('tab',name='Citations').click();t=text();print(t);chk('raised numbers found','1,2' in t and '1–3' in t);chk('m squared is not a citation',P().locator('.row').count()==3)
        btn('Link ').click();P().get_by_role('heading',name='Linked').wait_for();chk('unchanged',api('/dump')==before)
        btn('Choose a style').click();P().locator('input').first.wait_for();style('apa style 7th edition');d=api('/dump');print(d);chk('numbers become names, with spaces','costly (Henrich, 2009; Sosis & Ruffle, 2003). Beliefs matter. (Rad & Ginges, 2018) Samples' in d,d);chk('auto-numbered list replaced once',d.count('Folk theories')==1 and '- ' not in d,d)
    if sys.argv[1]=='num': pg.wait_for_timeout(1500);m=json.loads(api('/marks'));chk('linked citations have their markers',len(m)==3 and all('#cite=' in (x['link'] or '') for x in m),m)
    print('errors',errs[:5]);c.close();os.system('true')
except Exception as ex:
    print('EXC',str(ex)[:300]);
    try: pg.screenshot(path='/tmp/fail.png');print(P().locator('body').inner_text(timeout=2000))
    except Exception as e2: print('nopanel')
    raise
finally:
  srv.kill();print(ok,'passed',bad,'failed')
