// Simulation tests for the practice page.
//
// Run with:  node tests/simulate.js
//
// There is no browser here. The script below pulls the page's JavaScript out
// of index.html, gives it a minimal stand-in for the browser's document, and
// then plays hundreds of random problems through every mode, method, level
// and option, answering both correctly and incorrectly. It fails loudly if
// anything throws, if the generated HTML has unbalanced tags, or if text like
// "undefined" or "NaN" appears on the page.
//
// It checks behaviour, not appearance: layout, colours, focus and the Desmos
// graph still need a look in a real browser.
//
// The style is terse because it grew alongside the page. T.* gives access to
// the page's own functions and state; html.app is the last rendered work area.
const fs=require('fs');
const path=require('path');
const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const pageScript=page.match(/\n<script>\n([\s\S]*?)<\/script>\n<\/body>/)[1];
const html={};
const mk=(id)=>({id,_h:'',set innerHTML(v){html[id]=v;this._h=v},get innerHTML(){return this._h},textContent:'',value:'',hidden:false,style:{},classList:{toggle(){}},
  addEventListener(){},querySelector(sel){return null},querySelectorAll(){return[]},getBoundingClientRect(){return{left:0,top:0,width:10,height:10,bottom:10}},setAttribute(){},getAttribute(){return null},focus(){},appendChild(){}});
const els={};
globalThis.window={addEventListener(){}};globalThis.navigator={platform:'MacIntel'};
globalThis.document={getElementById:(id)=>id==='ans'||id==='wrap'||id==='dcalc'||id==='dwrap'||id==='dfallback'?null:(els[id]=els[id]||mk(id)),querySelectorAll:()=>[],createElement:()=>mk('x'),head:mk('head'),fonts:null};
globalThis.setTimeout=(f)=>0;
eval(pageScript+';globalThis.T={get S(){return S},get OPT(){return OPT},nz,frac,toNum,G,newProblem,render,checkStep,checkFinal,checkFour,checkPair,checkExpand,judge,checkSplit,checkPiece,checkFactored,finish,pick,predict,poly,def,signed}');
const bal=(h)=>{for(const t of ['div','p','table','tr','td','th','button','section','span','svg','form']){const o=(h.match(new RegExp('<'+t+'[ >]','g'))||[]).length,c=(h.match(new RegExp('</'+t+'>','g'))||[]).length;if(o!==c)throw new Error('unbalanced '+t+' '+o+'/'+c+' phase '+T.S.phase)}if(/undefined|NaN/.test(h))throw new Error('bad text in '+T.S.phase+': '+h.match(/.{40}(undefined|NaN).{40}/)[0])};

