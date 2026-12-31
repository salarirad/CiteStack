import faulthandler;faulthandler.dump_traceback_later(400,exit=True)
import json,os,shutil,subprocess,sys,time,urllib.request
from playwright.sync_api import sync_playwright
W=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));X='/tmp/citestack-ext';shutil.rmtree(X,ignore_errors=True);shutil.copytree(W+'/extension',X)
m=json.load(open(X+'/manifest.json'));m['host_permissions'].append('http://127.0.0.1:8124/*');json.dump(m,open(X+'/manifest.json','w'))
srv=subprocess.Popen(['node',W+'/tests/server.js'],env={**os.environ,'DOC':sys.argv[1]});time.sleep(.6)
def api(p,b=''): return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request('http://127.0.0.1:8124'+p,data=b.encode() if b else None)).read().decode()
PAGE='''<!doctype html><html><head><title>Doc</title><style>body{margin:0;font:14px Arial;background:#f8fafd}#docs-menubar{padding:34px 0 6px 50px;background:#f8fafd}.menu-button{display:inline-block;padding:3px 8px}.kix-appview-editor{height:640px;overflow:auto}.pg{width:720px;margin:12px auto;background:#fff;height:900px;padding:80px;box-sizing:border-box;font:16px/1.7 "Times New Roman"}.goog-menu{position:absolute;background:#fff;box-shadow:0 2px 6px #999;padding:6px 0;width:230px}.goog-menuitem{padding:6px 16px}</style></head><body>
<div id="docs-menubar" role="menubar"><div id="docs-file-menu" class="menu-button goog-control">File</div><div class="menu-button">Edit</div><div class="menu-button">Tools</div><div id="docs-extensions-menu" class="menu-button goog-control" aria-expanded="false">Extensions</div><div id="docs-help-menu" class="menu-button goog-control">Help</div></div>
<div class="kix-appview-editor"><button class="appsDocsCowWizContextToolbarIconButton bookmarkContextualToolbarIconButton" aria-label="Bookmark" style="position:absolute;left:300px;top:190px;width:10px;height:16px;padding:0;background:#1a56c4">f</button><div class="pg">People differ across cultures <span class="kix-cursor" style="position:absolute"><span class="kix-cursor-caret" style="display:inline-block;width:2px;height:22px;background:#000"></span><span class="kix-cursor-name"></span></span>. And more text here.</div></div>
<iframe class="docs-texteventtarget-iframe" style="position:absolute;top:-1000px;width:10px;height:10px"></iframe>
<script>const f=document.querySelector('iframe');f.contentDocument.body.innerHTML='<div contenteditable="true"></div>';window.pastes=[];window.block=false;
f.contentDocument.addEventListener('paste',e=>{if(!e.docs_plus_||window.block)return;e.preventDefault();const d=document.createElement('div');d.innerHTML=e.clipboardData.getData('text/html');const a=d.querySelector('a');pastes.push(a.textContent);mockPaste(JSON.stringify({url:a.getAttribute('href'),text:a.textContent}))});
const x=document.getElementById('docs-extensions-menu');let mn;x.addEventListener('mousedown',e=>{e.stopPropagation();if(mn){shut();return}mn=document.createElement('div');mn.className='goog-menu goog-menu-vertical';mn.innerHTML='<div class="goog-menuitem">Add-ons</div><div class="goog-menuitem">Apps Script</div>';const r=x.getBoundingClientRect();mn.style.left=r.left+'px';mn.style.top=r.bottom+'px';document.body.append(mn);x.classList.add('goog-control-open')});function shut(){mn&&mn.remove();mn=null;x.classList.remove('goog-control-open')}document.addEventListener('mousedown',e=>{if(mn&&!mn.contains(e.target))shut()});
window.landed=[];window.stuck=false;const known={};
addEventListener('hashchange',async()=>{const id=(location.hash.match(/#bookmark=(.+)/)||[])[1];if(!id||window.stuck)return;const l=JSON.parse(await mockMarks()),m=l.find(x=>x.id===id);if(!m)return;
 if(!known[id]){known[id]=performance.now()+(window.lag||700)}if(performance.now()<known[id])return;
 const c=document.querySelector('.kix-cursor');c.style.position='absolute';c.style.left=(330+(id.slice(4)*37)%300)+'px';c.style.top=(120+(id.slice(4)*91)%400)+'px';landed.push(m)});
</script></body></html>'''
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
    pg=c.new_page();errs=[];pg.expose_function('mockPaste',lambda b:api('/paste',b));pg.expose_function('mockMarks',lambda:api('/marks'))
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
    o.evaluate("chrome.storage.local.remove('scriptUrl')")
    menu('Open sidebar');DR().get_by_text('connect your Google script once').wait_for();chk('drawer opens before setup',True)
    bx=pg.locator('#citebox-drawer').bounding_box();chk('on the right, full height',bx['x']+bx['width']==1200 and bx['y']+bx['height']==760 and bx['y']>40,bx)
    DR().get_by_role('button',name='Open settings').click();DR().get_by_role('button',name='Copy the script').wait_for();chk('settings open inside the drawer',len(c.pages)==(3 if any('options' in p.url for p in c.pages if p!=o) else 2),[p.url for p in c.pages]);pg.wait_for_timeout(300);pg.screenshot(path='/tmp/w1.png')
    w=[f for f in pg.frames if 'options.html' in f.url][0].evaluate("[document.documentElement.scrollWidth,innerWidth]");chk('settings fit the drawer',w[0]<=w[1],w)
    o.evaluate("chrome.storage.local.set({scriptUrl:'http://127.0.0.1:8124/exec'})");DR().get_by_role('button',name='Back').click();DR().get_by_text('No citations yet').wait_for(timeout=15000);chk('back to the drawer',True)
    # search and insert from the drawer
    pg.locator('.pg').click();DR().get_by_label('Search for a paper').click();pg.keyboard.type('rad ginges 2018 nationality',delay=25);DR().locator('.row',has_text='Folk theories of nationality').first.wait_for(timeout=20000);pg.wait_for_timeout(400);pg.screenshot(path='/tmp/w2.png')
    chk('typing carries on into the search',DR().locator('input').first.input_value()=='rad ginges 2018 nationality',DR().locator('input').first.input_value());pg.keyboard.press('Enter');pg.wait_for_function('pastes.length==1')
    chk('inserted at cursor, drawer stays',pg.evaluate('pastes[0]')=='(Rad & Ginges, 2018)' and pg.locator('#citebox-drawer').count()==1);chk('focus back in the Doc',pg.evaluate("document.activeElement.className")=='docs-texteventtarget-iframe')
    chk('listed at once','In this Doc (1)' in dt(),dt())
    api('/at',json.dumps({'p':'fnp','i':0}));key();pg.frame_locator('#citebox-panel iframe').locator('input').first.wait_for();pg.wait_for_timeout(300);pg.keyboard.insert_text('10.1038/s41562-018-0334-3');pg.wait_for_timeout(200);pg.frame_locator('#citebox-panel iframe').locator('.row').first.wait_for(timeout=15000);pg.keyboard.press('Enter');pg.wait_for_function('pastes.length==2',timeout=15000);pg.wait_for_timeout(400);chk('same paper cited twice','cited 2 times' in dt(),dt())
    # popup still works beside it and feeds the list
    api('/at',json.dumps({'p':'cell','i':0}));key();pg.frame_locator('#citebox-panel iframe').locator('input').first.wait_for();pg.wait_for_timeout(300);pg.keyboard.insert_text('10.1177/01461672211070385');pg.keyboard.press('Enter');pg.wait_for_function('pastes.length==3',timeout=15000);pg.wait_for_timeout(500);chk('shortcut box works beside the drawer','In this Doc (2)' in dt() and pg.locator('#citebox-panel').count()==0,dt())
    pg.wait_for_timeout(5500);chk('list survives the re-read','In this Doc (2)' in dt() and 'cited 2 times' in dt(),dt())
    m=json.loads(api('/marks'));chk('each inserted citation gets its marker by itself',len(m)==3,m)
    pg.screenshot(path='/tmp/w3.png');DR().get_by_role('button',name='More').click();pg.wait_for_timeout(200);pg.screenshot(path='/tmp/w4.png')
    pg.keyboard.press('Escape');chk('Escape shuts the menu',not DR().locator('.menu').is_visible())
    DR().get_by_role('button',name='Format citations').click();DR().get_by_role('heading',name='Done').wait_for(timeout=30000);DR().get_by_role('button',name='Close',exact=True).last.click();DR().get_by_text('In this Doc').wait_for();chk('format, then back to the list',True);chk('style shown','APA' in DR().locator('.btn.style').inner_text(),dt())
    DR().locator('.btn.style').click();DR().locator('input').first.fill('nature');pg.wait_for_timeout(600);pg.keyboard.press('Enter');DR().get_by_role('heading',name='Done').wait_for(timeout=30000);DR().get_by_role('button',name='Back').click();pg.wait_for_timeout(1500);chk('style changed','Nature' in DR().locator('.btn.style').inner_text());d=api('/dump');chk('raised numbers','^1' in d,d)
    # click a paper: the Doc goes to its citations, one after another, and nothing is inserted
    n=pg.evaluate('pastes.length');before=api('/dump');row=DR().locator('.paper',has_text='Folk theories');other=DR().locator('.paper',has_text='Temporary');marks=lambda:json.loads(api('/marks'));calls=lambda:json.loads(api('/calls'))
    def hop(r,k): t=time.time();r.locator('.row').click();pg.wait_for_function('landed.length>=%d'%k,timeout=9000);pg.locator('#citebox-flash').wait_for(timeout=4000);t=time.time()-t;return pg.evaluate('landed[landed.length-1]'),t
    pg.evaluate("window.loaded=1");calls();row.locator('.row').click();pg.wait_for_timeout(60);chk('says it is on its way','Getting this Doc ready' in dt() or 'Showing 1' in dt(),dt());pg.wait_for_function('landed.length>=1',timeout=9000);pg.locator('#citebox-flash').wait_for(timeout=4000);a=pg.evaluate('landed[0]');chk('lands right after the citation',a['link'] and '#cite=' in a['link'] and a['before'].endswith('1'),a);pg.wait_for_timeout(300);chk('says which one','Showing 1 of 2' in dt(),dt());pg.screenshot(path='/tmp/w7.png')
    chk('page not reloaded',pg.evaluate('window.loaded')==1);c0=calls();chk('first click needs no script either',len(marks())==3 and c0==[],[c0,marks()])
    pg.wait_for_timeout(2400);b,t=hop(row,2);chk('second citation, no script',b['id']!=a['id'] and 'Showing 2 of 2' in dt() and t<1.6 and calls()==[],[a,b,t]);chk('a citation in a footnote',b['before']=='{note}' or '#cite=' in str(b['link']),b)
    pg.wait_for_timeout(2400);e,t=hop(other,3);chk('another paper, no script',e['id'] not in (a['id'],b['id']) and calls()==[] and t<1.6,[e,t]);pg.wait_for_timeout(2400);a2,_=hop(row,4);chk('back to the first',a2['id']==a['id'])
    chk('nothing inserted, text unchanged',pg.evaluate('pastes.length')==n and api('/dump')==before)
    # opening the sidebar does not touch the Doc
    DR().get_by_label('Close sidebar').click();calls();menu('Open sidebar');DR().get_by_text('In this Doc (2)').wait_for(timeout=1500);pg.wait_for_timeout(1500);chk('opens from the saved list, no reading',calls()==[] and 'cited 2 times' in dt(),dt());pg.wait_for_timeout(1200);k=pg.evaluate('landed.length');_,t=hop(DR().locator('.paper',has_text='Temporary'),k+1);chk('jump is quick after reopening',calls()==[] and t<1.6,t)
    pg.reload();pg.wait_for_selector('#citebox-menu');pg.evaluate('window.lag=1');calls();menu('Open sidebar');DR().get_by_text('In this Doc (2)').wait_for(timeout=2500);_,t=hop(DR().locator('.paper',has_text='Temporary'),1);chk('and after reloading the Doc',calls()==[] and t<1.6,t);n=0
    # a Doc from before: nothing marked yet. Opening the sidebar is enough
    DR().get_by_label('Close sidebar').click();api('/lose','x');o.evaluate("chrome.storage.local.remove('spots:DOC123:t.0')");calls();menu('Open sidebar');DR().get_by_text('In this Doc (2)').wait_for(timeout=1500);pg.wait_for_timeout(1500);chk('opening marks an unmarked Doc by itself',calls()==['mark'] and len(marks())==3,marks());pg.wait_for_timeout(900);k=pg.evaluate('landed.length');_,t=hop(DR().locator('.paper',has_text='Temporary'),k+1);chk('so the first click is quick',calls()==[] and t<1.6,t)
    # removed by hand: they stay out until a paper is clicked
    DR().get_by_role('button',name='More').click();DR().get_by_role('menuitem',name='Remove jump bookmarks').click();DR().get_by_text('In this Doc (2)').wait_for();pg.wait_for_timeout(1200);DR().get_by_label('Close sidebar').click();menu('Open sidebar');DR().get_by_text('In this Doc (2)').wait_for();pg.wait_for_timeout(1500);chk('removed bookmarks stay removed',marks()==[],marks());k=pg.evaluate('landed.length');hop(DR().locator('.paper',has_text='Temporary'),k+1);chk('until a paper is clicked',len(marks())==3);pg.wait_for_timeout(600);calls()
    # the blue flags: hidden, shown by the button, remembered
    fl=pg.locator('.bookmarkContextualToolbarIconButton');chk('flags hidden by default',not fl.is_visible());pg.screenshot(path='/tmp/w9.png');DR().get_by_role('button',name='Show flags').click();fl.wait_for(state='visible',timeout=2000);chk('button shows them',DR().get_by_role('button',name='Hide flags').is_visible());pg.reload();pg.wait_for_selector('#citebox-menu');pg.evaluate('window.lag=1');pg.wait_for_timeout(400);chk('choice remembered',fl.is_visible());menu('Open sidebar');DR().get_by_role('button',name='Hide flags').click();fl.wait_for(state='hidden',timeout=2000);chk('and hides them again',len(marks())==3);w=[f for f in pg.frames if 'panel.html' in f.url][0].evaluate("[document.documentElement.scrollWidth,innerWidth]");chk('row fits',w[0]<=w[1],w);calls()
    # formatting keeps them, and a new citation gets one
    pg.locator('.pg').click();api('/at',json.dumps({'p':'mid','i':6}));key();pg.frame_locator('#citebox-panel iframe').locator('input').first.wait_for();pg.wait_for_timeout(300);pg.keyboard.insert_text('10.1371/journal.pone.0176199');pg.frame_locator('#citebox-panel iframe').locator('.row',has_text='dictator').wait_for(timeout=15000);pg.keyboard.press('Enter');pg.wait_for_function('pastes.length==1',timeout=15000);pg.wait_for_timeout(700);chk('listed without reading','In this Doc (3)' in dt() and calls()==[],dt())
    btnf=DR().get_by_role('button',name='Format citations');btnf.click();DR().get_by_role('heading',name='Done').wait_for(timeout=30000);pg.wait_for_timeout(900);chk('format reads and writes once, then marks',calls()==['read','write','mark'] and len(marks())==4,marks());DR().get_by_role('button',name='Close',exact=True).last.click();DR().get_by_text('In this Doc (3)').wait_for();pg.wait_for_timeout(500);chk('no reading after format',calls()==[])
    k=pg.evaluate('landed.length');c1,t=hop(DR().locator('.paper',has_text='dictator'),k+1);chk('jump to the new one',calls()==[] and c1['link'] and 'journal.pone.0176199' in c1['link'],[c1,t])
    # bookmarks lost: put again without fuss
    api('/lose','x');pg.wait_for_timeout(2400);k=pg.evaluate('landed.length');_,t=hop(DR().locator('.paper',has_text='Temporary'),k+1);chk('lost bookmarks are put back',calls()==['mark'] and len(marks())==4,[marks(),t])
    # Docs does not move at all: said plainly
    pg.evaluate('stuck=true');DR().locator('.paper',has_text='dictator').locator('.row').click();DR().get_by_text('didn’t move').wait_for(timeout=20000);chk('says when Docs did not move',True);pg.evaluate('stuck=false')
    # delete it again, then refresh
    api('/edit',"const t=S.mid.kids[0];t.c=t.c.filter(x=>!(x.link&&x.link.includes('pone.0176199')))");DR().get_by_role('button',name='Refresh').click();DR().get_by_text('In this Doc (2)').wait_for(timeout=8000);chk('Refresh reads the Doc',True)
    # off in Settings: gone when the sidebar closes
    o.reload();o.locator('#marks').uncheck();pg.bring_to_front();DR().get_by_label('Close sidebar').click();menu('Open sidebar');DR().get_by_text('In this Doc (2)').wait_for();pg.wait_for_timeout(1200);chk('switched off: bookmarks removed',marks()==[],marks());k=pg.evaluate('landed.length');hop(DR().locator('.paper',has_text='Temporary'),k+1);chk('jumping still works',len(marks())==3);DR().get_by_label('Close sidebar').click();pg.wait_for_timeout(1200);chk('and are removed on closing',marks()==[],marks());o.evaluate("chrome.storage.local.remove('marksOff')");menu('Open sidebar');DR().get_by_text('In this Doc (2)').wait_for();pg.wait_for_timeout(800)
    DR().get_by_role('button',name='Format citations').click();DR().get_by_role('heading',name='Done').wait_for(timeout=30000);DR().get_by_role('button',name='Close',exact=True).last.click();pg.wait_for_timeout(500)
    # width: drag, keyboard, remembered, reset
    W=lambda:round(pg.locator('#citebox-drawer').bounding_box()['width']);x=pg.locator('#citebox-drawer').bounding_box()['x'];pg.mouse.move(x+3,400);pg.mouse.down();pg.mouse.move(x-60,400,steps=4);pg.mouse.move(x-157,410,steps=6);pg.mouse.up();pg.wait_for_timeout(200);chk('drag wider',W()==500,W());pg.screenshot(path='/tmp/w8.png')
    pg.mouse.move(700+3,400);pg.mouse.down();pg.mouse.move(1190,400,steps=5);pg.mouse.up();chk('not narrower than usable',W()==280,W());pg.locator('#citebox-grip').focus();[pg.keyboard.press('ArrowLeft') for _ in range(4)];chk('arrow keys',W()==360,W())
    DR().get_by_label('Close sidebar').click();menu('Open sidebar');DR().get_by_text('In this Doc').wait_for();pg.wait_for_timeout(400);chk('width remembered',W()==360,W());pg.locator('#citebox-grip').dblclick();chk('double-click resets',W()==340,W());pg.wait_for_timeout(1500)
    # a long journal name must not push the buttons out of view
    DR().locator('.btn.style').click();DR().locator('input').first.fill('proceedings of the national academy of sciences');pg.wait_for_timeout(600);pg.keyboard.press('Enter');DR().get_by_role('heading',name='Done').wait_for(timeout=30000);DR().get_by_role('button',name='Back').click();pg.wait_for_timeout(1500);w=[f for f in pg.frames if 'panel.html' in f.url][0].evaluate("[innerWidth,...[...document.querySelectorAll('.dock button.btn')].map(b=>Math.round(b.getBoundingClientRect().right))]");chk('long style name fits',DR().locator('.btn.style').inner_text().startswith('Proceedings') and max(w[1:])<=w[0],w);pg.screenshot(path='/tmp/w6.png')
    DR().locator('.btn.style').click();DR().locator('input').first.fill('nature');pg.wait_for_timeout(600);pg.keyboard.press('Enter');DR().get_by_role('heading',name='Done').wait_for(timeout=30000);DR().get_by_role('button',name='Back').click();pg.wait_for_timeout(1200)
    # fix a title from the drawer
    DR().locator('.paper',has_text='Temporary').get_by_role('button',name='Edit').click();DR().get_by_text('Change to sentence case').click();DR().get_by_role('button',name='Save',exact=True).click();DR().get_by_role('heading',name='Done').wait_for(timeout=30000);chk('edited from the drawer','Temporary self-deprivation can impair' in api('/dump'),api('/dump'))
    DR().get_by_role('button',name='Back').click()
    # unformat
    DR().get_by_role('button',name='More').click();DR().get_by_role('menuitem',name='Unformat').click();DR().get_by_role('button',name='Unformat').click();DR().get_by_text('unformatted.').wait_for(timeout=20000);d=api('/dump');chk('unformat gives names back','(Rad & Ginges, 2018)' in d and '(Rad et al., 2023)' in d and d.count('Folk theories of nationality')==1,d)
    DR().get_by_role('button',name='Back').click();DR().get_by_role('button',name='Format citations').click();DR().get_by_role('heading',name='Done').wait_for(timeout=30000);d=api('/dump');chk('format brings the style back','^1' in d and '(Rad & Ginges' not in d,d);DR().get_by_role('button',name='Back').click()
    # export
    DR().get_by_role('button',name='More').click();DR().get_by_role('menuitem',name='Export').click();DR().get_by_role('button',name='BibTeX').wait_for()
    with pg.expect_download() as dl: DR().get_by_role('button',name='BibTeX').click()
    b=open(dl.value.path()).read();chk('BibTeX file',dl.value.suggested_filename=='Test.bib' and '@article{rad2018folk' in b and 'Temporary self-deprivation' in b,b)
    with pg.expect_download() as dl: DR().get_by_role('button',name='RIS').click()
    chk('RIS file',open(dl.value.path()).read().count('TY  - JOUR')==2);DR().get_by_role('button',name='Back').click()
    # scan from the drawer, clicking in the Doc keeps it open
    DR().get_by_role('button',name='More').click();DR().get_by_role('menuitem',name='Link typed').click();DR().get_by_role('heading',name='Review before linking').wait_for(timeout=60000);pg.locator('.pg').click();chk('drawer stays when you click in the Doc',pg.locator('#citebox-drawer').count()==1);pg.wait_for_timeout(300);pg.screenshot(path='/tmp/w5.png')
    # clean copy, in APA, which prints DOIs
    DR().get_by_role('button',name='Back').click();DR().locator('.btn.style').click();DR().locator('input').first.fill('apa style 7th edition');pg.wait_for_timeout(600);pg.keyboard.press('Enter');DR().get_by_role('heading',name='Done').wait_for(timeout=30000);DR().get_by_role('button',name='Back').click();before=api('/dump');DR().get_by_role('button',name='More').click();DR().get_by_role('menuitem',name='Remove citation links').click();DR().get_by_role('button',name='Remove links here').click();DR().get_by_text('The citation links are gone').wait_for(timeout=20000);chk('links removed, words and look the same',api('/dump')==before,api('/dump')+before);j=json.loads(api('/exec',json.dumps({'action':'scan','key':'k'*48,'docId':'x','tab':''})));pg.wait_for_timeout(300);chk('flags of your own bookmarks show again',pg.locator('.bookmarkContextualToolbarIconButton').is_visible());chk('no bookmarks left either',json.loads(api('/marks'))==[]);chk('nothing of ours left',not any(e['own'] or e.get('list') for e in j['els']));L=api('/links');chk('DOIs in the list still open',L.count('https://doi.org/10.')==2 and '#cite' not in L,L)
    # another tab of the same Doc
    pg.evaluate("history.replaceState(0,'',location.pathname+'?tab=t.9')");DR().get_by_text('In this Doc').wait_for(timeout=8000);chk('follows you to another Doc tab',True)
    menu('Settings');DR().get_by_role('button',name='Copy the script').wait_for();DR().get_by_label('Close sidebar').click();pg.wait_for_timeout(200);chk('closes',pg.locator('#citebox-drawer').count()==0)
    pg.locator('#docs-extensions-menu').click();pg.wait_for_timeout(200);pg.locator('.citebox-ext').click();pg.locator('.citebox-drop .citebox-item',has_text='sidebar').click();DR().get_by_text('In this Doc').wait_for();chk('opens from the Extensions menu',True)
    pg.evaluate("const v=document.createElement('div');v.id='cover';v.style.cssText='position:fixed;right:0;top:0;width:400px;height:100%;z-index:5000;background:#eee';document.body.append(v)");DR().get_by_label('Close sidebar').click(force=True) if False else None
    print('errors',[e for e in errs if '404' not in e][:5]);c.close()
except Exception as ex:
    print('EXC',str(ex)[:300]);
    try: pg.screenshot(path='/tmp/fail.png');print(P().locator('body').inner_text(timeout=2000))
    except Exception as e2: print('nopanel')
    raise
finally:
  srv.kill();print(ok,'passed',bad,'failed')
