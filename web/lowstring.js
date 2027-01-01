// Listens for one low string and nothing else. A phone's microphone hardly hears the bottom note of a
// bass, cello or guitar, so the pitch is worked out from the whole series of overtones, which it does
// hear, over a longer stretch of sound than the rest of the app uses. Only pitches within reach of the
// chosen string are considered, and another string, mains hum or noise gives no reading at all.
// Shared by the app and its tests.
(function(root){
'use strict';
const RATE=4000,WIN=.6,FIRST=.35,EVERY=.1,REACH=400,KMAX=16,FLO=35,FHI=1300;
// A partial counts once it's this far above the background around it.
const CLEAR=4,FAINTEST=.002,LEAK=3,MIN_PARTIALS=3,EXPLAINED=.6,ODD_ONES=.12,ONE_FAMILY=.85,AGREE=20,MAINS_HZ=.4,MAINS_WAIT=12,MAINS_DRIFT=.06;
// Wound strings have overtones a little sharp of the series. Typical, and the most that's believable.
const STRETCH=[0,1e-4,3e-4],STRETCH_USUAL=1e-4,STRETCH_MAX=6e-4;
const cents=(a,b)=>1200*Math.log2(a/b);
function fft(re,im){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
 for(let len=2;len<=n;len<<=1){
  const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a),half=len>>1;
  for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<half;j++){const p=i+j,q=p+half,vr=re[q]*cr-im[q]*ci,vi=re[q]*ci+im[q]*cr;re[q]=re[p]-vr;im[q]=im[p]-vi;re[p]+=vr;im[p]+=vi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}
 }
}
// x: samples at the low rate sr, all under one window. target: the string's pitch in Hz.
// known: the pitch it was just heard at, if it was. Returns its pitch, or null when this isn't that string.
function read(x,sr,target,known){
 const N=x.length;let pad=1;while(pad<N*4)pad<<=1;
 const re=new Float64Array(pad),im=new Float64Array(pad);
 let mean=0;for(const v of x)mean+=v/N;
 for(let n=0;n<N;n++)re[n]=(x[n]-mean)*(.5-.5*Math.cos(2*Math.PI*(n+.5)/N));
 fft(re,im);
 const df=sr/pad,top=Math.min(pad>>1,Math.ceil((FHI+80)/df)),M=new Float64Array(top);
 for(let i=0;i<top;i++)M[i]=Math.hypot(re[i],im[i]);
 // The background at each place is the middle value around it, which a few narrow partials can't lift.
 // In a silent room it's set by the loudest partial instead.
 let loudest=0;for(const v of M)if(v>loudest)loudest=v;
 const hop=Math.round(20/df),reach=Math.round(60/df),floors=[];
 for(let c=0;c<top+hop;c+=hop){const a=Array.from(M.subarray(Math.max(Math.round(20/df),c-reach),Math.min(top,Math.max(c,Math.round(20/df)+1)+reach))).sort((p,q)=>p-q);floors.push(Math.max(a[a.length>>1]||0,loudest*FAINTEST)+1e-9)}
 const over=new Float64Array(top);
 for(let i=0;i<top;i++){const q=i/hop,j=Math.floor(q),t=q-j,f=floors[j]*(1-t)+(floors[j+1]||floors[j])*t;over[i]=Math.max(0,Math.log(M[i]/f/CLEAR))}
 const at=f=>{const b=f/df,i=Math.floor(b),t=b-i;return i<1||i+1>=top?0:Math.min(3.5,over[i]*(1-t)+over[i+1]*t)};
 // Every clear peak, each placed by a parabola through its top three points.
 let peaks=[];const lo=Math.max(2,Math.ceil(FLO/df)),hi=Math.min(top-2,Math.floor(FHI/df));
 for(let i=lo;i<hi;i++){
  if(!(over[i]>0&&M[i]>M[i-1]&&M[i]>=M[i+1]))continue;
  const a=Math.log(M[i-1]),b=Math.log(M[i]),c=Math.log(M[i+1]),off=(a-c)/(2*(a-2*b+c));
  peaks.push({f:(i+(Math.abs(off)<1?off:0))*df,w:Math.min(3.5,over[i]),m:M[i]});
 }
 // The window puts faint ripples either side of every partial, which fall away with distance. Without
 // room noise to cover them they'd pass for other sounds.
 const all=peaks,width=sr/N;
 peaks=all.filter(p=>!all.some(o=>{const d=Math.abs(o.f-p.f)/width;return o.m>p.m&&d>1.2&&p.m<o.m*LEAK/(Math.PI*d*(d*d-1))}));
 if(peaks.length<MIN_PARTIALS)return null;
 // The pitch near the string whose overtones, taken together, stand out most.
 let best=0,f0=0,B=0;
 for(const s of STRETCH)for(let c=-REACH;c<=REACH;c+=2){
  const f=target*2**(c/1200);let v=0;
  for(let k=1;k<=KMAX;k++){const p=k*f*Math.sqrt(1+s*k*k);if(p>FHI)break;v+=at(p)}
  if(v>best){best=v;f0=f;B=s}
 }
 if(!best)return null;
 // Then fitted to the peaks themselves: (f/k)² rises in a straight line with k².
 let used=[];
 for(const tol of [30,15,10]){
  used=[];
  for(let k=1;k<=KMAX;k++){
   const p=k*f0*Math.sqrt(1+B*k*k);if(p>FHI)break;
   let q=null;for(const o of peaks)if(Math.abs(cents(o.f,p))<Math.max(tol,cents(p+.6,p))&&(!q||o.m>q.m))q=o;
   if(q)used.push({k,f:q.f,w:q.w,m:q.m});
  }
  if(used.length<MIN_PARTIALS)return null;
  const y0=f0*f0;let a=0,b=0,c=0,d=0,e=0;
  for(const o of used){const w=o.w*o.w*o.k*o.k,x1=o.k*o.k,y=(o.f/o.k)**2/y0;a+=w;b+=w*x1;c+=w*x1*x1;d+=w*y;e+=w*x1*y}
  // A light pull towards the usual stretch, for when too few overtones are heard to tell.
  const pull=used.reduce((s,o)=>s+o.w*o.w,0)*2e3;c+=pull;e+=pull*STRETCH_USUAL;
  const det=a*c-b*b;let base=(c*d-b*e)/det,slope=(a*e-b*d)/det;
  B=slope/base;if(!(B>=0&&B<=STRETCH_MAX)){B=Math.max(0,Math.min(STRETCH_MAX,B||0));let n=0,g=0;for(const o of used){const w=o.w*o.w*o.k*o.k;n+=w*(o.f/o.k)**2/y0/(1+B*o.k*o.k);g+=w}base=n/g}
  f0*=Math.sqrt(base);
 }
 const hz=f0*Math.sqrt(1+B);
 if(Math.abs(cents(hz,target))>REACH+10)return null;
 // Most of what's sounding, as far up as its overtones were followed, has to belong to this string,
 const reachHz=(KMAX+.5)*f0,total=peaks.reduce((s,o)=>s+(o.f<reachHz?o.w:0),0),mine=used.reduce((s,o)=>s+o.w,0);
 if(mine<total*EXPLAINED)return null;
 // and not just every second or third overtone, which would be a higher note's whole series.
 for(const d of [2,3,4,5])if(used.reduce((s,o)=>s+(o.k%d?0:o.w),0)>mine*ONE_FAMILY)return null;
 // A chord implies a low note nobody is playing, but leaves gaps: few of these overtones are there.
 // A string already heard may fade to its last few, so it needn't prove this again.
 if(!(known&&Math.abs(cents(hz,known))<50)&&used.reduce((s,o)=>s+([1,5,7,11,13].includes(o.k)?o.w:0),0)<mine*ODD_ONES)return null;
 const mains=[50,60].some(h=>used.every(o=>Math.abs(o.f-h*Math.round(o.f/h))<MAINS_HZ));
 return {hz,cents:cents(hz,target),partials:used.length,level:Math.sqrt(used.reduce((s,o)=>s+o.m*o.m,0)),mains};
}
// Follows the sound as it arrives, thinned to a low rate first. feed returns null until there's news:
// {hz} for a reading, or {lost:true,sound} when the string isn't there, with whether anything is.
function listener(sr){
 const D=Math.max(1,Math.floor(sr/RATE)),rate=sr/D,half=D*6,taps=new Float64Array(half*2+1),cut=1600/sr;
 let sum=0;for(let i=-half;i<=half;i++){const s=i?Math.sin(2*Math.PI*cut*i)/(Math.PI*i):2*cut;sum+=taps[i+half]=s*(.5+.5*Math.cos(Math.PI*i/(half+1)))}
 for(let i=0;i<taps.length;i++)taps[i]/=sum;
 const raw=new Float32Array(taps.length),size=Math.round(WIN*rate),buf=new Float32Array(size),every=Math.round(EVERY*rate);
 let rw=0,phase=0,write=0,filled=0,due=0,last=[],quiet=1e-4,mainsLog=[],aim=0;
 function reading(target){
  const n=Math.min(size,filled),x=new Float32Array(n);let e=0;
  for(let i=0;i<n;i++){const v=x[i]=buf[(write-n+i+size)%size];e+=v*v}
  const rms=Math.sqrt(e/n);quiet=Math.min(rms,quiet*1.01+1e-7);
  const before=last.filter(Boolean).pop();let r=read(x,rate,target,before&&before.hz);
  if(r&&r.mains){
   // Hum never changes; a string on the same pitch swells or dies away.
   if(filled===size)mainsLog.push(r.level);if(mainsLog.length>MAINS_WAIT)mainsLog.shift();
   if(mainsLog.length<MAINS_WAIT||Math.max(...mainsLog)/Math.min(...mainsLog)<1+MAINS_DRIFT)r=null;
  }else mainsLog=[];
  last.push(r);if(last.length>3)last.shift();
  // Two readings have to agree, and the middle one of the last three is shown.
  const got=last.filter(Boolean).map(o=>o.hz).sort((a,b)=>a-b);
  if(!r||got.length<2||!last.some(o=>o&&o!==r&&Math.abs(cents(o.hz,r.hz))<AGREE))return {lost:true,sound:rms>quiet*3&&rms>3e-4};
  return {hz:got.length>2?got[1]:r.hz,partials:r.partials};
 }
 return {
  feed(a,target){
   if(target!==aim){aim=target;last=[];mainsLog=[]}
   let out=null;
   for(let i=0;i<a.length;i++){
    raw[rw]=a[i];rw=(rw+1)%raw.length;
    if(++phase<D)continue;phase=0;
    let v=0;for(let j=0,p=rw;j<taps.length;j++){v+=raw[p]*taps[j];if(++p===raw.length)p=0}
    buf[write]=v;write=(write+1)%size;filled=Math.min(size,filled+1);
    if(++due>=every&&filled>=FIRST*rate){due=0;out=reading(target)}
   }
   return out;
  }
 };
}
root.PolyLow={read,listener,REACH};
if(typeof module!=='undefined')module.exports=root.PolyLow;
})(typeof self!=='undefined'?self:this);