const R=()=>{T.render(true);bal(html.app)};
const graphEnd=()=>{const S=T.S;if(S.phase!=='done')throw new Error('not done: '+S.phase);R();if(/data-act="new"/.test(html.app))throw new Error('new problem shown before graph');if(!/Before you see the graph/.test(html.app))throw new Error('no graph pred');for(const q of ['gx','gy']){const L=q==='gx'?S.optsX:S.optsY;const wi=L.findIndex(o=>!o.ok);T.predict(q,String(wi));R();if(S.pred[q]||!/Not quite/.test(S.msg.text)||!/disabled/.test(html.app))throw new Error('retry '+q);if(Math.random()<0.02)console.log(S.a,S.b,'|',S.msg.text);T.predict(q,String(L.findIndex(o=>o.ok)));R()}if(!/class="graph"/.test(html.app)||!/data-act="new"/.test(html.app))throw new Error('no graph or new button')};
function foil(clean){
  T.newProblem(true);const S=T.S;bal(html.app);const want=T.poly([S.a*S.b,S.a+S.b,1]);
  if(S.level===1){
    if(!/class="letter/.test(html.app))throw new Error('L1 letters missing');
    for(const k of ['F','O','I','L']){S.active=k;S.msg=null;R();if(k==='L'&&!S.pred.L){T.predict('L','pos');R()}
      if(!clean&&k==='F'){T.checkStep('x');R()}const d=T.def(k);T.checkStep(T.signed(d.coef,d.pow));R()}
    if(!S.pred.X){T.predict('X','zero');R()}T.pick('O');T.pick('I');R();T.checkFinal(want);
  } else if(S.level===2){
    if(S.phase!=='four'||/class="letter/.test(html.app)||/class="box"/.test(html.app))throw new Error('L2 layout');
    if(!clean){T.checkFour('x^2+1');R()}
    T.checkFour('x^2+'+S.b+'x+'+S.a+'x+'+(S.a*S.b));R();
    if(S.phase==='final'){T.checkFinal(want)} 
  } else {
    if(S.phase!=='final'||/class="box"/.test(html.app))throw new Error('L3 layout');
    if(!clean){T.checkFinal('x^2+1');R()}T.checkFinal(want);
  }
  graphEnd();
}
let trace=[];
for(let i=0;i<7;i++){foil(true);trace.push(T.G.foil.level)}
for(let i=0;i<5;i++){foil(false);trace.push(T.G.foil.level)}
console.log('foil levels after each problem:',trace.join(' '));
if(trace.join('')!=='112223332211'.slice(0,12))console.log('NOTE: unexpected trace');
for(let i=0;i<300;i++){foil(Math.random()<0.7)}
T.G.mode='factor';
function factor(clean){
  T.newProblem(true);const S=T.S;bal(html.app);const a=S.a,b=S.b;
  if(S.level===1){
    if(S.phase!=='pairs')throw new Error('factor phase');
    T.checkPair('zz','1');R();
    if(!clean){T.checkPair(String(a),String(b+1));R()}
    T.checkPair(String(a),String(b));R();if(!/id="fs"/.test(html.app))throw new Error('no expand input');
    T.checkPair(String(b),String(a));
    if(!clean){T.checkExpand('x^2+1');R()}
    T.checkExpand(T.poly([a*b,a+b,1]));R();if(!/data-act="judge"/.test(html.app))throw new Error('no judge');
    if(!clean){T.judge('no');R()}
    T.judge('yes');R();if(!S.f.found||!/data-form="factored"/.test(html.app))throw new Error('not found');
  } else { if(S.phase!=='ffinal'||!/data-form="factored"/.test(html.app)||/data-form="pair"/.test(html.app))throw new Error('factor L2 layout'); }
  T.checkFactored('x+3');R();
  if(!clean){T.checkFactored('(x+'+(a+50)+')(x-'+(Math.abs(b)+50)+')');R();if(!/Your answer next to the original/.test(html.app))throw new Error('no wrong graph')}
  const f=n=>(n<0?'-':'+')+Math.abs(n);
  T.checkFactored(a===b&&Math.random()<0.5?'(x'+f(a)+')^2':'( x '+f(b)+' ) (x'+f(a)+')');
  graphEnd();
}
trace=[];for(let i=0;i<4;i++){factor(true);trace.push(T.G.factor.level)}for(let i=0;i<3;i++){factor(false);trace.push(T.G.factor.level)}
console.log('factor levels:',trace.join(' '));
for(let i=0;i<300;i++){factor(Math.random()<0.6)}
// other pair that multiplies but wrong sum
T.G.factor.level=1;T.newProblem(true);{const S=T.S;S.a=-3;S.b=7;T.checkPair('1','-21');R();T.checkExpand('x^2-20x-21');R();console.log(S.msg.text);T.judge('no');R();console.log(S.msg.text);T.checkPair('3','−7');R();T.checkExpand('x²−4x−21');T.judge('no');R();T.checkPair('-3','7');T.checkExpand('x^2+7x-3x-21');console.log(S.msg.text);T.checkExpand('x^2+4x-21');R();T.judge('yes');R();console.log(S.msg.text, S.f.found);console.log(html.app.match(/<table class="pairs">.*?<\/table>/)[0].replace(/<[^>]+>/g,' ').replace(/ +/g,' '));T.checkFactored('(x+3)(x-7)');console.log(S.msg.text);T.checkFactored('(x-3)(x+7)');console.log(S.phase);R();console.log(html.app.match(/<p class="result"[^>]*>.*?<\/p>/)[0])}

T.G.mode='foil';
function meth(m,clean){
  T.G.foil.level=1;T.G.foil.clean=0;T.G.foil.rough=0;T.G.method=m;T.newProblem(true);const S=T.S;bal(html.app);const a=S.a,b=S.b,want=T.poly([a*b,a+b,1]);
  if(/class="letter/.test(html.app))throw new Error(m+': letters shown');
  if(m==='box'){
    if(!/class="cell"/.test(html.app)||!/data-act="method"/.test(html.app))throw new Error('box layout');
    for(const k of ['L','F','I','O']){S.active=k;S.msg=null;R();if(k==='L'&&!S.pred.L){if(!/this product/.test(html.app))throw new Error('box pred wording');T.predict('L','pos');R()}
      if(!clean&&k==='F'){T.checkStep('x');R()}const d=T.def(k);T.checkStep(T.signed(d.coef,d.pow));R()}
    if(S.phase!=='pick')throw new Error('box not pick');
    if(!S.pred.X){T.predict('X','zero');R()}
    if(!/data-act="pick"/.test(html.app)||!/Tap the two cells/.test(html.app))throw new Error('box pick ui');
    T.pick('F');T.pick('O');R();T.pick('O');T.pick('I');R();
  } else {
    if(!/data-form="split"/.test(html.app)||/class="box"/.test(html.app))throw new Error('dist layout');
    T.checkSplit('','');R();
    if(!clean){T.checkSplit('x',String(-b));R();T.checkSplit('3','4');R()}
    T.checkSplit(Math.random()<0.5?'x':'1x',(b>0&&Math.random()<0.5?'+':'')+b);R();if(S.dz.stage!=='pieces'||!/id="a1"/.test(html.app)||!/id="a2"/.test(html.app))throw new Error('split failed '+b);
    T.checkPiece(T.poly([a*b,b,0]),'p2');if(S.dz.done.p2||!/id="a2"[^>]*disabled/.test(html.app))throw new Error('p2 not locked');const ord=['p1','p2'];
    for(const w of ord){const good=w==='p1'?T.poly([0,a,1]):T.poly([a*b,b,0]);
      if(!clean){T.checkPiece('x^2+99',w);R();T.checkPiece(w==='p1'?T.poly([0,-a,1]):T.poly([-a*b,b,0]),w);R();if(!/data-act="showpiece"/.test(html.app))throw new Error('no show me')}
      T.checkPiece(good,w);R();if(!S.dz.done[w])throw new Error(w+' failed')}
    if(S.phase!=='pick')throw new Error('pieces not finished');
    if(!S.pred.X){T.predict('X','zero');R()}
    T.pick('O');T.pick('I');R();
  }
  if(S.phase!=='final')throw new Error(m+' not final');
  T.checkFinal(want);graphEnd();
}
for(let i=0;i<250;i++){meth('box',Math.random()<0.6);meth('dist',Math.random()<0.6)}
T.G.method='dist';T.G.foil.level=1;T.newProblem(true);{const S=T.S;S.a=-3;S.b=-7;S.dz.stage='split';R();const txt=h=>h.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 T.checkSplit('x','-7');R();console.log(txt(html.app.match(/<div class="pieces".*?<p class="hint">/)[0]));
 T.checkPiece('x^2-3x','p1');R();console.log(S.msg.text);console.log(txt(html.app.match(/<div class="pieces".*?<p class="hint">/)[0]));T.checkPiece('-7x-21','p2');console.log(S.msg.text);T.checkPiece('-7x+21','p2');console.log(S.phase);}

// ---- options: squares only, fractions
T.G.mode='foil';T.OPT.squares=true;
for(let i=0;i<60;i++){T.G.foil.level=1+(i%3);T.G.method='foil';T.newProblem(true);if(T.S.a!==T.S.b||Math.abs(T.S.a)>25)throw new Error('squares option');}
let big=0;for(let i=0;i<200;i++){T.newProblem(true);if(Math.abs(T.S.a)>12)big++}if(!big)throw new Error('squares never exceed 12');
T.OPT.squares=false;T.OPT.fractions=true;let nfr=0;
for(let i=0;i<300;i++){const cl=Math.random()<0.6;T.G.method='foil';
  T.G.foil.level=1;T.G.foil.clean=0;T.G.foil.rough=0;foil(cl);
  if(!Number.isInteger(T.S.a)||!Number.isInteger(T.S.b))nfr++;
  meth('box',cl);meth('dist',cl);
  T.G.foil.level=2;T.G.foil.clean=0;foil(cl);T.G.foil.level=3;T.G.foil.clean=0;foil(cl);}
if(nfr<200)throw new Error('fractions rarely generated: '+nfr);
T.OPT.squares=true;for(let i=0;i<100;i++){T.G.foil.level=1;T.G.foil.clean=0;T.G.foil.rough=0;T.G.method='dist';T.newProblem(true);if(T.S.a!==T.S.b)throw new Error('fraction squares');meth('dist',true)}
T.OPT.squares=false;T.G.mode='factor';for(let i=0;i<50;i++){T.G.factor.level=1;T.newProblem(true);if(!Number.isInteger(T.S.a)||!Number.isInteger(T.S.b))throw new Error('fractions leaked into factor mode')}
T.G.mode='foil';T.G.method='foil';T.G.foil.level=1;T.newProblem(true);{const Q=T.S;Q.a=T.nz(-3/2);Q.b=T.nz(2/3);const txt=h=>h.replace(/<span class="fr"[^>]*><span[^>]*>(\d+)<\/span><span[^>]*>(\d+)<\/span><\/span>/g,'[$1/$2]').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 Q.active='O';T.render(true);console.log((html.app.match(/aria-label="[^"]*over[^"]*"/g)||[]).slice(0,3).join(' ; '));console.log(txt(html.app.match(/<div class="expr".*?<\/div>/)[0]),'|',txt(html.app.match(/<p class="prompt">.*?<\/p>/)[0]));
 for(const r of ['2/3x','2x/3','(2/3)x','0.6667x','x2/3','2/3']){Q.steps.O.done=false;Q.msg=null;T.checkStep(r);console.log('  O:',JSON.stringify(r),'->',Q.steps.O.done?'accepted':'rejected: '+(Q.msg&&Q.msg.text))}
 for(const k of ['F','I','L']){Q.active=k;const dd=T.def(k);T.checkStep(T.signed(dd.coef,dd.pow))}
 console.log('  four terms:',['F','O','I','L'].map(k=>T.signed(T.def(k).coef,T.def(k).pow)).join(' , '),'| simplified:',T.poly([T.nz(Q.a*Q.b),T.nz(Q.a+Q.b),1]));
 Q.pred.X='skip';Q.phase='pick';T.pick('O');T.pick('I');T.checkFinal('x^2 - 5/6x - 1');console.log('  final:',Q.phase);}
console.log('all ok');
