import {
  IS_MOBILE,
  MAX_SIDE,
  MAX_PIXELS,
  SCMAX,
  SKIPK
} from './config.js?v=12.0.0';
import { state, defaults } from './state.js?v=12.0.0';
import { $, makeWorkCanvas, cloneCanvas } from './utils.js?v=12.0.0';
import { applyGeometryStage } from './stages/geometry.js?v=12.0.0';
import { applyColorStage, applyProStage } from './stages/color.js?v=12.0.0';
import { applyStylizeStage } from './stages/stylize.js?v=12.0.0';
import { applyGlitchStage } from './stages/glitch.js?v=12.0.0';
import { applyTextureStage, applyFrameStage } from './stages/texture_frame.js?v=12.0.0';
import { rawDims, buildOrientedBase } from './storage.js?v=12.0.0';
import { evaluateMaskAlpha, scheduleOverlay } from './masking.js?v=12.0.0';
import { updateCropDOM, updateSplitDOM, updatePin } from './viewport.js?v=12.0.0';

/* ========== 效果順序總管、LRU 快取與分層遮色片合成 ========== */
const SC=[];
const SCUSE=new Set();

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
}

export const sigOf=p=>JSON.stringify(p,(k,v)=>SKIPK.includes(k)?undefined:v);

export function maskNeutral(p){
  const d=defaults();
  d.noiseSlider=0;
  d.shatterSeed=p.shatterSeed;
  return sigOf(p)===sigOf(d);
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

export function renderFullComposition(it,w,h,cache){
  SCUSE.clear();
  const rk=Math.max(w,h)/1440;
  state.RK=rk;
  const cr=it.params.cropRect,P=it.params;
  const bk=[it.id,w,h,P.rotationSlider,P.flipH?1:0,P.flipV?1:0,cr?[cr.x,cr.y,cr.w,cr.h].join():''].join('|');
  let base=cache&&scGet('B'+bk);
  if(!base){base=buildOrientedBase(it,w,h);if(cache)scPut('B'+bk,base);}
  if(cache)state.lastPreviewBase=base;
  if(cache&&state.comparing)return base; // 匯出時絕不誤出原圖

  const gk='G'+bk+'|'+sigOf(P)+'|'+state.dataVer;
  let g=cache&&scGet(gk);
  if(!g){
    g=runOrderedStages(base,P,{rk,isMobile:IS_MOBILE,queue:state.queue});
    if(g===base){if(!cache)g=cloneCanvas(base);}
    else if(cache)scPut(gk,g);
  }
  let comp=cloneCanvas(g),cctx=comp.getContext('2d');
  let acc='';
  for(const pass of[false,true])for(const m of it.masks){
    if(!!m.protect!==pass||maskNeutral(m.params))continue;
    const alphaC=evaluateMaskAlpha(m,w,h,base,bk);if(!alphaC)continue;
    const inp=pass?base:comp,sg=sigOf(m.params);
    const key=pass?'P'+bk+'|'+sg+'|'+state.dataVer:'U'+gk+'|'+acc+'|'+sg;
    let lo=cache&&scGet(key);
    if(!lo){
      lo=runOrderedStages(inp,m.params,{rk,isMobile:IS_MOBILE,queue:state.queue});
      if(cache&&lo!==inp)scPut(key,lo);
    }
    const t=cloneCanvas(lo),tx=t.getContext('2d');
    tx.globalCompositeOperation='destination-in';tx.drawImage(alphaC,0,0,w,h);
    cctx.drawImage(t,0,0);t.width=t.height=0;
    if(!cache&&lo!==inp){lo.width=lo.height=0;}
    if(!pass)acc+=m.id+':'+m._v+':'+sg+';';
  }

  // 遮色片編輯時暫時隱藏畫框確保筆刷座標 1:1 對齊，離開編輯或匯出時自動套用藝廊畫框
  if(!state.maskEditMode||!cache){
    const framed=applyFrameStage(comp,P,{rk});
    if(framed!==comp){comp.width=comp.height=0;comp=framed;}
  }

  // 分割對比模式（僅預覽）
  if(cache&&state.splitMode&&!state.maskEditMode&&!state.cropping){
    const sx=Math.round(w*state.splitPos);
    const sp=cloneCanvas(comp),spCtx=sp.getContext('2d');
    spCtx.save();spCtx.beginPath();spCtx.rect(0,0,sx,h);spCtx.clip();
    spCtx.drawImage(base,0,0,w,h);spCtx.restore();
    comp.width=comp.height=0;comp=sp;
  }

  if(!cache){
    base.width=base.height=0;g.width=g.height=0;
    const k=w+'x'+h;
    for(const m of it.masks)if(m._cs){
      for(const mk in m._cs)if(mk.startsWith(k)){
        m._cs[mk].width=m._cs[mk].height=0;delete m._cs[mk];
      }
    }
  }
  return comp;
}

/* ========== 即時預覽渲染與直方圖 ========== */
export function fitCanvas(){
  const canvas=$('stageCanvas'),overlay=$('overlayCanvas'),wrap=$('canvasWrapper');
  const w=canvas.width,h=canvas.height;if(!w||!h)return;
  const bw=wrap.clientWidth-6,bh=wrap.clientHeight-6;if(bw<=0||bh<=0)return;
  const k=Math.min(bw/w,bh/h),cw=Math.max(1,Math.floor(w*k))+'px',ch=Math.max(1,Math.floor(h*k))+'px';
  canvas.style.width=cw;canvas.style.height=ch;overlay.style.width=cw;overlay.style.height=ch;
}

export function drawHistogram(){
  const canvas=$('stageCanvas');
  if(!state.showHist||!canvas.width||!canvas.height)return;
  const hc=$('histCanvas'),hctx=hc.getContext('2d');
  const w=hc.width,h=hc.height;
  const sw=Math.min(160,canvas.width),sh=Math.min(120,canvas.height);
  const tmp=makeWorkCanvas(sw,sh),tctx=tmp.getContext('2d');
  tctx.drawImage(canvas,0,0,sw,sh);
  const d=tctx.getImageData(0,0,sw,sh).data;
  tmp.width=tmp.height=0;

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
  if(canvas.width!==pw)canvas.width=pw;
  if(canvas.height!==ph)canvas.height=ph;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,pw,ph);ctx.drawImage(out,0,0);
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
