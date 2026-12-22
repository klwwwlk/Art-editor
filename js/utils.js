/* ========== 共用 DOM、色彩、畫布與數學工具 ========== */
export const $=id=>document.getElementById(id);

export const haptic=(ms=6)=>{
  try{if(navigator.vibrate)navigator.vibrate(ms);}catch(_){}
};

export function showTip(msg,ms=1600){
  const t=$('loadingTip');if(!t)return;
  t.innerText=msg;t.style.display='block';
  clearTimeout(t._tm);
  if(ms>0)t._tm=setTimeout(()=>{t.style.display='none';},ms);
}

export function paintSliderTrack(sl){
  const mn=parseFloat(sl.min),mx=parseFloat(sl.max),v=parseFloat(sl.value);
  const pct=((v-mn)/Math.max(1e-6,mx-mn))*100;
  if(mn<0&&mx>0){
    const zeroPct=((0-mn)/(mx-mn))*100;
    const lo=Math.min(zeroPct,pct),hi=Math.max(zeroPct,pct);
    sl.style.background=`linear-gradient(to right,#454552 ${lo}%,var(--acc) ${lo}%,var(--acc) ${hi}%,#454552 ${hi}%)`;
  }else{
    sl.style.background=`linear-gradient(to right,var(--acc) 0%,var(--acc) ${pct}%,#454552 ${pct}%,#454552 100%)`;
  }
}

export function showSliderHud(sl,txt){
  const hud=$('sliderHud');if(!hud)return;
  const lbl=sl.dataset.label||(sl.closest('.row')?.querySelector('label')?.textContent||'');
  hud.textContent=`${lbl}：${txt}`;
  hud.style.display='block';
  clearTimeout(hud._tm);
  hud._tm=setTimeout(()=>{hud.style.display='none';},700);
}

export function mulberry32(a){
  return function(){
    let t=a+=0x6D2B79F5;
    t=Math.imul(t^t>>>15,t|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return((t^t>>>14)>>>0)/4294967296;
  };
}

export function hslToRgb(h,s,l){
  h=((h%360)+360)%360/360;
  if(s===0){const v=Math.round(l*255);return[v,v,v];}
  const q=l<0.5?l*(1+s):l+s-l*s,p=2*l-q;
  const hue2rgb=(p,q,t)=>{
    if(t<0)t+=1;if(t>1)t-=1;
    if(t<1/6)return p+(q-p)*6*t;
    if(t<1/2)return q;
    if(t<2/3)return p+(q-p)*(2/3-t)*6;
    return p;
  };
  return[Math.round(hue2rgb(p,q,h+1/3)*255),Math.round(hue2rgb(p,q,h)*255),Math.round(hue2rgb(p,q,h-1/3)*255)];
}

export function rgbToHsl(r,g,b){
  r/=255;g/=255;b/=255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b);
  let h=0,s=0,l=(max+min)/2;
  if(max!==min){
    const d=max-min;
    s=l>0.5?d/(2-max-min):d/(max+min);
    switch(max){
      case r:h=(g-b)/d+(g<b?6:0);break;
      case g:h=(b-r)/d+2;break;
      case b:h=(r-g)/d+4;break;
    }
    h*=60;
  }
  return[h,s,l];
}

export function makeWorkCanvas(w,h){
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));
  return c;
}

export function cloneCanvas(src){
  const c=makeWorkCanvas(src.width,src.height);
  c.getContext('2d').drawImage(src,0,0);
  return c;
}

export const _hf=(()=>{
  try{return typeof document.createElement('canvas').getContext('2d').filter==='string';}
  catch(_){return false;}
})();

export function blurDraw(ctx,src,x,y,w,h,r){
  if(r<=0.4){ctx.drawImage(src,x,y,w,h);return;}
  if(_hf){ctx.filter=`blur(${r}px)`;ctx.drawImage(src,x,y,w,h);ctx.filter='none';return;}
  const f=Math.max(1,r*1.5),t=makeWorkCanvas(Math.max(1,Math.round(src.width/f)),Math.max(1,Math.round(src.height/f))),tc=t.getContext('2d');
  tc.imageSmoothingQuality='high';tc.drawImage(src,0,0,t.width,t.height);
  ctx.imageSmoothingQuality='high';ctx.drawImage(t,x,y,w,h);t.width=t.height=0;
}

