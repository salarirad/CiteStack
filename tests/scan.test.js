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
console.log(ok,'ok',bad,'bad');
