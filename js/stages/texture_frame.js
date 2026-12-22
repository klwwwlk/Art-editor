import {
  mulberry32,
  makeWorkCanvas,
  cloneCanvas,
  roundRectPath
} from '../utils.js?v=12.0.0';

/* ========== 氛圍、多重曝光與紋理階段 ========== */
export function applyTextureStage(src,p,{rk=1,expoImg=null}={}){
  let cur=src;
  const w=cur.width,h=cur.height;

  const expoMix=(p.expoMixSlider||0)/100;
  if(expoImg&&expoMix>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const bm=p.expoBlendSelect||'screen';
    ctx.globalCompositeOperation=bm==='normal'?'source-over':bm;ctx.globalAlpha=expoMix;
    const iw=expoImg.naturalWidth||expoImg.width,ih=expoImg.naturalHeight||expoImg.height,k=Math.max(w/iw,h/ih);
    ctx.drawImage(expoImg,(w-iw*k)/2,(h-ih*k)/2,iw*k,ih*k);
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const scanAmt=(p.scanSlider||0)/100,paperAmt=(p.paperSlider||0)/100,noiseAmt=(p.noiseSlider||0)/100,vigAmt=(p.vignetteSlider||0)/100,leakAmt=(p.leakSlider||0)/100;
  if(!scanAmt&&!paperAmt&&!noiseAmt&&!vigAmt&&!leakAmt)return cur;

  const out=cloneCanvas(cur),ctx=out.getContext('2d');
  if(paperAmt>0||noiseAmt>0){
    const id=ctx.getImageData(0,0,w,h),d=id.data;
    const rnd=mulberry32(Math.floor((p.shatterSeed||0.5)*1e6)+333);
    const nStr=noiseAmt*55,pStr=paperAmt*34;
    for(let y=0;y<h;y++){
      const fiberY=Math.sin(y*0.35/rk)*0.5;
      for(let x=0;x<w;x++){
        const i=(y*w+x)*4;let delta=0;
        if(nStr>0)delta+=(rnd()-0.5)*nStr;
        if(pStr>0)delta+=(Math.sin(x*0.28/rk+fiberY)+Math.cos((y*0.42+x*0.07)/rk))*0.5*pStr;
        d[i]=Math.max(0,Math.min(255,d[i]+delta));
        d[i+1]=Math.max(0,Math.min(255,d[i+1]+delta));
        d[i+2]=Math.max(0,Math.min(255,d[i+2]+delta));
      }
    }
    ctx.putImageData(id,0,0);
  }
  if(scanAmt>0){
    ctx.fillStyle=`rgba(0,0,0,${scanAmt*0.55})`;
    const sp=Math.max(3,Math.round(3*rk)),th=Math.max(1,Math.round(rk));
    for(let y=0;y<h;y+=sp)ctx.fillRect(0,y,w,th);
  }
  if(leakAmt>0){
    const lh=p.leakHueSlider??20;
    const g=ctx.createLinearGradient(0,0,w*0.85,h*0.75);
    g.addColorStop(0,`hsla(${lh},95%,58%,${leakAmt*0.75})`);
    g.addColorStop(0.45,`hsla(${(lh+28)%360},90%,52%,${leakAmt*0.32})`);
    g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.globalCompositeOperation='screen';ctx.fillStyle=g;ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation='source-over';
  }
  if(vigAmt>0){
    const r=Math.hypot(w,h)*0.5;
    const g=ctx.createRadialGradient(w*0.5,h*0.5,r*(1-vigAmt*0.65),w*0.5,h*0.5,r);
    g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,`rgba(0,0,0,${Math.min(0.95,vigAmt*0.92)})`);
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  }

  if(cur!==src){cur.width=0;cur.height=0;}
  return out;
}

/* ========== 藝廊畫框、自動取色色票條與海報排版 ========== */
export function extractPalette(src,count=5){
  const s=36,t=makeWorkCanvas(s,s),x=t.getContext('2d');
  x.drawImage(src,0,0,s,s);
  const d=x.getImageData(0,0,s,s).data;t.width=t.height=0;
  const buckets=new Map();
  for(let i=0;i<d.length;i+=4){
    const qr=d[i]>>5,qg=d[i+1]>>5,qb=d[i+2]>>5,k=(qr<<6)|(qg<<3)|qb;
    let b=buckets.get(k);
    if(!b){b={c:0,r:0,g:0,b:0};buckets.set(k,b);}
    b.c++;b.r+=d[i];b.g+=d[i+1];b.b+=d[i+2];
  }
  const sorted=[...buckets.values()].sort((a,b)=>b.c-a.c).map(b=>[Math.round(b.r/b.c),Math.round(b.g/b.c),Math.round(b.b/b.c)]);
  const picks=[];
  for(const col of sorted){
    if(picks.every(p=>Math.hypot(p[0]-col[0],p[1]-col[1],p[2]-col[2])>42))picks.push(col);
    if(picks.length>=count)break;
  }
  while(picks.length<count&&sorted.length)picks.push(sorted[picks.length%sorted.length]);
  return picks;
}

