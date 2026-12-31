// A stand-in for DocumentApp: character-level formatting, and the documented errors.
const DEF=()=>({font:null,size:null,color:null,bold:false,italic:false,underline:false,link:null,align:'NORMAL'});
class Text{static all=new Map();constructor(p,chars){this.p=p;this.c=chars||[]}
 getType(){return'TEXT'}asText(){return this}getText(){return this.c.map(x=>x.ch).join('')}
 getTextAttributeIndices(){const r=[];this.c.forEach((x,i)=>{const{ch,...a}=x;if(!i||JSON.stringify(a)!==JSON.stringify((({ch,...b})=>b)(this.c[i-1])))r.push(i)});return r}
 chk(a,b){if(!Number.isInteger(a)||a<0||b>=this.c.length||b<a)throw Error(`Index (${a}..${b}) out of range ${this.c.length}`)}
 g(k,i){this.chk(i,i);return this.c[i][k]}s(k,a,b,v){this.chk(a,b);for(let i=a;i<=b;i++)this.c[i][k]=v}
 getLinkUrl(i){return this.g('link',i)}getFontFamily(i){return this.g('font',i)}getFontSize(i){return this.g('size',i)}getForegroundColor(i){return this.g('color',i)}isUnderline(i){return this.g('underline',i)}getTextAlignment(i){return this.g('align',i)}isBold(i){return this.g('bold',i)}
 setLinkUrl(a,b,v){this.s('link',a,b,v);if(!v)return;this.s('color',a,b,'#1155cc');this.s('underline',a,b,true)}
 setUnderline(a,b,v){this.s('underline',a,b,v)}setForegroundColor(a,b,v){this.s('color',a,b,v)}setFontFamily(a,b,v){this.s('font',a,b,v)}setFontSize(a,b,v){this.s('size',a,b,v)}setBold(a,b,v){this.s('bold',a,b,v)}setItalic(a,b,v){this.s('italic',a,b,v)}setTextAlignment(a,b,v){this.s('align',a,b,v)}
 insertText(i,t){if(!t)throw Error('empty');if(i<0||i>this.c.length)throw Error('range');Text.all.forEach(b=>{if(b.p.el===this&&b.p.off>i)b.p.off+=t.length});const src=this.c[i-1]||this.c[i]||{...DEF()};this.c.splice(i,0,...[...Array(t.length).keys()].map(k=>({...src,ch:t[k]})));return this}
 deleteText(a,b){this.chk(a,b);Text.all.forEach(k=>{if(k.p.el===this)k.p.off=k.p.off>b?k.p.off-(b-a+1):Math.min(k.p.off,Math.max(a,0))});this.c.splice(a,b-a+1);return this}}
class Foot{constructor(c){this.k=c}getParent(){return Para.all.find(p=>p.kids.includes(this))}getType(){return'FOOTNOTE'}asFootnote(){return this}getFootnoteContents(){return this.k}}
class Para{static all=[];getChildIndex(k){const i=this.kids.indexOf(k);if(i<0)throw Error('not child');return i}constructor(kids){Para.all.push(this);this.kids=kids||[];this.fmt={}}getType(){return'PARAGRAPH'}asParagraph(){return this}
 getNumChildren(){return this.kids.length}getChild(i){if(!this.kids[i])throw Error('child');return this.kids[i]}getText(){return this.kids.map(k=>k.getText?k.getText():'').join('')}
 clear(){this.kids=[];return this}appendText(t){const x=new Text(this);for(const ch of t)x.c.push({...DEF(),ch});this.kids.push(x);return x}
 copy(){const c=new this.constructor(this.kids.map(k=>k.c?new Text(null,k.c.map(x=>({...x}))):k));c.fmt={...this.fmt};return c}
 removeFromParent(){const b=this.body;if(b.kids.indexOf(this)===b.kids.length-1)throw Error("Can't remove the last paragraph in a document section.");b.kids.splice(b.kids.indexOf(this),1)}
 setHeading(v){this.fmt.heading=v;return this}getHeading(){return this.fmt.heading||'NORMAL'}}
