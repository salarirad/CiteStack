const http=require('http'),G=require('./gdoc.js');const{Para,Body,Foot,Cell,T}=G;
const fnp=new Para([T('Footnote text ')]);const mid=new Para([T('People differ across cultures . And more text here.')]);
const cell=new Para([T('Cell note')]);
const body=new Body([new Para([T('Intro')]),mid,new Para([T('Second paragraph'),new Foot(new Body([fnp])),T(' continues.')]),new Cell([new Cell([new Cell([cell],'TABLE_CELL')],'TABLE_ROW')],'TABLE'),new Para([T('Conclusion ends here.')])]);
const S={mid,fnp,cell};
const R=require('fs').readFileSync(__dirname+'/refs.txt','utf8').trim().split('\n');const pick=r=>R.filter(t=>r.test(t));
const hd=t=>{const p=new Para([T(t)]);p.setHeading('HEADING1');return p},pp=(...k)=>{const o=[];for(let x of k){if(typeof x==='string')x=T(x);const l=o[o.length-1];if(l&&l.c&&x.c)l.c.push(...x.c);else o.push(x)}return new Para(o)};
if(process.env.DOC==='apa'){body.kids.length=0;const fn=new Foot(new Body([pp('See Henrich (2009) for the theory.')]));
 const L=R.slice(0,20);
 [hd('Introduction'),pp('Fasting is costly (Henrich, 2009; Sosis & Ruffle, 2003). As Rad and Ginges (2018) show, beliefs matter (e.g., Medin & Ortony, 1989, p. 180; see also Gelman, 2003).'),
  pp('Most samples are narrow (Henrich et al., 2010a, 2010b; Rad et al., 2018)',fn,', and Rad, Ansarinia, and Shafir (2021) tested self-control (Baumeister et al., 1998).'),
  pp('Religion began this way (Durkheim, 1912/1995). Warmth matters (Fiske et al., 2002, for a review). Kahneman’s (2011) book says so. We ran R (R Core Team, 2023) on data (collected in 2023).'),
  pp('Some claims lack support (Nobody & Else, 2015). Teapots (Smithers, 2017). Ambiguous (Henrich et al., 2010).'),
  new Cell([new Cell([new Cell([pp('Rituals (Xygalatas et al., 2013)')],'TABLE_CELL')],'TABLE_ROW')],'TABLE'),
  hd('References'),...L.map(t=>pp(t)),hd('Appendix A'),pp('Extra note (Norenzayan & Shariff, 2008).')].forEach(p=>body.add(p));}
if(process.env.DOC==='num'){body.kids.length=0;const it=t=>new G.Item([T(t)]);
 [pp('Fasting is costly',T('1,2',{align:'SUPERSCRIPT'}),'. Beliefs matter.',T('3',{align:'SUPERSCRIPT'}),' Samples are 5 m',T('2',{align:'SUPERSCRIPT'}),' wide',T('1–3',{align:'SUPERSCRIPT'}),'.'),pp('References'),it(R[4]),it(R[14]),it(R[11])].forEach(p=>body.add(p));}
let at={p:'mid',i:30};const api=G.load(body,'k'.repeat(48));const undo=[];
http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{const j=o=>{r.setHeader('access-control-allow-origin','*');r.end(typeof o==='string'?o:JSON.stringify(o))};
 if(q.url==='/exec'||q.url.startsWith('/exec?'))return j(api.doPost({postData:{contents:b}}).t);
 if(q.url==='/paste'){const{url,text}=JSON.parse(b);if(at.p==='new'){const p=new Para([T('')]);body.add(p,at.i);S.mid2=p;at={p:'mid2',i:0}}const t=S[at.p].kids[0];const src={...(t.c[at.i-1]||{font:'Times New Roman',size:12,bold:false,italic:false,align:'NORMAL'}),font:'Arial',size:11,link:url,color:'#1155cc',underline:true};t.c.splice(at.i,0,...[...text].map(ch=>({...src,ch})));return j({ok:1})}
 if(q.url==='/at'){at=JSON.parse(b);return j({ok:1})}
 if(q.url==='/typed'){const p=body.kids[body.kids.length-1];p.kids.push(T(' MY OWN NOTE'));return j({ok:1})}
 if(q.url==='/edit'){new Function('body','S','G',b)(body,S,G);return j({ok:1})}
 if(q.url==='/links'){const o=new Set();(function f(n){if(n.c)n.c.forEach(x=>x.link&&o.add(x.link));if(n.kids)n.kids.forEach(f);if(n.k)f(n.k)})(body);return j([...o])}
 if(q.url==='/dump')return j(G.dump(body));j('')})}).listen(8124,'127.0.0.1');
