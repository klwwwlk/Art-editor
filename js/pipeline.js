import {
  IS_MOBILE,
  MAX_SIDE,
  MAX_PIXELS,
  SCMAX,
  SKIPK
} from './config.js?v=13.0.0';
import { state, defaults } from './state.js?v=13.0.0';
import { $, cloneCanvas } from './utils.js?v=12.0.0';
import { applyGeometryStage } from './stages/geometry.js?v=12.0.0';
import { applyColorStage, applyProStage } from './stages/color.js?v=12.0.0';
import { applyStylizeStage } from './stages/stylize.js?v=12.0.0';
import { applyGlitchStage } from './stages/glitch.js?v=12.0.0';
import {
  applyTextureStage,
  applyFrameStage,
  getCanvasAspect,
  clearBgBlurCache
} from './stages/texture_frame.js?v=13.0.0';
import { rawDims, buildOrientedBase } from './storage.js?v=13.0.0';
import { evaluateMaskAlpha, scheduleOverlay } from './masking.js?v=13.0.0';
import { updateCropDOM, updateSplitDOM, updatePin } from './viewport.js?v=13.0.0';

/* ========== 效果順序總管、LRU 快取與分層遮色片合成 ========== */
const SC=[];
const SCUSE=new Set();
const SKIP_SET=new Set(SKIPK);
let _neutralMaskSig=null;

export function scGet(k){
  const i=SC.findIndex(e=>e.k===k);
  if(i<0)return null;
  const e=SC.splice(i,1)[0];
  SC.push(e);
  SCUSE.add(e.c);
  return e.c;
}

export function scPut(k,c){
  c._cached=1;
  SC.push({k,c});
  SCUSE.add(c);
  while(SC.length>SCMAX){
    const i=SC.findIndex(e=>!SCUSE.has(e.c));
    if(i<0)break;
    const e=SC.splice(i,1)[0];
    e.c.width=e.c.height=0;
  }
}

export function scClear(){
  SC.forEach(e=>{e.c.width=e.c.height=0;});
  SC.length=0;
  clearBgBlurCache();
}

export const sigOf=p=>JSON.stringify(p,(k,v)=>SKIP_SET.has(k)?undefined:v);
const sigNoSeed=p=>JSON.stringify(p,(k,v)=>(k==='shatterSeed'||SKIP_SET.has(k))?undefined:v);

export function maskNeutral(p){
  if(_neutralMaskSig===null){
    const d=defaults();
    d.noiseSlider=0;
    _neutralMaskSig=sigNoSeed(d);
  }
  return sigNoSeed(p)===_neutralMaskSig;
}

export function runOrderedStages(base,p,{rk=state.RK,isMobile=IS_MOBILE,queue=state.queue}={}){
  const orderMap={
    default:['geometry','color','stylize','glitch','texture'],
    color:['color','geometry','stylize','glitch','texture'],
    glitch:['glitch','geometry','color','stylize','texture'],
    warp:['color','stylize','glitch','geometry','texture']
  };
  const seq=(orderMap[p.orderSelect||'default']||orderMap.default).slice();
  seq.splice(seq.indexOf('color')+1,0,'pro');

  const expoIdx=parseInt(p.expoSrcSelect??'-1');
  const expoImg=(expoIdx>=0&&queue[expoIdx])?queue[expoIdx].img:null;

  let cur=base;
  for(const step of seq){
    const nx=step==='geometry'?applyGeometryStage(cur,p,{rk})
      :step==='color'?applyColorStage(cur,p)
      :step==='pro'?applyProStage(cur,p,{rk})
      :step==='stylize'?applyStylizeStage(cur,p,{rk,isMobile})
      :step==='glitch'?applyGlitchStage(cur,p,{rk})
      :applyTextureStage(cur,p,{rk,expoImg});
    if(nx!==cur&&cur!==base){cur.width=0;cur.height=0;}
    cur=nx;
  }
  return cur;
}

export function computePreviewCanvasDims(artW,artH,p){
  if(state.maskEditMode||state.cropping)return[artW,artH];
  const r=p?.canvasRatioSelect||'original';
  if(r==='original')return[artW,artH];
  const aspect=getCanvasAspect(artW,artH,p);
  const longSide=Math.max(artW,artH);
  let cw,ch;
  if(aspect>=1){
    cw=longSide;ch=Math.max(1,Math.round(longSide/aspect));
  }else{
    ch=longSide;cw=Math.max(1,Math.round(longSide*aspect));
  }
  if(cw*ch>MAX_PIXELS){
    const k=Math.sqrt(MAX_PIXELS/(cw*ch));
    cw=Math.max(1,Math.round(cw*k));
    ch=Math.max(1,Math.round(ch*k));
  }
  return[cw,ch];
}

