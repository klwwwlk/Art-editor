import {
  mulberry32,
  makeWorkCanvas,
  cloneCanvas,
  blurDraw,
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

/* ========== 藝廊畫框、五維陰影、六種背景模式與海報排版 (v13 整合版) ========== */
export function hexToRgb(hex){
  const m=/^#?([0-9a-f]{6})$/i.exec(hex||'');
  if(!m)return[0,0,0];
  const n=parseInt(m[1],16);
  return[(n>>16)&255,(n>>8)&255,n&255];
}

export function extractPalette(src,count=5){
  if(count===5&&src._pal)return src._pal;
  const s=36,t=makeWorkCanvas(s,s),x=t.getContext('2d',{willReadFrequently:true});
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
  if(count===5)src._pal=picks;
  return picks;
}

export function getCanvasAspect(imgW,imgH,p){
  const r=p?.canvasRatioSelect||'original';
  if(r==='original')return imgW/Math.max(1,imgH);
  const[a,b]=r.split(':').map(Number);
  return(a&&b)?(a/b):(imgW/Math.max(1,imgH));
}

export function computeFrameLayout(cw,ch,imgW,imgH,p){
  const fSize=p.frameSizeSlider||0;
  const showPal=p.paletteStripSelect==='on';
  const title=(p.posterTitle||'').trim(),sub=(p.posterSub||'').trim();
  const hasFooter=!!(showPal||title||sub);
  const minS=Math.min(cw,ch);
  const pad=Math.round(minS*(Math.max(fSize,hasFooter?4:0)/100));
  const extraB=hasFooter?Math.round(minS*0.075):0;

  const bLeft=pad;
  const bTop=pad;
  const bRight=Math.max(bLeft+4,cw-pad);
  const bBottom=Math.max(bTop+4,ch-pad-extraB);
  const bW=bRight-bLeft;
  const bH=bBottom-bTop;
  const bCx=(bLeft+bRight)*0.5;
  const bCy=(bTop+bBottom)*0.5;

  const fitMode=p.fitModeSelect||'contain';
  const userScale=Math.max(0.1,(p.frameImgScaleSlider??100)/100);
  const baseScale=fitMode==='cover'
    ?Math.max(bW/Math.max(1,imgW),bH/Math.max(1,imgH))
    :Math.min(bW/Math.max(1,imgW),bH/Math.max(1,imgH));
  const sc=baseScale*userScale;
  const dw=imgW*sc;
  const dh=imgH*sc;

  const offX=p.frameOffX||0;
  const offY=p.frameOffY||0;
  const cx=bCx+offX*cw;
  const cy=bCy+offY*ch;
  const dx=cx-dw*0.5;
  const dy=cy-dh*0.5;

  let clipX,clipY,clipW,clipH;
  if(fitMode==='cover'){
    const x0=Math.max(bLeft,dx),y0=Math.max(bTop,dy);
    const x1=Math.min(bRight,dx+dw),y1=Math.min(bBottom,dy+dh);
    clipX=x0;clipY=y0;clipW=Math.max(0,x1-x0);clipH=Math.max(0,y1-y0);
  }else{
    clipX=dx;clipY=dy;clipW=dw;clipH=dh;
  }

  return{
    pad,extraB,hasFooter,showPal,title,sub,
    bLeft,bTop,bRight,bBottom,bW,bH,bCx,bCy,
    fitMode,sc,dw,dh,dx,dy,cx,cy,
    clipX,clipY,clipW,clipH
  };
}

export function isFrameIdentity(src,p,cw,ch){
  return(
    cw===src.width&&
    ch===src.height&&
    ((p.rotationSlider||0)%90)===0&&
    (p.canvasRatioSelect||'original')==='original'&&
    (p.frameSizeSlider||0)===0&&
    (p.frameRadiusSlider||0)===0&&
    (p.frameImgScaleSlider??100)===100&&
    Math.abs(p.frameOffX||0)<1e-5&&
    Math.abs(p.frameOffY||0)<1e-5&&
    p.paletteStripSelect!=='on'&&
    !(p.posterTitle&&p.posterTitle.trim())&&
    !(p.posterSub&&p.posterSub.trim())
  );
}

/* 模糊背景快取（預覽拖曳圖片或調陰影時免重複高斯模糊） */
let _uidSeq=1;
let _bgCache={key:'',canvas:null};
export function clearBgBlurCache(){
  if(_bgCache.canvas){_bgCache.canvas.width=_bgCache.canvas.height=0;_bgCache.canvas=null;}
  _bgCache.key='';
}

function renderBlurredBg(bgSource,cw,ch,blurPct,rk,useCache){
  if(!bgSource._bgUid)bgSource._bgUid=_uidSeq++;
  const key=`${bgSource._bgUid}|${cw}x${ch}|${blurPct}`;
  if(useCache&&_bgCache.key===key&&_bgCache.canvas)return _bgCache.canvas;

  const sw=bgSource.naturalWidth||bgSource.width||1;
  const sh=bgSource.naturalHeight||bgSource.height||1;
  const blurPx=(blurPct/100)*64*rk;

  const out=makeWorkCanvas(cw,ch),octx=out.getContext('2d');
  octx.imageSmoothingEnabled=true;octx.imageSmoothingQuality='high';

  const expand=blurPx>0.5?Math.min(0.16,(blurPct/100)*0.16):0;
  if(blurPx>10){
    const ds=3;
    const tw=Math.max(24,Math.round(cw/ds)),th=Math.max(24,Math.round(ch/ds));
    const small=makeWorkCanvas(tw,th),sctx=small.getContext('2d');
    sctx.imageSmoothingEnabled=true;sctx.imageSmoothingQuality='high';
    const sc=Math.max(tw/sw,th/sh)*(1+expand);
    const bw=sw*sc,bh=sh*sc;
    blurDraw(sctx,bgSource,(tw-bw)*0.5,(th-bh)*0.5,bw,bh,blurPx/ds);
    octx.drawImage(small,0,0,cw,ch);
    small.width=small.height=0;
  }else{
    const sc=Math.max(cw/sw,ch/sh)*(1+expand);
    const bw=sw*sc,bh=sh*sc;
    blurDraw(octx,bgSource,(cw-bw)*0.5,(ch-bh)*0.5,bw,bh,blurPx);
  }

  if(useCache){
    if(_bgCache.canvas){_bgCache.canvas.width=_bgCache.canvas.height=0;}
    _bgCache={key,canvas:out};
  }
  return out;
}

export function applyFrameStage(src,p,{cw=src.width,ch=src.height,rk=Math.max(cw,ch)/1440,bgImg=null,cache=false}={}){
  if(isFrameIdentity(src,p,cw,ch))return src;

  const lay=computeFrameLayout(cw,ch,src.width,src.height,p);
  const rad=Math.round((p.frameRadiusSlider||0)*rk);
  const coversAll=(((p.rotationSlider||0)%90)===0&&lay.clipX<=0.5&&lay.clipY<=0.5&&lay.clipX+lay.clipW>=cw-0.5&&lay.clipY+lay.clipH>=ch-0.5&&rad<=0.5&&!lay.hasFooter);

  const colorMode=p.frameColorSelect||'white';
  const palette=(colorMode==='auto'||lay.showPal)?extractPalette(src,5):[];
  let bgCol='#ffffff',fgCol='#18181c';
  if(colorMode==='black'){bgCol='#000000';fgCol='#eeeef3';}
  else if(colorMode==='cream'){bgCol='#f3ede1';fgCol='#24201b';}
  else if(colorMode==='custom'){
    bgCol=p.bgCustomColor||'#2a2a35';
    const[cr,cg,cb]=hexToRgb(bgCol);
    fgCol=(0.299*cr+0.587*cg+0.114*cb)>135?'#141418':'#f4f4f6';
  }else if(colorMode==='auto'&&palette.length){
    const[r,g,b]=palette[0];
    bgCol=`rgb(${r},${g},${b})`;
    fgCol=(0.299*r+0.587*g+0.114*b)>135?'#141418':'#f4f4f6';
  }else if(colorMode==='blur'){
    bgCol='#141418';fgCol='#f4f4f6';
  }

  const out=makeWorkCanvas(cw,ch),ctx=out.getContext('2d');

  // 1. 繪製背景（若圖片未完全遮蔽畫布）
  if(!coversAll){
    if(colorMode==='blur'){
      const bgSrc=(bgImg&&(bgImg.naturalWidth||bgImg.width)>0)?bgImg:src;
      const blurPct=p.bgBlurSlider??40;
      const bgC=renderBlurredBg(bgSrc,cw,ch,blurPct,rk,cache);
      ctx.drawImage(bgC,0,0,cw,ch);
      if(!cache){bgC.width=bgC.height=0;}
    }else{
      ctx.fillStyle=bgCol;
      ctx.fillRect(0,0,cw,ch);
    }
  }

  // 2. 繪製五維立體陰影（濃度、模糊度、角度、距離、顏色）與圓角裁切圖片
  if(lay.clipW>0.5&&lay.clipH>0.5){
    const shAlpha=(p.frameShadowSlider??30)/100;
    const shBlur=(p.shadowBlurSlider??32)*rk;
    const shDist=(p.shadowDistSlider??12)*rk;
    const shAng=((p.shadowAngleSlider??90)*Math.PI)/180;
    const[sr,sg,sb]=hexToRgb(p.shadowColor||'#000000');

    if(!coversAll&&shAlpha>0&&(shBlur>0.2||shDist>0.2)){
      ctx.save();
      ctx.shadowColor=`rgba(${sr},${sg},${sb},${(shAlpha*0.92).toFixed(3)})`;
      ctx.shadowBlur=shBlur;
      ctx.shadowOffsetX=Math.cos(shAng)*shDist;
      ctx.shadowOffsetY=Math.sin(shAng)*shDist;
      ctx.fillStyle=`rgb(${sr},${sg},${sb})`;
      const ins=Math.min(0.75,lay.clipW*0.1,lay.clipH*0.1);
      roundRectPath(ctx,lay.clipX+ins,lay.clipY+ins,Math.max(1,lay.clipW-ins*2),Math.max(1,lay.clipH-ins*2),Math.max(0,rad-ins));
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    roundRectPath(ctx,lay.clipX,lay.clipY,lay.clipW,lay.clipH,rad);
    ctx.clip();
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(src,lay.dx,lay.dy,lay.dw,lay.dh);
    ctx.restore();
  }

  // 3. 底部博物館色票條與海報文字（選填）
  if(lay.hasFooter){
    const minS=Math.min(cw,ch);
    const footTop=lay.bBottom,footH=ch-footTop;
    if(footH>12){
      const midY=footTop+footH*0.52;
      const marginX=Math.max(lay.bLeft,Math.round(cw*0.05));
      if(lay.title||lay.sub){
        ctx.save();ctx.fillStyle=fgCol;ctx.textAlign=lay.showPal?'left':'center';ctx.textBaseline='middle';
        if(colorMode==='blur'){ctx.shadowColor='rgba(0,0,0,0.55)';ctx.shadowBlur=8*rk;}
        const tx=lay.showPal?marginX:cw*0.5;
        const fs1=Math.max(11,Math.min(footH*0.36,Math.round(minS*0.028)));
        const fs2=Math.max(9,Math.round(fs1*0.62));
        if(lay.title&&lay.sub){
          ctx.font=`700 ${fs1}px "Space Grotesk","Noto Sans TC",sans-serif`;ctx.fillText(lay.title,tx,midY-fs2*0.62);
          ctx.globalAlpha=0.72;ctx.font=`500 ${fs2}px "Space Grotesk","Noto Sans TC",sans-serif`;ctx.fillText(lay.sub,tx,midY+fs1*0.55);
        }else{
          ctx.font=`700 ${fs1}px "Space Grotesk","Noto Sans TC",sans-serif`;ctx.fillText(lay.title||lay.sub,tx,midY);
        }
        ctx.restore();
      }
      if(lay.showPal&&palette.length){
        const sw=Math.max(10,Math.min(footH*0.34,Math.round(minS*0.026))),gap=Math.round(sw*0.35);
        const totalW=palette.length*sw+(palette.length-1)*gap;
        const startX=(lay.title||lay.sub)?(cw-marginX-totalW):((cw-totalW)*0.5);
        palette.forEach((col,i)=>{
          ctx.fillStyle=`rgb(${col[0]},${col[1]},${col[2]})`;
          ctx.beginPath();ctx.arc(startX+i*(sw+gap)+sw*0.5,midY,sw*0.48,0,Math.PI*2);ctx.fill();
          ctx.strokeStyle=fgCol;ctx.globalAlpha=0.25;ctx.lineWidth=Math.max(1,rk);ctx.stroke();ctx.globalAlpha=1;
        });
      }
    }
  }
  return out;
}
