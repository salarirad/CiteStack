const R=require('../extension/lib/refs.js');globalThis.Refs=R;const S=require('../extension/lib/scan.js');
let ok=0,bad=0;const eq=(n,a,b)=>{const x=JSON.stringify(a),y=JSON.stringify(b);if(x===y)ok++;else{bad++;console.log('FAIL',n,'\n  got ',x,'\n  want',y)}};
const E={
 rmg:'Rad, M. S., Martingano, A. J., & Ginges, J. (2018). Toward a psychology of Homo sapiens: Making psychological science more representative of the human population. Proceedings of the National Academy of Sciences, 115(45), 11401–11405.',
 rg:'Rad, M. S., & Ginges, J. (2018). Folk theories of nationality and anti-immigrant attitudes. Nature Human Behaviour, 2(5), 343–347.',
 r23:'Rad, M. S. (2023a). From self-deprivation to cooperation. Current Research in Ecological and Social Psychology, 5, 100152.',
 r23b:'Rad, M. S. (2023b). Ramadan fasting as a goal-pursuit. Motivation Science, 9(4), 327–339.',
 vdb:'van der Berg, H. (2015). A thing. Journal, 1, 2.',who:'World Health Organization. (2020). A report. WHO Press.',
 kah:'Kahneman, D. (2011). Thinking, fast and slow. Farrar, Straus and Giroux.',nor:'Norenzayan, A., Shariff, A. F., Gervais, W. M., Willard, A. K., McNamara, R. A., Slingerland, E., & Henrich, J. (2016). The cultural evolution of prosocial religions. Behavioral and Brain Sciences, 39, e1.',
 oz:"Özdemir, Ş., & O'Brien, K. (in press). Things. Journal.",
 jo1:'Jones, A., & Lee, B. (2019). One. J, 1, 1.',jo2:'Jones, A., & Kim, C. (2019). Two. J, 1, 1.'};