/* renderArtworkOnly: 只計算濾鏡與遮色片（不含畫框），供高解析超採樣匯出與預覽共用 */
export function renderArtworkOnly(it,w,h,cache){
  SCUSE.clear();
  const rk=Math.max(w,h)/1440;
  state.RK=rk;
  const cr=it.params.cropRect,P=it.params;
  const bk=[it.id,w,h,P.rotationSlider,P.flipH?1:0,P.flipV?1:0,cr?[cr.x,cr.y,cr.w,cr.h].join():''].join('|');
  let base=cache&&scGet('B'+bk);
  if(!base){base=buildOrientedBase(it,w,h);if(cache)scPut('B'+bk,base);}
  if(cache)state.lastPreviewBase=base;
  if(cache&&state.comparing)return{art:base,base};

  const gk='G'+bk+'|'+sigOf(P)+'|'+state.dataVer;
  let g=cache&&scGet(gk);
  if(!g){
    g=runOrderedStages(base,P,{rk,isMobile:IS_MOBILE,queue:state.queue});
    if(g===base){if(!cache)g=cloneCanvas(base);}
    else if(cache)scPut(gk,g);
  }

  let comp=g,compOwned=!cache&&g!==base;
  let acc='';
  for(const pass of[false,true])for(const m of it.masks){
    if(!!m.protect!==pass||maskNeutral(m.params))continue;
    const alphaC=evaluateMaskAlpha(m,w,h,base,bk);if(!alphaC)continue;
    if(!compOwned){
      comp=cloneCanvas(comp);
      compOwned=true;
    }
    const inp=pass?base:comp,sg=sigOf(m.params);
    const key=pass?'P'+bk+'|'+sg+'|'+state.dataVer:'U'+gk+'|'+acc+'|'+sg;
    let lo=cache&&scGet(key);
    if(!lo){
      lo=runOrderedStages(inp,m.params,{rk,isMobile:IS_MOBILE,queue:state.queue});
      if(cache&&lo!==inp)scPut(key,lo);
    }
    const t=cloneCanvas(lo),tx=t.getContext('2d');
    tx.globalCompositeOperation='destination-in';tx.drawImage(alphaC,0,0,w,h);
    comp.getContext('2d').drawImage(t,0,0);
    t.width=t.height=0;
    if(!cache&&lo!==inp){lo.width=lo.height=0;}
    if(!pass)acc+=m.id+':'+m._v+':'+sg+';';
  }

  if(!cache){
    if(!compOwned)comp=cloneCanvas(comp);
    base.width=base.height=0;
    if(g!==comp)g.width=g.height=0;
    const k=w+'x'+h;
    for(const m of it.masks)if(m._cs){
      for(const mk in m._cs)if(mk.startsWith(k)){
        m._cs[mk].width=m._cs[mk].height=0;delete m._cs[mk];
      }
    }
    return{art:comp,base:null};
  }
  return{art:comp,base};
}

export function renderFullComposition(it,w,h,cache,targetCanvasDims=null){
  const P=it.params;
  const{art,base}=renderArtworkOnly(it,w,h,cache);
  let out=art;

  // 遮色片編輯或裁切時暫時隱藏畫框確保座標 1:1 對齊；一般預覽與匯出皆完整套用畫框排版
  const applyFrame=(!state.maskEditMode&&!state.cropping)||!cache;
  const[cw,ch]=targetCanvasDims||(applyFrame?computePreviewCanvasDims(w,h,P):[w,h]);
  const frameRk=Math.max(cw,ch)/1440;

  if(applyFrame){
    const framed=applyFrameStage(out,P,{cw,ch,rk:frameRk,bgImg:it.bgImg||null,cache});
    if(framed!==out){
      if(!out._cached)out.width=out.height=0;
      out=framed;
    }
  }

  // 分割對比模式（僅預覽，左右原圖與效果皆套用相同畫框定位，100% 像素對齊）
  if(cache&&state.splitMode&&!state.maskEditMode&&!state.cropping&&base){
    const sx=Math.round(out.width*state.splitPos);
    const sp=cloneCanvas(out),spCtx=sp.getContext('2d');
    const baseFramed=applyFrame?applyFrameStage(base,P,{cw,ch,rk:frameRk,bgImg:it.bgImg||null,cache:false}):base;
    spCtx.save();spCtx.beginPath();spCtx.rect(0,0,sx,out.height);spCtx.clip();
    spCtx.drawImage(baseFramed,0,0,out.width,out.height);spCtx.restore();
    if(baseFramed!==base&&!baseFramed._cached)baseFramed.width=baseFramed.height=0;
    if(!out._cached)out.width=out.height=0;
    out=sp;
  }

  return out;
}

