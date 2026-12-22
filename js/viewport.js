import { PICK_BTNS } from './config.js?v=12.0.0';
import { state, getCurrentParams } from './state.js?v=12.0.0';
import { $, haptic, showTip } from './utils.js?v=12.0.0';
import { rawDims, pushHist } from './storage.js?v=12.0.0';
import { requestRender, renderPreview, drawHistogram } from './pipeline.js?v=12.0.0';
import {
  activeComp,
  syncMaskUI,
  scheduleOverlay,
  cancelTentativeMaskStroke
} from './masking.js?v=12.0.0';
import { loadUI, updateBadge, updateFlipBtns, updateRailDots } from './ui.js?v=12.0.0';
import { updateExportInfo } from './export.js?v=12.0.0';

/* ========== 視埠縮放平移、分割對比、中心點選/吸色與裁切旋轉 ========== */
export function updateSplitDOM(){
  const sl=$('splitLine');if(!sl)return;
  if(!state.splitMode||!state.queue.length||state.cropping||state.maskEditMode){sl.style.display='none';return;}
  const c=$('stageCanvas').getBoundingClientRect(),w=$('canvasWrapper').getBoundingClientRect();
  sl.style.display='block';
  sl.style.left=(c.left-w.left+c.width*state.splitPos)+'px';
  sl.style.top=(c.top-w.top)+'px';
  sl.style.height=c.height+'px';
}

export function updatePin(){
  const pin=$('symPin'),it=state.queue[state.activeIdx];
  if(!state.pickTarget||state.pickTarget==='color'||!it){pin.style.display='none';return;}
  const c=$('stageCanvas').getBoundingClientRect(),w=$('canvasWrapper').getBoundingClientRect(),p=getCurrentParams();
  pin.style.display='block';
  const cxKey=state.pickTarget+'CxSlider',cyKey=state.pickTarget+'CySlider';
  pin.style.left=(c.left-w.left+c.width*(p[cxKey]!==undefined?p[cxKey]:50)/100)+'px';
  pin.style.top=(c.top-w.top+c.height*(p[cyKey]!==undefined?p[cyKey]:50)/100)+'px';
}

export function updateCanvasTransform(){
  const canvas=$('stageCanvas'),overlay=$('overlayCanvas');
  const t=`translate(${state.panX}px, ${state.panY}px) scale(${state.zoomScale})`;
  canvas.style.transform=t;
  overlay.style.transform='translate(-50%,-50%) '+t;
  if(state.zoomScale!==state.lastOvZoom){state.lastOvZoom=state.zoomScale;scheduleOverlay();}
  $('zoomResetBtn').innerText=Math.round(state.zoomScale*100)+'%';
  updatePin();if(state.cropping)updateCropDOM();if(state.splitMode)updateSplitDOM();
}

export function toggleSplitMode(){
  if(!state.queue[state.activeIdx])return;
  if(state.maskEditMode){state.maskEditMode=false;syncMaskUI();loadUI();}
  cancelCrop();
  state.splitMode=!state.splitMode;
  $('tbSplit').classList.toggle('on',state.splitMode);
  if($('splitBtn'))$('splitBtn').classList.toggle('on',state.splitMode);
  updateSplitDOM();requestRender();haptic();
}

export function togglePickMode(target,btn){
  const canvas=$('stageCanvas');
  const prev=state.pickTarget;
  document.querySelectorAll('.picking-btn').forEach(b=>b.classList.remove('on'));
  canvas.classList.remove('picking');
  if(prev===target){state.pickTarget=null;updatePin();return;}
  if(state.maskEditMode){state.maskEditMode=false;syncMaskUI();loadUI();}
  cancelCrop(false);
  state.pickTarget=target;
  if(btn)btn.classList.add('on');
  canvas.classList.add('picking');
  updatePin();
  showTip(target==='color'?'點擊畫面吸取目標色彩':'點擊畫面設定中心點');
}

/* ========== 裁切與旋轉 ========== */
export function fullAspect(){
  const it=state.queue[state.activeIdx];if(!it)return 1;
  const[a,b]=rawDims(it,true);return a/Math.max(1,b);
}

export function getRatioValue(){
  const r=$('cropRatioSelect').value;
  if(r==='free')return 0;
  if(r==='original'){
    const it=state.queue[state.activeIdx];if(!it)return 0;
    const[rw,rh]=rawDims(it,true);return rw/Math.max(1,rh);
  }
  const[a,b]=r.split(':').map(Number);
  return a&&b?a/b:0;
}

