import { IS_MOBILE, PICK_BTNS, GROUPS } from './config.js?v=13.0.0';
import { state, getCurrentParams } from './state.js?v=13.0.0';
import { $, haptic, showTip } from './utils.js?v=12.0.0';
import { rawDims, pushHist } from './storage.js?v=13.0.0';
import { requestRender, renderPreview, drawHistogram } from './pipeline.js?v=13.0.0';
import {
  activeComp,
  syncMaskUI,
  scheduleOverlay,
  cancelTentativeMaskStroke
} from './masking.js?v=13.0.0';
import { loadUI, updateBadge, updateFlipBtns, updateRailDots, syncFrameUI } from './ui.js?v=13.0.0';
import { updateExportInfo } from './export.js?v=13.0.0';
import { computeFrameLayout } from './stages/texture_frame.js?v=13.0.0';

/* ========== 視埠縮放平移、畫框自由拖曳吸附、分割對比、中心點選/吸色與裁切旋轉 ========== */
export function isFrameDragActive(){
  return !!(
    state.queue.length>0&&
    !state.cropping&&
    !state.pickTarget&&
    !state.maskEditMode&&
    (state.currentPanelIdx===GROUPS.length-1||state.frameFreeView)
  );
}

export function syncFrameDragState(){
  const wrap=$('canvasWrapper');
  if(wrap)wrap.classList.toggle('frame-draggable',isFrameDragActive());
}

export function centerFrameImage(){
  const it=state.queue[state.activeIdx];
  if(!it)return;
  const P=it.params;
  if(Math.abs(P.frameOffX||0)<1e-5&&Math.abs(P.frameOffY||0)<1e-5){
    showTip('圖片目前已位於正中央');
    return;
  }
  P.frameOffX=0;
  P.frameOffY=0;
  updateRailDots();
  scheduleOverlay();
  requestRender();
  pushHist();
  haptic(8);
  showTip('🎯 已將圖片一鍵置中');
}