/* ========== 即時預覽渲染與零 GC 直方圖 ========== */
export function fitCanvas(){
  const canvas=$('stageCanvas'),overlay=$('overlayCanvas'),wrap=$('canvasWrapper');
  const w=canvas.width,h=canvas.height;if(!w||!h)return;
  const bw=wrap.clientWidth-6,bh=wrap.clientHeight-6;if(bw<=0||bh<=0)return;
  const k=Math.min(bw/w,bh/h),cw=Math.max(1,Math.floor(w*k))+'px',ch=Math.max(1,Math.floor(h*k))+'px';
  canvas.style.width=cw;canvas.style.height=ch;overlay.style.width=cw;overlay.style.height=ch;
}

let _histScratch=null,_histCtx=null;
export function drawHistogram(){
  const canvas=$('stageCanvas');
  if(!state.showHist||!canvas.width||!canvas.height)return;
  const hc=$('histCanvas'),hctx=hc.getContext('2d');
  const w=hc.width,h=hc.height;
  const sw=Math.min(160,canvas.width),sh=Math.min(120,canvas.height);
  if(!_histScratch){
    _histScratch=document.createElement('canvas');
    _histCtx=_histScratch.getContext('2d',{willReadFrequently:true});
  }
  if(_histScratch.width!==sw||_histScratch.height!==sh){
    _histScratch.width=sw;_histScratch.height=sh;
  }
  _histCtx.clearRect(0,0,sw,sh);
  _histCtx.drawImage(canvas,0,0,sw,sh);
  const d=_histCtx.getImageData(0,0,sw,sh).data;

  const bins=64,rH=new Uint32Array(bins),gH=new Uint32Array(bins),bH=new Uint32Array(bins);
  for(let i=0;i<d.length;i+=4){
    rH[d[i]>>2]++;gH[d[i+1]>>2]++;bH[d[i+2]>>2]++;
  }
  let peak=1;
  for(let i=2;i<bins-2;i++){if(rH[i]>peak)peak=rH[i];if(gH[i]>peak)peak=gH[i];if(bH[i]>peak)peak=bH[i];}
  hctx.clearRect(0,0,w,h);
  hctx.globalCompositeOperation='screen';
  const drawCh=(arr,col)=>{
    hctx.fillStyle=col;hctx.beginPath();hctx.moveTo(0,h);
    for(let i=0;i<bins;i++){
      const x=(i/(bins-1))*w,y=h-Math.min(1,arr[i]/peak)*(h-4);
      hctx.lineTo(x,y);
    }
    hctx.lineTo(w,h);hctx.closePath();hctx.fill();
  };
  drawCh(rH,'rgba(255,75,75,0.65)');
  drawCh(gH,'rgba(75,245,115,0.65)');
  drawCh(bH,'rgba(75,145,255,0.7)');
  hctx.globalCompositeOperation='source-over';
}

export function renderPreview(fast){
  const it=state.queue[state.activeIdx];
  if(!it)return;
  const canvas=$('stageCanvas');
  const[rw,rh]=rawDims(it);
  const cap=fast?(IS_MOBILE?680:1080):(IS_MOBILE?1440:2048);
  const limit=Math.min(MAX_SIDE,cap);
  let scale=1;
  if(Math.max(rw,rh)>limit)scale=limit/Math.max(rw,rh);
  if(rw*scale*rh*scale>MAX_PIXELS)scale=Math.min(scale,Math.sqrt(MAX_PIXELS/(rw*rh)));
  const pw=Math.max(1,Math.round(rw*scale)),ph=Math.max(1,Math.round(rh*scale));
  const out=renderFullComposition(it,pw,ph,true);
  const ow=out.width,oh=out.height;
  if(canvas.width!==ow)canvas.width=ow;
  if(canvas.height!==oh)canvas.height=oh;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,ow,oh);ctx.drawImage(out,0,0);
  if(!out._cached){out.width=0;out.height=0;}
  fitCanvas();
  if(state.cropping)updateCropDOM();
  if(state.splitMode)updateSplitDOM();
  if(state.showHist)drawHistogram();
  scheduleOverlay();
}

export function requestRender(fast){
  if(state.renderPending){state.wantFast=state.wantFast&&fast===true;return;}
  state.renderPending=true;state.wantFast=fast===true;
  requestAnimationFrame(()=>{
    state.renderPending=false;clearTimeout(state.fastTimer);
    renderPreview(state.wantFast);updatePin();if(state.splitMode)updateSplitDOM();
    if(state.wantFast&&!state.sliderDragging){
      state.fastTimer=setTimeout(()=>renderPreview(false),180);
    }
  });
}

export function initPipeline(){
  const wrap=$('canvasWrapper');
  if(window.ResizeObserver&&wrap){
    new ResizeObserver(()=>{
      fitCanvas();updatePin();
      if(state.cropping)updateCropDOM();
      if(state.splitMode)updateSplitDOM();
      scheduleOverlay();
    }).observe(wrap);
  }
}