export function updateCropDOM(){
  const cropOverlay=$('cropOverlay');
  if(!state.cropping){cropOverlay.style.display='none';return;}
  const c=$('stageCanvas').getBoundingClientRect(),w=$('canvasWrapper').getBoundingClientRect();
  cropOverlay.style.display='block';
  cropOverlay.style.left=(c.left-w.left+c.width*state.cropBox.x)+'px';
  cropOverlay.style.top=(c.top-w.top+c.height*state.cropBox.y)+'px';
  cropOverlay.style.width=(c.width*state.cropBox.w)+'px';
  cropOverlay.style.height=(c.height*state.cropBox.h)+'px';
}

export function enforceCropRatio(){
  const canvas=$('stageCanvas'),ratio=getRatioValue();
  if(!ratio||!canvas.width||!canvas.height)return;
  const imgAspect=fullAspect(),normRatio=ratio/imgAspect;
  let w=state.cropBox.w,h=w/normRatio;
  if(h>1){h=1;w=h*normRatio;}
  if(w>1){w=1;h=w/normRatio;}
  state.cropBox.w=Math.max(0.05,w);state.cropBox.h=Math.max(0.05,h);
  state.cropBox.x=Math.max(0,Math.min(1-state.cropBox.w,state.cropBox.x));
  state.cropBox.y=Math.max(0,Math.min(1-state.cropBox.h,state.cropBox.y));
}

export function cancelCrop(discardBackup=false){
  const it=state.queue[state.activeIdx];
  const cropOverlay=$('cropOverlay'),toggleCropBtn=$('toggleCropBtn'),applyCropBtn=$('applyCropBtn');
  if(state.cropping&&!discardBackup&&it&&state.savedCropBackup){
    it.params.cropRect=state.savedCropBackup;
    state.savedCropBackup=null;
    requestRender();
  }else{state.savedCropBackup=null;}
  state.cropping=false;
  cropOverlay.style.display='none';
  toggleCropBtn.innerText='✂️ 啟用裁切';
  toggleCropBtn.classList.remove('on');
  applyCropBtn.style.display='none';
}