function evaluateFrameSnapAndGuides(it,cw,ch,candOffX,candOffY,rectW,rectH,applySnap){
  const P=it.params;
  const[rw,rh]=rawDims(it);
  const artW=(state.lastPreviewBase&&state.lastPreviewBase.width)?state.lastPreviewBase.width:rw;
  const artH=(state.lastPreviewBase&&state.lastPreviewBase.height)?state.lastPreviewBase.height:rh;
  const lay=computeFrameLayout(cw,ch,artW,artH,P);

  // 限制至少保留 20% 畫面可見，避免誤拖出視窗外找不到圖片
  const minVisX=Math.min(lay.dw*0.2,cw*0.2);
  const minVisY=Math.min(lay.dh*0.2,ch*0.2);
  const minOffX=(-lay.dw*0.5+minVisX-lay.bCx)/cw;
  const maxOffX=(cw+lay.dw*0.5-minVisX-lay.bCx)/cw;
  const minOffY=(-lay.dh*0.5+minVisY-lay.bCy)/ch;
  const maxOffY=(ch+lay.dh*0.5-minVisY-lay.bCy)/ch;

  let offX=Math.max(minOffX,Math.min(maxOffX,candOffX));
  let offY=Math.max(minOffY,Math.min(maxOffY,candOffY));

  const targetsX=[
    {off:0,pos:lay.bCx/cw,kind:'center'},
    {off:(lay.bLeft+lay.dw*0.5-lay.bCx)/cw,pos:lay.bLeft/cw,kind:'edge'},
    {off:(lay.bRight-lay.dw*0.5-lay.bCx)/cw,pos:lay.bRight/cw,kind:'edge'}
  ];
  if(lay.fitMode==='contain'&&lay.bLeft>2){
    targetsX.push(
      {off:(lay.dw*0.5-lay.bCx)/cw,pos:0,kind:'edge'},
      {off:(cw-lay.dw*0.5-lay.bCx)/cw,pos:1,kind:'edge'}
    );
  }

  const targetsY=[
    {off:0,pos:lay.bCy/ch,kind:'center'},
    {off:(lay.bTop+lay.dh*0.5-lay.bCy)/ch,pos:lay.bTop/ch,kind:'edge'},
    {off:(lay.bBottom-lay.dh*0.5-lay.bCy)/ch,pos:lay.bBottom/ch,kind:'edge'}
  ];
  if(lay.fitMode==='contain'){
    if(lay.bTop>2)targetsY.push({off:(lay.dh*0.5-lay.bCy)/ch,pos:0,kind:'edge'});
    if(ch-lay.bBottom>2)targetsY.push({off:(ch-lay.dh*0.5-lay.bCy)/ch,pos:1,kind:'edge'});
  }

  // 去重（當圖片寬或高剛好等於邊框內寬高時，中心與左右/上下邊界重合，優先顯示中心吸附）
  const dedup=(arr,spanPx)=>{
    const out=[];
    for(const t of arr){
      if(!out.some(e=>Math.abs(e.off-t.off)*spanPx<1.2))out.push(t);
    }
    return out;
  };
  const uniqX=dedup(targetsX,cw);
  const uniqY=dedup(targetsY,ch);

  const threshScreen=IS_MOBILE?14:10;
  const threshX=threshScreen/Math.max(1,rectW);
  const threshY=threshScreen/Math.max(1,rectH);
  const nearX=1.5/Math.max(1,rectW);
  const nearY=1.5/Math.max(1,rectH);

  let snapX=null,snapY=null;
  let bestX=null,bestDx=Infinity;
  for(const t of uniqX){
    const d=Math.abs(offX-t.off);
    if(d<bestDx){bestDx=d;bestX=t;}
  }
  if(bestX){
    if(applySnap&&bestDx<=threshX){offX=bestX.off;snapX={pos:bestX.pos,kind:bestX.kind};}
    else if(bestDx<=nearX){snapX={pos:bestX.pos,kind:bestX.kind};}
  }

  let bestY=null,bestDy=Infinity;
  for(const t of uniqY){
    const d=Math.abs(offY-t.off);
    if(d<bestDy){bestDy=d;bestY=t;}
  }
  if(bestY){
    if(applySnap&&bestDy<=threshY){offY=bestY.off;snapY={pos:bestY.pos,kind:bestY.kind};}
    else if(bestDy<=nearY){snapY={pos:bestY.pos,kind:bestY.kind};}
  }

  const cx=lay.bCx+offX*cw;
  const cy=lay.bCy+offY*ch;
  const guide={
    active:true,
    bLeft:lay.bLeft/cw,
    bTop:lay.bTop/ch,
    bRight:lay.bRight/cw,
    bBottom:lay.bBottom/ch,
    bCx:lay.bCx/cw,
    bCy:lay.bCy/ch,
    imgLeft:(cx-lay.dw*0.5)/cw,
    imgTop:(cy-lay.dh*0.5)/ch,
    imgW:lay.dw/cw,
    imgH:lay.dh/ch,
    snapX,
    snapY
  };
  return{offX,offY,guide};
}