export function applyFrameStage(src,p,{rk=1}={}){
  const fSize=p.frameSizeSlider||0;
  const showPal=p.paletteStripSelect==='on';
  const title=(p.posterTitle||'').trim(),sub=(p.posterSub||'').trim();
  if(!fSize&&!showPal&&!title&&!sub)return src;

  const w=src.width,h=src.height,minS=Math.min(w,h);
  const style=p.frameStyleSelect||'gallery',colorMode=p.frameColorSelect||'white';
  const pad=Math.round(minS*(Math.max(fSize,showPal||title||sub?4:0)/100));
  const padT=style==='cinema'?Math.round(h*(fSize/100)*0.9):pad;
  const padLR=style==='cinema'?0:pad;
  const extraB=(style==='polaroid'?Math.round(pad*1.5):0)+((showPal||title||sub)?Math.round(minS*0.075):0);
  const padB=style==='cinema'?Math.max(padT,extraB):pad+extraB;

  const palette=(colorMode==='auto'||showPal)?extractPalette(src,5):[];
  let bgCol='#f7f7f5',fgCol='#18181c';
  if(colorMode==='cream'){bgCol='#f3ede1';fgCol='#24201b';}
  else if(colorMode==='black'){bgCol='#111114';fgCol='#eeeef3';}
  else if(colorMode==='auto'&&palette.length){
    const[r,g,b]=palette[0];
    bgCol=`rgb(${r},${g},${b})`;
    const lum=0.299*r+0.587*g+0.114*b;
    fgCol=lum>135?'#141418':'#f4f4f6';
  }

  const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
  ctx.fillStyle=bgCol;ctx.fillRect(0,0,w,h);

  const availW=Math.max(10,w-padLR*2),availH=Math.max(10,h-padT-padB);
  const sc=Math.min(availW/w,availH/h);
  const dw=Math.round(w*sc),dh=Math.round(h*sc);
  const dx=Math.round((w-dw)*0.5),dy=Math.round(padT+(availH-dh)*0.5);
  const rad=Math.round((p.frameRadiusSlider||0)*rk),shAmt=(p.frameShadowSlider||0)/100;

  ctx.save();
  if(shAmt>0&&padLR>0){
    ctx.shadowColor=`rgba(0,0,0,${(0.45*shAmt).toFixed(2)})`;
    ctx.shadowBlur=Math.round(32*rk*shAmt);
    ctx.shadowOffsetY=Math.round(10*rk*shAmt);
    ctx.fillStyle=bgCol;
    roundRectPath(ctx,dx,dy,dw,dh,rad);ctx.fill();
  }
  ctx.restore();

  ctx.save();
  roundRectPath(ctx,dx,dy,dw,dh,rad);ctx.clip();
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(src,dx,dy,dw,dh);
  ctx.restore();

  // 底部博物館色票條與海報文字
  const footTop=dy+dh,footH=h-footTop;
  if(footH>14){
    const midY=footTop+footH*0.52;
    const marginX=Math.max(dx,Math.round(w*0.05));
    if(title||sub){
      ctx.save();ctx.fillStyle=fgCol;ctx.textAlign=showPal?'left':'center';ctx.textBaseline='middle';
      const tx=showPal?marginX:w*0.5;
      const fs1=Math.max(11,Math.min(footH*0.36,Math.round(minS*0.028)));
      const fs2=Math.max(9,Math.round(fs1*0.62));
      if(title&&sub){
        ctx.font=`700 ${fs1}px "Space Grotesk","Noto Sans TC",sans-serif`;ctx.fillText(title,tx,midY-fs2*0.62);
        ctx.globalAlpha=0.68;ctx.font=`500 ${fs2}px "Space Grotesk","Noto Sans TC",sans-serif`;ctx.fillText(sub,tx,midY+fs1*0.55);
      }else{
        ctx.font=`700 ${fs1}px "Space Grotesk","Noto Sans TC",sans-serif`;ctx.fillText(title||sub,tx,midY);
      }
      ctx.restore();
    }
    if(showPal&&palette.length){
      const sw=Math.max(10,Math.min(footH*0.34,Math.round(minS*0.026))),gap=Math.round(sw*0.35);
      const totalW=palette.length*sw+(palette.length-1)*gap;
      const startX=(title||sub)?(w-marginX-totalW):((w-totalW)*0.5);
      palette.forEach((col,i)=>{
        ctx.fillStyle=`rgb(${col[0]},${col[1]},${col[2]})`;
        ctx.beginPath();ctx.arc(startX+i*(sw+gap)+sw*0.5,midY,sw*0.48,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle=fgCol;ctx.globalAlpha=0.22;ctx.lineWidth=Math.max(1,rk);ctx.stroke();ctx.globalAlpha=1;
      });
    }
  }
  return out;
}
