// Low strings as a phone's microphone hears them, through the tuner's Low string listener and, for
// comparison, the ordinary tuner locked to the same string. Run: node tests/lowstring_test.js
'use strict';
const fs=require('fs'),path=require('path'),web=path.join(__dirname,'..','web'),Low=require(path.join(web,'lowstring.js'));
const SR=48000,hz=m=>440*2**((m-69)/12),cents=(a,b)=>1200*Math.log2(a/b);
let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32},gauss=()=>Math.sqrt(-2*Math.log(rnd()+1e-12))*Math.cos(2*Math.PI*rnd());
// The note starts after half a second, so there's some room sound first.
function string(f1,{secs=2.6,B=1e-4,bowed=false,amp=.1,start=.5}={}){
 const x=new Float64Array(secs*SR),f0=f1/Math.sqrt(1+B);
 for(let k=1;k<=40&&k*f0<6000;k++){
  const f=k*f0*Math.sqrt(1+(bowed?0:B)*k*k),a=amp/k**(bowed?1:.9)*(bowed?1:Math.abs(Math.sin(Math.PI*k*.17))+.05),ph=rnd()*6.28,decay=bowed?0:.35+.12*k;
  for(let i=Math.round(start*SR);i<x.length;i++){const t=i/SR-start;x[i]+=a*Math.sin(2*Math.PI*f*t+ph)*Math.exp(-decay*t)*Math.min(1,t/(bowed?.12:.004))}
 }
 return x;
}
// Steep roll-off below the corner, as in a phone, then room noise that is strongest at the bottom.
function phone(x,{corner=150,noise=.0015}={}){
 const y=Float64Array.from(x);
 for(const q of [.541,1.307]){const w=2*Math.PI*corner/SR,c=Math.cos(w),al=Math.sin(w)/(2*q),a0=1+al,b0=(1+c)/2/a0,b1=-(1+c)/a0,a1=-2*c/a0,a2=(1-al)/a0;let x1=0,x2=0,y1=0,y2=0;
  for(let i=0;i<y.length;i++){const v=y[i],o=b0*v+b1*x1+b0*x2-a1*y1-a2*y2;x2=x1;x1=v;y2=y1;y1=o;y[i]=o}}
 let p0=0,p1=0,p2=0;for(let i=0;i<y.length;i++){const w=gauss();p0=.99765*p0+w*.099046;p1=.963*p1+w*.2965164;p2=.57*p2+w*1.0526913;y[i]+=noise*(p0+p1+p2+w*.1848)*.6}
 return Float32Array.from(y);
}
function listen(x,target){const l=Low.listener(SR),out=[];for(let i=0;i+128<=x.length;i+=128){const r=l.feed(x.subarray(i,i+128),hz(target));if(r)out.push({t:(i+128)/SR,...r})}return out}
(async()=>{
 globalThis.document={currentScript:{src:''}};
 const M=await new Function(fs.readFileSync(path.join(web,'polypitch.js'),'utf8')+';return createPolyPitch')()({instantiateWasm:(im,ok)=>{WebAssembly.instantiate(fs.readFileSync(path.join(web,'polypitch.wasm')),im).then(r=>ok(r.instance))}});
 // As tunerPick does with a string picked in Strings.
 function ordinary(x,target){
  M._pp_init(SR,8192,1024);const p=M._pp_input()>>2,out=[];
  for(let s=0;s+8192<=x.length;s+=1024){M.HEAPF32.set(x.subarray(s,s+8192),p);M._pp_analyse();const n=M._pp_track(s?1:0,-1),q=M._pp_ridges()>>3;let b=null;
   for(let i=0;i<n;i++){const m=M.HEAPF64[q+i*11],core=M.HEAPF64[q+i*11+1],age=M.HEAPF64[q+i*11+7];if(age<3||core<.3||Math.abs(m-target)>6)continue;if(!b||core>b.core)b={m,core}}
   out.push({t:(s+8192)/SR,hz:b&&hz(b.m)})}
  return out}
 // From half a second after the pluck: how often there's a reading, and how far out it is.
 function score(out,f){const rs=out.filter(r=>r.t>1.1),got=rs.filter(r=>r.hz),e=got.map(r=>Math.abs(cents(r.hz,f))).sort((a,b)=>a-b);return {heard:got.length/rs.length,worst:e.length?e[Math.floor(e.length*.95)]:NaN,first:(out.find(r=>r.hz&&Math.abs(cents(r.hz,f))<10)||{t:NaN}).t-.5}}
 const show=s=>`${(s.heard*100).toFixed(0).padStart(3)}% heard, within ${s.worst.toFixed(1).padStart(6)}c, first ${s.first.toFixed(2)}s`;
 let bad=0;const check=(ok,text)=>{if(!ok)bad++;console.log(ok?'  ok  ':'  FAIL',text)};
 const cases=[['bass E',28,2e-4],['bass drop D',26,2e-4],['bass low B',23,3e-4],['cello C',36,0,true],['double bass E',28,0,true],['guitar E',40,1e-4],['guitar drop D',38,1e-4],['viola C',48,5e-5]];
 console.log('In tune or a little out, phone microphone, room noise');
 for(const [name,m,B,bowed] of cases)for(const off of [0,-30]){const f=hz(m+off/100),x=phone(string(f,{B,bowed})),s=score(listen(x,m),f);check(s.heard>.9&&s.worst<4&&s.first<.8,`${name.padEnd(14)}${String(off).padStart(4)}c  ${show(s)}   | before: ${show(score(ordinary(x,m),f))}`)}
 console.log('Far out of tune');
 for(const [name,m,B,bowed] of [cases[0],cases[3],cases[5]])for(const off of [-350,-200,150,350]){const f=hz(m+off/100),s=score(listen(phone(string(f,{B,bowed})),m),f);check(s.heard>.9&&s.worst<5,`${name.padEnd(14)}${String(off).padStart(4)}c  ${show(s)}`)}
 console.log('Quiet string, and a worse microphone');
 for(const [name,m,B,bowed] of [cases[0],cases[3],cases[5]])for(const [what,a,o] of [['quiet',.02,{}],['corner 250 Hz',.06,{corner:250}]]){const f=hz(m),x=phone(string(f,{B,bowed,amp:a}),o),s=score(listen(x,m),f);check(s.heard>.8&&s.worst<6,`${name.padEnd(14)}${what.padEnd(14)} ${show(s)}   | before: ${show(score(ordinary(x,m),f))}`)}
 console.log('Silent and very quiet rooms');
 for(const [name,m,B,bowed] of [cases[0],cases[2],cases[3],cases[4],cases[5]])for(const noise of [0,1e-5,2e-4]){const f=hz(m),s=score(listen(phone(string(f,{B,bowed}),{noise}),m),f);check(s.heard>.9&&s.worst<4&&s.first<.8,`${name.padEnd(14)}noise ${String(noise).padEnd(7)} ${show(s)}`)}
 console.log('Not that string: no reading');
 const none=(name,x,m)=>{const out=listen(x,m),n=out.filter(r=>r.hz).length;check(n<=out.length*.03,`${name}: ${n} of ${out.length}`)};
 for(const m of [28,36,40])none(`room noise, listening for ${m}`,phone(new Float64Array(6*SR)),m);
 for(const o of [33,38,43])none(`bass string ${o} while listening for E`,phone(string(hz(o),{B:2e-4})),28);
 for(const o of [45,50,55,59,64,52])none(`guitar note ${o} while listening for E`,phone(string(hz(o))),40);
 for(const o of [43,50,57])none(`cello string ${o} while listening for C`,phone(string(hz(o),{bowed:true})),36);
 for(const h of [50,60])for(const m of [28,36,40]){const x=new Float64Array(5*SR);for(let i=0;i<x.length;i++)for(let k=1;k<=12;k++)x[i]+=.01/k*Math.sin(2*Math.PI*h*k*i/SR+k);none(`${h} Hz hum, listening for ${m}`,phone(x,{noise:.0003}),m)}
 for(const [o,m,bowed] of [[33,28],[38,28],[45,40],[52,40],[43,36,true],[48,36,true]])none(`silent room, note ${o} while listening for ${m}`,phone(string(hz(o),{bowed}),{noise:0}),m);
 const t0=performance.now();listen(phone(new Float64Array(5*SR)),28);console.log(`5 s of sound takes ${(performance.now()-t0).toFixed(0)} ms`);
 console.log(bad?`${bad} FAILED`:'ALL PASSED');process.exit(bad?1:0);
})();