export function drawFrameGuides(octx,cw,ch){
  const it=state.queue[state.activeIdx];
  if(!it||state.maskEditMode||state.cropping)return;
  const dragging=!!(state.frameGuides&&state.frameGuides.active);
  if(!dragging&&!state.showFrameGuides)return;

  let g=state.frameGuides;
  if(!dragging){
    const canvas=$('stageCanvas');
    const pw=Math.max(1,canvas.width||cw),ph=Math.max(1,canvas.height||ch);
    const res=evaluateFrameSnapAndGuides(it,pw,ph,it.params.frameOffX||0,it.params.frameOffY||0,cw,ch,false);
    g=res.guide;
  }
  if(!g)return;

  const invZ=1/Math.max(0.2,state.zoomScale);
  const bx=g.bLeft*cw,by=g.bTop*ch,bw=(g.bRight-g.bLeft)*cw,bh=(g.bBottom-g.bTop)*ch;
  const cx=g.bCx*cw,cy=g.bCy*ch;

  octx.save();

  // 1. 畫布安全邊界框與中心十字基準虛線
  const drawDashed=(fn)=>{
    octx.save();
    octx.lineWidth=1.5*invZ;
    octx.strokeStyle='rgba(0,0,0,0.48)';
    octx.setLineDash([5*invZ,5*invZ]);
    fn();octx.stroke();
    octx.lineWidth=1.1*invZ;
    octx.strokeStyle='rgba(255,255,255,0.52)';
    fn();octx.stroke();
    octx.restore();
  };

  if(g.bLeft>0.002||g.bTop>0.002||g.bRight<0.998||g.bBottom<0.998){
    drawDashed(()=>{octx.beginPath();octx.rect(bx,by,bw,bh);});
  }
  drawDashed(()=>{
    octx.beginPath();
    octx.moveTo(cx,0);octx.lineTo(cx,ch);
    octx.moveTo(0,cy);octx.lineTo(cw,cy);
  });

  // 2. 拖動中的圖片外框虛線（方便在填滿裁切模式下辨識圖片完整邊緣）
  if(dragging){
    octx.save();
    octx.lineWidth=1.1*invZ;
    octx.setLineDash([3*invZ,3*invZ]);
    octx.strokeStyle='rgba(68,145,255,0.68)';
    octx.strokeRect(g.imgLeft*cw,g.imgTop*ch,g.imgW*cw,g.imgH*ch);
    octx.restore();
  }

  // 3. 觸發吸附或精準對齊時的高亮實線（中心為琥珀金、四邊邊界為亮青藍）
  if(g.snapX){
    const sx=g.snapX.pos*cw;
    const col=g.snapX.kind==='center'?'#fbbf24':'#38bdf8';
    octx.save();
    octx.setLineDash([]);
    octx.lineWidth=3.2*invZ;
    octx.strokeStyle='rgba(0,0,0,0.45)';
    octx.beginPath();octx.moveTo(sx,0);octx.lineTo(sx,ch);octx.stroke();
    octx.lineWidth=1.9*invZ;
    octx.strokeStyle=col;
    octx.beginPath();octx.moveTo(sx,0);octx.lineTo(sx,ch);octx.stroke();
    octx.restore();
  }
  if(g.snapY){
    const sy=g.snapY.pos*ch;
    const col=g.snapY.kind==='center'?'#fbbf24':'#38bdf8';
    octx.save();
    octx.setLineDash([]);
    octx.lineWidth=3.2*invZ;
    octx.strokeStyle='rgba(0,0,0,0.45)';
    octx.beginPath();octx.moveTo(0,sy);octx.lineTo(cw,sy);octx.stroke();
    octx.lineWidth=1.9*invZ;
    octx.strokeStyle=col;
    octx.beginPath();octx.moveTo(0,sy);octx.lineTo(cw,sy);octx.stroke();
    octx.restore();
  }

  octx.restore();
}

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
  if(!state.pickTarget||state.pickTarget==='color'||state.pickTarget==='bgColor'||!it){pin.style.display='none';return;}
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
  syncFrameDragState();
  updateSplitDOM();requestRender();haptic();
}