class Item extends Para{getType(){return'LIST_ITEM'}asListItem(){return this}asParagraph(){throw Error('ListItem is not a Paragraph')}}
for(const k of['Alignment','IndentStart','IndentFirstLine','LineSpacing','SpacingAfter','SpacingBefore']){Para.prototype['set'+k]=function(v){this.fmt[k]=v;return this};Para.prototype['get'+k]=function(){return this.fmt[k]??null}}
class Body{constructor(k){this.kids=[];(k||[]).forEach(p=>this.add(p))}add(p,i){p.body=this;this.kids.splice(i??this.kids.length,0,p);return p}getType(){return'BODY_SECTION'}getNumChildren(){return this.kids.length}getChild(i){return this.kids[i]}getChildIndex(p){const i=this.kids.indexOf(p);if(i<0)throw Error('not child');return i}appendParagraph(t){const p=new Para();if(t)p.appendText(t);return this.add(p)}insertParagraph(i,t){if(i<0||i>this.kids.length)throw Error('idx');if(t&&t.kids){if(t.body)throw Error('Element must be detached');return this.add(t,i)}const p=new Para();if(t)p.appendText(t);return this.add(p,i)}insertListItem(i,t){return this.insertParagraph(i,t)}}
class Cell{constructor(k,t){this.kids=k;this.t=t}getType(){return this.t}getNumChildren(){return this.kids.length}getChild(i){return this.kids[i]}}
const T=(s,a={})=>new Text(null,[...s].map(ch=>({...DEF(),font:'Times New Roman',size:12,...a,ch})));
const fs=require('fs');
module.exports={Item,Text,Para,Body,Foot,Cell,T,load(body,key,name='Test'){const src=fs.readFileSync(process.env.GS||__dirname+'/../extension/script/Code.gs','utf8').replace('__KEY__',key);
 const E=o=>new Proxy(o,{get:(_,k)=>k});const marks=new Map();let bm=0;const doc={getBody:()=>body,marks,
  newPosition:(el,off)=>{const n=el.c?el.c.length:el.getNumChildren();if(off<0||off>n)throw Error('offset');return{el,off}},
  addBookmark:p=>{if((function f(n){return n.k?n.k.kids.some(q=>q.kids.includes(p.el)):n.kids?n.kids.some(f):false})(body))throw Error('Bookmarks are not allowed here');const id='id.m'+(++bm);const b={p:{...p},getId:()=>id,remove(){marks.delete(id)}};marks.set(id,b);Text.all.set(id+Math.random(),b);return b},
  getBookmark:id=>marks.get(id)||null,getName:()=>name,saveAndClose(){}};
 const DocumentApp={ElementType:E({}),TextAlignment:E({}),ParagraphHeading:E({}),HorizontalAlignment:E({}),openById:()=>doc};
 return new Function('DocumentApp','LockService','ContentService',src+';return{doPost,doGet,marks:DocumentApp.openById().marks}')(DocumentApp,{getUserLock:()=>({waitLock(){},releaseLock(){}})},{createTextOutput:t=>({t,setMimeType(){return this}}),MimeType:{}})},
 dump(body){return body.kids.map(function f(p){return p.kids?(p.getType()==='LIST_ITEM'?'- ':'')+(p.getType()==='PARAGRAPH'||p.getType()==='LIST_ITEM'?(p.fmt.heading==='HEADING1'?'# ':'')+(p.fmt.IndentStart?'>':''):'['+p.getType()+'] ')+p.kids.map(k=>k instanceof Foot?'{fn:'+k.k.kids.map(f).join('/')+'}':k.kids?f(k):k.getTextAttributeIndices().map((a,i,r)=>{const s=k.getText().slice(a,r[i+1]),x=k.c[a];return (x.align==='SUPERSCRIPT'?'^':'')+(x.italic?'_'+s+'_':x.bold?'*'+s+'*':s)+(x.link&&x.underline?'«blue»':'')}).join('')).join(''):''}).join('\n')}};