export function hueRotateCanvas(c,deg,sat){
  deg=((deg%360)+360)%360;sat=sat==null?1:sat;
  if(!deg&&sat===1)return;
  const x=c.getContext('2d'),im=x.getImageData(0,0,c.width,c.height),d=im.data;
  const a=deg*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a);
  const m0=.213+cs*.787-sn*.213,m1=.715-cs*.715-sn*.715,m2=.072-cs*.072+sn*.928,
        m3=.213-cs*.213+sn*.143,m4=.715+cs*.285+sn*.140,m5=.072-cs*.072-sn*.283,
        m6=.213-cs*.213-sn*.787,m7=.715-cs*.715+sn*.715,m8=.072+cs*.928+sn*.072;
  for(let i=0;i<d.length;i+=4){
    const r=d[i],g=d[i+1],b=d[i+2];
    let nr=m0*r+m1*g+m2*b,ng=m3*r+m4*g+m5*b,nb=m6*r+m7*g+m8*b;
    if(sat!==1){const l=.299*nr+.587*ng+.114*nb;nr=l+(nr-l)*sat;ng=l+(ng-l)*sat;nb=l+(nb-l)*sat;}
    d[i]=nr;d[i+1]=ng;d[i+2]=nb;
  }
  x.putImageData(im,0,0);
}

export function getCurveLookup(chan,customCurves){
  const targetCurves=customCurves||{rgb:[{x:0,y:0},{x:1,y:1}],r:[{x:0,y:0},{x:1,y:1}],g:[{x:0,y:0},{x:1,y:1}],b:[{x:0,y:0},{x:1,y:1}]};
  const pts=[...(targetCurves[chan]||[{x:0,y:0},{x:1,y:1}])].sort((a,b)=>a.x-b.x);
  for(let i=pts.length-1;i>0;i--){if(pts[i].x-pts[i-1].x<1e-4)pts.splice(i,1);}
  const lut=new Uint8Array(256);
  const n=pts.length;
  if(n<2){for(let i=0;i<256;i++)lut[i]=i;return lut;}

  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
  const dxs=[],dys=[],ms=[];
  for(let i=0;i<n-1;i++){
    dxs.push(xs[i+1]-xs[i]);
    dys.push(ys[i+1]-ys[i]);
    ms.push(dxs[i]===0?0:dys[i]/dxs[i]);
  }
  const c1s=[ms[0]];
  for(let i=0;i<dxs.length-1;i++){
    const m=ms[i],mNext=ms[i+1];
    if(m*mNext<=0)c1s.push(0);
    else{
      const dx_=dxs[i]+dxs[i+1];
      c1s.push(3*dx_/((2*dxs[i+1]+dxs[i])/m+(dxs[i+1]+2*dxs[i])/mNext));
    }
  }
  c1s.push(ms[ms.length-1]);

  const c2s=[],c3s=[];
  for(let i=0;i<c1s.length-1;i++){
    const inv=1/dxs[i];
    const common=c1s[i]+c1s[i+1]-2*ms[i];
    c2s.push((ms[i]-c1s[i]-common)*inv);
    c3s.push(common*inv*inv);
  }

  for(let i=0;i<256;i++){
    const x=i/255;
    let y=x;
    if(x<=xs[0])y=ys[0];
    else if(x>=xs[n-1])y=ys[n-1];
    else{
      let k=0;
      for(let j=0;j<xs.length-1;j++){if(x>=xs[j]&&x<=xs[j+1]){k=j;break;}}
      const diff=x-xs[k];
      y=ys[k]+c1s[k]*diff+c2s[k]*diff*diff+c3s[k]*diff*diff*diff;
    }
    lut[i]=Math.max(0,Math.min(255,Math.round(y*255)));
  }
  return lut;
}

export function roundRectPath(ctx,x,y,w,h,r){
  r=Math.min(r,w/2,h/2);
  ctx.beginPath();
  ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