const refs=Object.entries(E).map(([k,t])=>S.makeRef(k,{text:t,item:{author:S.entryAuthors(t),title:'x'}}));
const f=(t)=>S.authorDate(t,refs).map(c=>c.items&&!c.ask?[c.raw,c.items.map(({key,...x})=>key+(Object.keys(x).length?JSON.stringify(x):'')).join('+')+(c.v?' V':'')]:[c.raw,c.ask?'ASK '+c.ask:'?']);
const T=(t,...w)=>eq(t,f(t),w);
T('x (Rad & Ginges, 2018).',['(Rad & Ginges, 2018)','rg']);
T('x (Rad, Martingano, & Ginges, 2018).',['(Rad, Martingano, & Ginges, 2018)','rmg']);
T('x (Rad et al., 2018).',['(Rad et al., 2018)','rmg']);
T('(e.g., Norenzayan et al., 2016; Rad, 2023a, 2023b; see also Kahneman, 2011, p. 12–14)',['(e.g., Norenzayan et al., 2016; Rad, 2023a, 2023b; see also Kahneman, 2011, p. 12–14)','nor{"a":"e.g.,"}+r23+r23b+kah{"a":"see also","p":"12–14"}']);
T('(Rad, 2023a, b)',['(Rad, 2023a, b)','r23+r23b']);
T('As Rad and Ginges (2018) say',['Rad and Ginges (2018)','rg V']);
T('As Kahneman (2011, p. 4) says',['Kahneman (2011, p. 4)','kah{"p":"4"} V']);
T('Rad, Martingano, and Ginges (2018) say',['Rad, Martingano, and Ginges (2018)','rmg{"s":1}']);
T('Kahneman’s (2011) book',['Kahneman’s (2011)','kah{"s":1}']);
T('Norenzayan and colleagues (2016) argued',['Norenzayan and colleagues (2016)','nor{"s":1}']);
T('Rad (2023a, 2023b) ran',['Rad (2023a, 2023b)','r23{"s":1}+r23b{"s":1}']);
T('(van der Berg, 2015; World Health Organization, 2020)',['(van der Berg, 2015; World Health Organization, 2020)','vdb+who']);
T('(WHO, 2020)',['(WHO, 2020)','who']);
T("(Özdemir & O’Brien, in press)",["(Özdemir & O’Brien, in press)",'oz']);
T('(Smith, 2019; Rad & Ginges, 2018)',['(Smith, 2019; Rad & Ginges, 2018)','?']);
T('(Jones et al., 2019)',['(Jones et al., 2019)','ASK jo1,jo2']);
T('(Jones & Kim, 2019)',['(Jones & Kim, 2019)','jo2']);
T('(Rad, 2018)',['(Rad, 2018)','ASK rmg,rg']);
T('(collected in 2018) and (April 2018) and (N = 2018) and (May, 2018)');
T('(see Table 1; Kahneman, 2011, for a review)',['(see Table 1; Kahneman, 2011, for a review)','kah{"z":"for a review","a":"see Table 1; "}']);
T('(Kahneman, 2011; but see M. S. Rad & Ginges, 2018)',['(Kahneman, 2011; but see M. S. Rad & Ginges, 2018)','kah+rg{"a":"but see"}']);
T('(Conrad, 2018)',['(Conrad, 2018)','?']);
T('(Kahneman 2011: 33)',['(Kahneman 2011: 33)','kah{"p":"33"}']);
T('(Freud, 1900/1953)',['(Freud, 1900/1953)','?']);eq('slash',S.authorDate('(Durkheim, 1912/1995, p. 3)',[S.makeRef('d',{text:'Durkheim, E. (1912/1995). The elementary forms. Free Press.'})]).map(c=>c.items),[[{key:'d',p:'3'}]]);
T('Rad and Ginges (2018) and Kahneman (2011) agree',['Rad and Ginges (2018)','rg V'],['Kahneman (2011)','kah V']);
T('Norenzayan et al. (2016) x',['Norenzayan et al. (2016)','nor V']);
T('In 2010, Rad and Ginges (2018) say',['Rad and Ginges (2018)','rg V']);T('Rad (2018) says',['Rad (2018)','ASK rmg,rg']);
// numbered
const N=new Map([1,2,3,4,5].map(i=>[i,'k'+i]));const nu=(t,m,sup)=>S.numbered({t,sup},N,m).map(c=>[c.raw,c.items?c.items.map(x=>x.key+(x.p?':'+x.p:'')).join('+'):'?']);
eq('br',nu('a [1, 3–5] b [2, p. 7] c [9]','bracket'),[['[1, 3–5]','k1+k3+k4+k5'],['[2, p. 7]','k2:7'],['[9]','?']]);
eq('sup',nu('word1,2 next','sup',[[4,6]]),[['1,2','k1+k2']]);
for(const w of ['5 m','R','χ','ηp','10'])eq('exp '+w,nu(w+'2 x','sup',[[w.length,w.length]]),[]);eq('word sup',nu('claims2 x','sup',[[6,6]]),[['2','k2']]);
// entries
const p=(t)=>{const x=S.parseEntry(t);return x&&[x.type,x.title,x['container-title']||'',x.volume||'',x.issue||'',x.page||'',x.publisher||'',(x.author||[]).length,(x.editor||[]).length]};
eq('book',p(E.kah),['book','Thinking, fast and slow','','','','','Farrar, Straus and Giroux',1,0]);
eq('art',p(E.rmg),['article-journal','Toward a psychology of Homo sapiens: Making psychological science more representative of the human population','Proceedings of the National Academy of Sciences','115','45','11401–11405','',3,0]);
eq('chap',p('Medin, D. L., & Atran, S. (2004). The native mind. In R. Smith & J. van Dyke (Eds.), Handbook of things (2nd ed., pp. 10–20). Oxford University Press.'),['chapter','The native mind','Handbook of things','','','10–20','Oxford University Press',2,2]);
eq('org',p(E.who),['book','A report','','','','','WHO Press',1,0]);
eq('van',S.entryAuthors('Rad MS, Martingano AJ, Ginges J. Toward a psychology. PNAS. 2018;115:11401.').map(a=>a.family),['Rad','Martingano','Ginges']);
eq('ini',S.entryAuthors('M. S. Rad, A. J. Martingano, J. Ginges, Toward a psychology of Homo sapiens. Proc. 115, 11401 (2018).').map(a=>a.family),['Rad','Martingano','Ginges']);
eq('yr',S.entryYear('M. S. Rad, Toward. Proc. 115, 11401-11405 (2018).'),'2018');
const q=(t)=>{const x=S.parseEntry(t);return x&&[x.type,x.title,x['container-title']||'',x.volume||'',x.page||'',x.publisher||'',x.issued['date-parts'][0][0],x.author.map(a=>a.family).join('+'),(x.editor||[]).map(a=>a.family).join('+')]};
eq('sci book',q('P. Boyer, Religion explained (Basic Books, 2007).'),['book','Religion explained','','','','Basic Books',2007,'Boyer','']);
eq('sci book ini',q('C. F. Camerer, Behavioral game theory (Princeton University Press, 2011).'),['book','Behavioral game theory','','','','Princeton University Press',2011,'Camerer','']);
eq('sci book ed',q('J. Cohen, P. van den Berg, Statistical power (Academic Press, ed. 2, 1988).'),['book','Statistical power','','','','Academic Press',1988,'Cohen+van den Berg','']);
eq('sci chapter',q('M. S. Clark, J. R. Mills, A theory of communal (and exchange) relationships in Handbook of theories of social psychology, P. Van Lange, A. Kruglanski, E. T. Higgins, Eds. (SAGE, 2012), pp. 232–250.'),['chapter','A theory of communal (and exchange) relationships','Handbook of theories of social psychology','','232–250','SAGE',2012,'Clark+Mills','Van Lange+Kruglanski+Higgins']);
eq('pnas art',q('M. S. Rad, J. Ginges, Folk theories of nationality and anti-immigrant attitudes. Nat. Hum. Behav. 2, 343–347 (2018).'),['article-journal','Folk theories of nationality and anti-immigrant attitudes','Nat. Hum. Behav.','2','343–347','',2018,'Rad+Ginges','']);
eq('nature art',q('Rad, M. S. & Ginges, J. Folk theories of nationality and anti-immigrant attitudes. Nat. Hum. Behav. 2, 343–347 (2018).'),['article-journal','Folk theories of nationality and anti-immigrant attitudes','Nat. Hum. Behav.','2','343–347','',2018,'Rad+Ginges','']);
eq('vanc art',q('Rad MS, Ginges J. Folk theories of nationality and anti-immigrant attitudes. Nat Hum Behav. 2018;2(5):343-7.'),['article-journal','Folk theories of nationality and anti-immigrant attitudes','Nat Hum Behav','2','343-7','',2018,'Rad+Ginges','']);
eq('vanc book',q('Boyer P. Religion explained. New York: Basic Books; 2007.'),['book','Religion explained','','','','Basic Books',2007,'Boyer','']);
eq('nature book',q('Whitehouse, H. The Ritual Animal (Oxford University Press, 2021).'),['book','The Ritual Animal','','','','Oxford University Press',2021,'Whitehouse','']);
eq('apa untouched',p(E.kah),['book','Thinking, fast and slow','','','','','Farrar, Straus and Giroux',1,0]);
const list=(...l)=>S.findList(['References','1. A. Bee, A title. J. X 1, 2 (2001).',...l].map((t,i)=>({t,top:i,kind:'P',h:i===0}))).entries.length;
for(const b of ['Competing interests: None to declare.','Data and materials availability: All data, code, and materials used in the analysis are available (2020).','Conflict of Interest','Data availability statement','Data, code, and materials availability: x','Funding: NSF (2019).','Author contributions: MSR','Authors’ contributions','Ethics approval.','Declaration of competing interest','Acknowledgements'])eq('stop: '+b,list(b,'2. C. Dee, Other. J. X 1, 3 (2002).'),1);
for(const b of ['2. Data Science Association, Data sharing practices in science (Press, 2002).','Disclosure, A. (2002). A paper. Journal, 1, 2.','2. E. Thics, Ethics of data availability (Press, 2002).'])eq('keep: '+b,list(b),2);
const sc=(t,i)=>S.score(t,{author:[{family:'Whitehouse'}],issued:{'date-parts':[[2021]]},...i}).how,W='H. Whitehouse, The ritual animal (Oxford University Press, 2021).';
eq('short book',sc(W,{type:'book',title:'The Ritual Animal: Imitation and Cohesion'}),'sure');eq('its review',sc(W,{type:'article-journal',title:'The Ritual Animal'}),'none');eq('chapter of that name',sc(W,{type:'chapter',title:'The Ritual Animal: x'}),'none');eq('other year',sc(W,{type:'book',title:'The Ritual Animal: Imitation and Cohesion',issued:{'date-parts':[[2004]]}})!=='sure',true);
console.log(ok,'ok',bad,'bad');