export function togglePickMode(target,btn){
  const canvas=$('stageCanvas');
  const prev=state.pickTarget;
  document.querySelectorAll('.picking-btn').forEach(b=>b.classList.remove('on'));
  canvas.classList.remove('picking');
  if(prev===target){state.pickTarget=null;updatePin();syncFrameDragState();return;}
  if(state.maskEditMode){state.maskEditMode=false;syncMaskUI();loadUI();}
  cancelCrop(false);
  state.pickTarget=target;
  if(btn)btn.classList.add('on');
  canvas.classList.add('picking');
  updatePin();
  syncFrameDragState();
  showTip(
    target==='color'?'點擊畫面吸取目標色彩'
    :target==='bgColor'?'點擊畫面吸取畫布背景色'
    :'點擊畫面設定中心點'
  );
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
  syncFrameDragState();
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

  /* 觸控與滑鼠：畫框自由拖動吸附 / 單指或空白鍵視埠平移 / 雙指縮放（含雙點復位縮放） */
  (()=>{
    const ptrs=new Map();
    let pan=null,pinch=null,fDrag=null,lastTap={t:0,x:0,y:0};

    const cancelTentativeFrameDrag=()=>{
      if(!fDrag)return;
      const it=state.queue[state.activeIdx];
      const wasMoved=fDrag.moved;
      if(it){
        it.params.frameOffX=fDrag.origOffX;
        it.params.frameOffY=fDrag.origOffY;
      }
      fDrag=null;
      state.frameGuides=null;
      updateRailDots();
      scheduleOverlay();
      if(wasMoved)requestRender(true);
    };

    const canDragFrameSingle=e=>{
      if(!isFrameDragActive())return false;
      if(e.pointerType==='mouse')return e.button===0&&!state.spaceDown;
      return true;
    };

    const canPanSingle=e=>{
      if(!state.queue.length)return false;
      if(e.pointerType==='mouse')return e.button===1||state.spaceDown||(e.button===0&&state.zoomScale!==1&&!state.pickTarget&&!state.cropping&&!activeComp()&&!isFrameDragActive());
      return !state.pickTarget&&!state.cropping&&!(state.maskEditMode&&state.activeMaskIdx>=0)&&!isFrameDragActive();
    };

    const dist=()=>{const v=[...ptrs.values()];return Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y);};
    const mid=()=>{const v=[...ptrs.values()];return{x:(v[0].x+v[1].x)/2,y:(v[0].y+v[1].y)/2};};

    wrap.addEventListener('pointerdown',e=>{
      if(e.target.closest('.crop,.zoom-controls,.empty-hero,.mask-float,.split-handle'))return;
      ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(ptrs.size===2){
        state.multiTouch=true;pan=null;pinch={d:dist(),m:mid()};
        cancelTentativeMaskStroke();
        cancelTentativeFrameDrag();
      }else if(ptrs.size===1){
        if(e.pointerType!=='mouse'&&!state.maskEditMode&&!state.pickTarget&&!state.cropping&&state.queue.length){
          const now=Date.now();
          if(now-lastTap.t<340&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<36&&(state.zoomScale!==1||state.panX!==0||state.panY!==0)){
            lastTap.t=0;state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();haptic();return;
          }
          lastTap={t:now,x:e.clientX,y:e.clientY};
        }
        if(canDragFrameSingle(e)){
          const it=state.queue[state.activeIdx];
          if(it&&canvas.width>0&&canvas.height>0){
            const rect=canvas.getBoundingClientRect();
            const origOffX=it.params.frameOffX||0,origOffY=it.params.frameOffY||0;
            const res=evaluateFrameSnapAndGuides(it,canvas.width,canvas.height,origOffX,origOffY,rect.width,rect.height,false);
            fDrag={
              startX:e.clientX,
              startY:e.clientY,
              origOffX,
              origOffY,
              moved:false,
              lastSnapX:res.guide.snapX?res.guide.snapX.pos:null,
              lastSnapY:res.guide.snapY?res.guide.snapY.pos:null
            };
            state.frameGuides=res.guide;
            scheduleOverlay();
            try{wrap.setPointerCapture(e.pointerId);}catch(_){}
            e.preventDefault();
          }
        }else if(canPanSingle(e)){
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
      }else if(fDrag){
        const it=state.queue[state.activeIdx];
        if(!it||!canvas.width||!canvas.height)return;
        const dxScreen=e.clientX-fDrag.startX,dyScreen=e.clientY-fDrag.startY;
        if(!fDrag.moved&&Math.hypot(dxScreen,dyScreen)<2)return;
        fDrag.moved=true;
        const rect=canvas.getBoundingClientRect();
        const candX=fDrag.origOffX+dxScreen/Math.max(1,rect.width);
        const candY=fDrag.origOffY+dyScreen/Math.max(1,rect.height);
        const snapOn=it.params.frameSnap!==false;
        const res=evaluateFrameSnapAndGuides(it,canvas.width,canvas.height,candX,candY,rect.width,rect.height,snapOn);
        it.params.frameOffX=res.offX;
        it.params.frameOffY=res.offY;
        state.frameGuides=res.guide;

        const curSX=res.guide.snapX?res.guide.snapX.pos:null;
        const curSY=res.guide.snapY?res.guide.snapY.pos:null;
        if(snapOn&&((curSX!==null&&curSX!==fDrag.lastSnapX)||(curSY!==null&&curSY!==fDrag.lastSnapY))){
          haptic(4);
        }
        fDrag.lastSnapX=curSX;
        fDrag.lastSnapY=curSY;

        updateRailDots();
        scheduleOverlay();
        requestRender(true);
      }else if(pan){
        state.panX=e.clientX-pan.x;state.panY=e.clientY-pan.y;updateCanvasTransform();
      }
    });

    const finishFrameDrag=()=>{
      if(!fDrag)return;
      const moved=fDrag.moved;
      fDrag=null;
      state.frameGuides=null;
      scheduleOverlay();
      if(moved){
        requestRender(false);
        pushHist();
      }
    };

    const up=e=>{
      ptrs.delete(e.pointerId);
      if(ptrs.size<2)pinch=null;
      if(ptrs.size===0){
        pan=null;
        finishFrameDrag();
        setTimeout(()=>{state.multiTouch=false;},70);
      }
    };
    wrap.addEventListener('pointerup',up);wrap.addEventListener('pointercancel',up);
    wrap.addEventListener('lostpointercapture',()=>{
      if(ptrs.size<=1){
        if(pan)pan=null;
        if(fDrag)finishFrameDrag();
      }
    });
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
    if(state.zoomScale!==1||state.panX!==0||state.panY!==0){
      state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();
    }
  });

  /* 中心點選與吸色按鈕 */
  Object.values(PICK_BTNS).forEach(id=>{if($(id))$(id).classList.add('picking-btn');});
  Object.entries(PICK_BTNS).forEach(([target,id])=>{if($(id))$(id).onclick=()=>togglePickMode(target,$(id));});

  /* 裁切啟動 / 比例切換 / 套用 / 拖曳 */
  toggleCropBtn.onclick=()=>{
    const it=state.queue[state.activeIdx];if(!it)return;
    if(state.cropping){cancelCrop(false);return;}
    if(state.pickTarget)togglePickMode(state.pickTarget,document.querySelector('.picking-btn.on'));
    if(state.maskEditMode){state.maskEditMode=false;syncMaskUI();loadUI();}
    if(state.splitMode)toggleSplitMode();
    if(state.frameFreeView){state.frameFreeView=false;syncFrameUI();}

    state.savedCropBackup=it.params.cropRect?{...it.params.cropRect}:null;
    state.cropBox=state.savedCropBackup?{...state.savedCropBackup}:{x:0.1,y:0.1,w:0.8,h:0.8};
    if(it.params.cropRect){
      it.params.cropRect=null;
      renderPreview(true); // 立即同步重繪未裁切畫面，讓 cropOverlay 精準對齊
    }
    state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();
    state.cropping=true;
    syncFrameDragState();
    enforceCropRatio();
    toggleCropBtn.innerText='✖ 取消裁切';
    toggleCropBtn.classList.add('on');
    applyCropBtn.style.display='inline-flex';
    updateCropDOM();
    renderPreview(true);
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