export function initViewport(){
  const canvas=$('stageCanvas'),wrap=$('canvasWrapper'),cropOverlay=$('cropOverlay');
  const toggleCropBtn=$('toggleCropBtn'),applyCropBtn=$('applyCropBtn');

  $('zoomInBtn').onclick=()=>{state.zoomScale=Math.min(5,state.zoomScale*1.25);updateCanvasTransform();};
  $('zoomOutBtn').onclick=()=>{state.zoomScale=Math.max(0.2,state.zoomScale/1.25);updateCanvasTransform();};
  $('zoomResetBtn').onclick=()=>{state.zoomScale=1;state.panX=0;state.panY=0;updateCanvasTransform();};

  /* 分割對比拉桿互動 */
  (()=>{
    const sh=$('splitHandle');let dragging=false;
    const moveSplit=clientX=>{
      const c=canvas.getBoundingClientRect();if(c.width<2)return;
      state.splitPos=Math.max(0.02,Math.min(0.98,(clientX-c.left)/c.width));
      updateSplitDOM();requestRender(true);
    };
    sh.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();dragging=true;sh.setPointerCapture(e.pointerId);});
    sh.addEventListener('pointermove',e=>{if(dragging)moveSplit(e.clientX);});
    const end=()=>{if(dragging){dragging=false;requestRender(false);}};
    sh.addEventListener('pointerup',end);sh.addEventListener('pointercancel',end);
  })();

  $('tbSplit').onclick=toggleSplitMode;
  if($('splitBtn'))$('splitBtn').onclick=toggleSplitMode;

  $('tbHist').onclick=()=>{
    state.showHist=!state.showHist;
    $('tbHist').classList.toggle('on',state.showHist);
    $('histBox').classList.toggle('show',state.showHist&&state.queue.length>0);
    if(state.showHist&&state.queue.length)drawHistogram();
    haptic();
  };

  /* 觸控與滑鼠：單指/中鍵/空白鍵拖曳平移，雙指縮放（含雙點復位縮放） */
  (()=>{
    const ptrs=new Map();let pan=null,pinch=null,lastTap={t:0,x:0,y:0};
    const canPanSingle=e=>{
      if(!state.queue.length)return false;
      if(e.pointerType==='mouse')return e.button===1||state.spaceDown||(e.button===0&&state.zoomScale!==1&&!state.pickTarget&&!state.cropping&&!activeComp());
      return !state.pickTarget&&!state.cropping&&!(state.maskEditMode&&state.activeMaskIdx>=0);
    };
    const dist=()=>{const v=[...ptrs.values()];return Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y);};
    const mid=()=>{const v=[...ptrs.values()];return{x:(v[0].x+v[1].x)/2,y:(v[0].y+v[1].y)/2};};
    wrap.addEventListener('pointerdown',e=>{
      if(e.target.closest('.crop,.zoom-controls,.empty-hero,.mask-float,.split-handle'))return;
      ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(ptrs.size===2){
        state.multiTouch=true;pan=null;pinch={d:dist(),m:mid()};
        cancelTentativeMaskStroke();
      }else if(ptrs.size===1){
        if(e.pointerType!=='mouse'&&!state.maskEditMode&&!state.pickTarget&&!state.cropping&&state.queue.length){
          const now=Date.now();
          if(now-lastTap.t<340&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<36){
            lastTap.t=0;state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();haptic();return;
          }
          lastTap={t:now,x:e.clientX,y:e.clientY};
        }
        if(canPanSingle(e)){
          pan={x:e.clientX-state.panX,y:e.clientY-state.panY};
          try{wrap.setPointerCapture(e.pointerId);}catch(_){}
          e.preventDefault();
        }
      }
    });
    wrap.addEventListener('pointermove',e=>{
      if(!ptrs.has(e.pointerId))return;
      ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pinch&&ptrs.size>=2){
        const d=dist(),m=mid();
        state.zoomScale=Math.min(5,Math.max(0.2,state.zoomScale*d/Math.max(1,pinch.d)));
        state.panX+=m.x-pinch.m.x;state.panY+=m.y-pinch.m.y;
        pinch={d,m};updateCanvasTransform();
      }else if(pan){
        state.panX=e.clientX-pan.x;state.panY=e.clientY-pan.y;updateCanvasTransform();
      }
    });
    const up=e=>{
      ptrs.delete(e.pointerId);
      if(ptrs.size<2)pinch=null;
      if(ptrs.size===0){pan=null;setTimeout(()=>{state.multiTouch=false;},70);}
    };
    wrap.addEventListener('pointerup',up);wrap.addEventListener('pointercancel',up);
    wrap.addEventListener('lostpointercapture',()=>{if(ptrs.size<=1&&pan)pan=null;});
  })();

  wrap.addEventListener('wheel',e=>{
    if(!state.queue.length)return;
    e.preventDefault();
    const zoomFactor=Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*0.0015),z0=state.zoomScale,wr=wrap.getBoundingClientRect(),qx=e.clientX-(wr.left+wr.width/2),qy=e.clientY-(wr.top+wr.height/2);
    state.zoomScale=Math.min(5,Math.max(0.2,state.zoomScale*zoomFactor));const zr=state.zoomScale/z0;
    state.panX=qx-zr*(qx-state.panX);state.panY=qy-zr*(qy-state.panY);
    updateCanvasTransform();
  },{passive:false});

  wrap.addEventListener('dblclick',e=>{
    if(!state.queue.length||state.maskEditMode||state.pickTarget||state.cropping||e.target.closest('.zoom-controls,.crop,.mask-float,.empty-hero,.split-handle'))return;
    state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();
  });

  /* 中心點選與吸色按鈕 */
  Object.values(PICK_BTNS).forEach(id=>{if($(id))$(id).classList.add('picking-btn');});
  Object.entries(PICK_BTNS).forEach(([target,id])=>{$(id).onclick=()=>togglePickMode(target,$(id));});

  /* 裁切啟動 / 比例切換 / 套用 / 拖曳 */
  toggleCropBtn.onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it)return;
    if(state.cropping){cancelCrop(false);return;}
    if(state.pickTarget)togglePickMode(state.pickTarget,document.querySelector('.picking-btn.on'));
    if(state.maskEditMode){state.maskEditMode=false;syncMaskUI();loadUI();}
    if(state.splitMode)toggleSplitMode();

    state.savedCropBackup=it.params.cropRect?{...it.params.cropRect}:null;
    state.cropBox=state.savedCropBackup?{...state.savedCropBackup}:{x:0.1,y:0.1,w:0.8,h:0.8};
    if(it.params.cropRect){
      it.params.cropRect=null;
      renderPreview(true); // 立即同步重繪未裁切畫面，讓 cropOverlay 精準對齊
    }
    state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();
    state.cropping=true;
    enforceCropRatio();
    toggleCropBtn.innerText='✖ 取消裁切';
    toggleCropBtn.classList.add('on');
    applyCropBtn.style.display='inline-flex';
    updateCropDOM();
  };

  $('cropRatioSelect').onchange=()=>{if(state.cropping){enforceCropRatio();updateCropDOM();}};

  applyCropBtn.onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it||!state.cropping)return;
    state.savedCropBackup=null;
    it.params.cropRect={...state.cropBox};
    cancelCrop(true);
    updateExportInfo();updateRailDots();requestRender();pushHist();haptic();
  };

  (()=>{
    let mode=null,sx=0,sy=0,orig=null;
    cropOverlay.addEventListener('pointerdown',e=>{
      e.preventDefault();e.stopPropagation();
      const h=e.target.closest('.ch');
      mode=h?([...h.classList].find(c=>['tl','tr','bl','br'].includes(c))):'move';
      sx=e.clientX;sy=e.clientY;orig={...state.cropBox};
      cropOverlay.setPointerCapture(e.pointerId);
    });
    cropOverlay.addEventListener('pointermove',e=>{
      if(!mode)return;
      const c=canvas.getBoundingClientRect();
      const dx=(e.clientX-sx)/Math.max(1,c.width),dy=(e.clientY-sy)/Math.max(1,c.height);
      const ratio=getRatioValue(),normRatio=ratio?ratio/fullAspect():0;

      if(mode==='move'){
        state.cropBox.x=Math.max(0,Math.min(1-orig.w,orig.x+dx));
        state.cropBox.y=Math.max(0,Math.min(1-orig.h,orig.y+dy));
      }else{
        let nx=orig.x,ny=orig.y,nw=orig.w,nh=orig.h;
        if(mode.includes('r'))nw=Math.max(0.05,Math.min(1-orig.x,orig.w+dx));
        if(mode.includes('l')){const maxX=orig.x+orig.w-0.05;nx=Math.max(0,Math.min(maxX,orig.x+dx));nw=orig.x+orig.w-nx;}
        if(mode.includes('b'))nh=Math.max(0.05,Math.min(1-orig.y,orig.h+dy));
        if(mode.includes('t')){const maxY=orig.y+orig.h-0.05;ny=Math.max(0,Math.min(maxY,orig.y+dy));nh=orig.y+orig.h-ny;}
        if(normRatio){
          nh=nw/normRatio;
          if(mode.includes('t'))ny=orig.y+orig.h-nh;
          if(ny<0){ny=0;nh=orig.y+orig.h;nw=nh*normRatio;if(mode.includes('l'))nx=orig.x+orig.w-nw;}
          if(ny+nh>1){nh=1-ny;nw=nh*normRatio;if(mode.includes('l'))nx=orig.x+orig.w-nw;}
          if(nx<0){nx=0;nw=orig.x+orig.w;nh=nw/normRatio;if(mode.includes('t'))ny=orig.y+orig.h-nh;}
          if(nx+nw>1){nw=1-nx;nh=nw/normRatio;if(mode.includes('t'))ny=orig.y+orig.h-nh;}
        }
        state.cropBox={x:Math.max(0,nx),y:Math.max(0,ny),w:Math.max(0.05,Math.min(1-Math.max(0,nx),nw)),h:Math.max(0.05,Math.min(1-Math.max(0,ny),nh))};
      }
      updateCropDOM();
    });
    const up=()=>{mode=null;};
    cropOverlay.addEventListener('pointerup',up);cropOverlay.addEventListener('pointercancel',up);
  })();

  /* 旋轉與鏡像 */
  $('rotateBtn').onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it)return;
    const v=(it.params.rotationSlider+90)%360;
    it.params.rotationSlider=v;$('rotationSlider').value=v;updateBadge('rotation',v);
    it.params.cropRect=null;cancelCrop(true);updateExportInfo();updateRailDots();requestRender();pushHist();haptic();
  };
  $('rotate45Btn').onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it)return;
    const v=(it.params.rotationSlider+45)%360;
    it.params.rotationSlider=v;$('rotationSlider').value=v;updateBadge('rotation',v);
    it.params.cropRect=null;cancelCrop(true);updateExportInfo();updateRailDots();requestRender();pushHist();haptic();
  };
  $('flipHBtn').onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it)return;
    it.params.flipH=!it.params.flipH;updateFlipBtns();updateRailDots();requestRender();pushHist();haptic();
  };
  $('flipVBtn').onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it)return;
    it.params.flipV=!it.params.flipV;updateFlipBtns();updateRailDots();requestRender();pushHist();haptic();
  };
}
