import {
  GROUPS,
  TABS,
  SLIDERS,
  SELECTS,
  SUF,
  GROUP_SLIDERS,
  GROUP_SELECTS,
  SLIDER_DEF,
  EXPORT_ONLY_SLIDERS,
  GLOBAL_ONLY_SLIDERS,
  GLOBAL_ONLY_SELECTS
} from './config.js?v=13.0.0';
import { state, defaults, getNewCurvesObj, getCurrentParams } from './state.js?v=13.0.0';
import {
  $,
  haptic,
  showTip,
  paintSliderTrack,
  showSliderHud,
  getCurveLookup
} from './utils.js?v=12.0.0';
import { fitCanvas, requestRender, scClear } from './pipeline.js?v=13.0.0';
import { freeMask, renderMaskList, syncMaskUI, scheduleOverlay } from './masking.js?v=13.0.0';
import {
  cancelCrop,
  togglePickMode,
  updatePin,
  updateCropDOM,
  updateSplitDOM,
  updateCanvasTransform,
  centerFrameImage,
  syncFrameDragState
} from './viewport.js?v=13.0.0';
import {
  handleFiles,
  pushHist,
  isPresetModalOpen,
  closePresetModal,
  syncBottomStrip
} from './storage.js?v=13.0.0';
import { updateExportInfo } from './export.js?v=13.0.0';
import { clearBgBlurCache } from './stages/texture_frame.js?v=13.0.0';

/* ========== 動態渲染 GROUPS → #controls（須最早執行以填充控制項註冊表） ========== */
function renderRow(r,gi){
  if(r.t==='g') return `<div class="sub-group">${r.rows.map(x=>renderRow(x,gi)).join('')}</div>`;
  if(r.t==='s'){
    SLIDERS.push(r.id);SUF[r.id]=r.u;
    if(!EXPORT_ONLY_SLIDERS.has(r.id))GROUP_SLIDERS[gi].push(r.id);
    const hideRow=r.id==='bgBlur'?' style="display:none"':'';
    return `<div class="row" id="${r.id}Row"${hideRow}><label id="${r.id}Label" for="${r.id}Slider">${r.l}</label><div class="sc"><input type="range" id="${r.id}Slider" min="${r.min}" max="${r.max}" step="${r.step}" value="${r.d}" data-default="${r.d}" data-label="${r.l}"><span class="vb" id="${r.id}Val">${r.d}${r.u}</span></div></div>`;
  }
  if(r.t==='e'){
    if(!r.np){SELECTS.push({id:r.id,def:r.o[0][0]});GROUP_SELECTS[gi].push({id:r.id,def:r.o[0][0]});}
    return `<div class="row" id="${r.id}Row"${r.hide?' style="display:none"':''}><label for="${r.id}">${r.l}</label><select id="${r.id}">${r.o.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></div>`;
  }
  if(r.t==='b')return `<button id="${r.id}" class="${r.c}">${r.l}</button>`;
  return r.h;
}

export function renderControls(){
  SLIDERS.length=0;SELECTS.length=0;GROUP_SLIDERS.length=0;GROUP_SELECTS.length=0;
  for(const k in SUF)delete SUF[k];
  for(const k in SLIDER_DEF)delete SLIDER_DEF[k];

  $('controls').innerHTML=GROUPS.map((g,gi)=>{
    GROUP_SLIDERS[gi]=[];GROUP_SELECTS[gi]=[];
    return `<div class="group" data-gi="${gi}"><div class="st">${g.title}</div>${g.rows.map(r=>renderRow(r,gi)).join('')}</div>`;
  }).join('');

  SLIDERS.forEach(id=>{SLIDER_DEF[id]=parseInt($(id+'Slider').dataset.default);});
}

/* ========== 平滑色彩曲線編輯器 ========== */
export function getActiveCurves(){
  const p=getCurrentParams();
  if(!p.curves)p.curves=getNewCurvesObj();
  return p.curves;
}

export function drawCurveEditor(){
  const curveCanvas=$('curveCanvas');
  if(!curveCanvas)return;
  const cctx=curveCanvas.getContext('2d');
  const w=curveCanvas.width,h=curveCanvas.height;
  cctx.clearRect(0,0,w,h);

  cctx.strokeStyle='#24242d';cctx.lineWidth=1;
  for(let i=1;i<4;i++){
    cctx.beginPath();cctx.moveTo(i*w/4,0);cctx.lineTo(i*w/4,h);cctx.stroke();
    cctx.beginPath();cctx.moveTo(0,i*h/4);cctx.lineTo(w,i*h/4);cctx.stroke();
  }
  cctx.strokeStyle='rgba(255,255,255,.12)';
  cctx.beginPath();cctx.moveTo(0,h);cctx.lineTo(w,0);cctx.stroke();

  const curvs=getActiveCurves();
  const chan=state.activeCurveChan;
  const pts=curvs[chan];
  const colorMap={rgb:'#fff',r:'#ff5d5d',g:'#52e37c',b:'#5a9eff'};
  cctx.strokeStyle=colorMap[chan];cctx.lineWidth=2.2;
  cctx.beginPath();

  const lookup=getCurveLookup(chan,curvs);
  for(let x=0;x<w;x++){
    const normX=x/w;
    const normY=lookup[Math.floor(normX*255)]/255;
    const y=h-normY*h;
    if(x===0)cctx.moveTo(x,y);else cctx.lineTo(x,y);
  }
  cctx.stroke();

  pts.forEach(p=>{
    cctx.fillStyle=colorMap[chan];
    cctx.beginPath();cctx.arc(p.x*w,h-p.y*h,6,0,Math.PI*2);cctx.fill();
    cctx.strokeStyle='#000';cctx.lineWidth=1.5;cctx.stroke();
  });
}

/* ========== UI 數值、分頁紅點與參數同步 ========== */
export function updateBadge(id,v){
  const b=$(id+'Val'),sl=$(id+'Slider');
  if(b){
    b.innerText=v+SUF[id];
    b.classList.toggle('changed',!EXPORT_ONLY_SLIDERS.has(id)&&v!==SLIDER_DEF[id]);
  }
  if(sl)paintSliderTrack(sl);
}

export function updateRailDots(){
  const rail=$('rail'),it=state.queue[state.activeIdx];
  if(!rail)return;
  const p=getCurrentParams(),gp=it?it.params:p;
  [...rail.children].forEach((btn,gi)=>{
    let dirty=false;
    if(it){
      if(gi===1)dirty=it.masks.length>0;
      else if(gi===2)dirty=!!(gp.cropRect||gp.rotationSlider||gp.flipH||gp.flipV);
      else if(gi===4){
        const cs=p.curves||getNewCurvesObj();
        dirty=['rgb','r','g','b'].some(ch=>{
          const a=cs[ch]||[];
          return a.length!==2||a[0].x!==0||a[0].y!==0||a[1].x!==1||a[1].y!==1;
        });
      }else if(gi>=3&&gi<GROUPS.length){
        for(const id of GROUP_SLIDERS[gi]){
          const src=GLOBAL_ONLY_SLIDERS.has(id)?gp:p;
          if(src[id+'Slider']!==SLIDER_DEF[id]){dirty=true;break;}
        }
        if(!dirty){
          for(const s of GROUP_SELECTS[gi]){
            const src=GLOBAL_ONLY_SELECTS.has(s.id)?gp:p;
            if(src[s.id]!==s.def){dirty=true;break;}
          }
        }
        if(!dirty&&gi===GROUPS.length-1){
          if(
            Math.abs(gp.frameOffX||0)>1e-4||
            Math.abs(gp.frameOffY||0)>1e-4||
            (gp.shadowColor||'#000000').toLowerCase()!=='#000000'||
            (gp.frameColorSelect==='custom'&&(gp.bgCustomColor||'#2a2a35').toLowerCase()!=='#2a2a35')||
            !!it.bgImg||
            !!(gp.posterTitle&&gp.posterTitle.trim())||
            !!(gp.posterSub&&gp.posterSub.trim())
          )dirty=true;
        }
      }
    }
    btn.classList.toggle('dirty',dirty);
  });
}

export function syncHalftoneUI(){
  const m=$('halftoneModeSelect').value;
  if($('halftoneHueLabel'))$('halftoneHueLabel').parentElement.style.display=m==='color'?'':'none';
}

export function syncAsciiUI(){
  const m=$('asciiModeSelect').value,sh=$('asciiShapeSelect').value;
  $('asciiHueLabel').parentElement.style.display=(m==='duo'||m==='hue')?'':'none';
  const ht=$('hpTypeSelect').value,hm=$('hpColorSelect').value,circ=ht==='circle',row=id=>$(id).parentElement;
  if($('asciiTextRow'))$('asciiTextRow').style.display=sh==='char'?'':'none';
  if($('hpTextRow'))$('hpTextRow').style.display=ht==='char'?'':'none';
  row('hpHueLabel').style.display=(hm==='hue'||hm==='hue2')?'':'none';
  row('hpCxLabel').style.display=row('hpCyLabel').style.display=$('hpCenterBtn').parentElement.style.display=circ?'':'none';
  row('hpAngleLabel').style.display=circ?'none':'';
}

export function syncFrameUI(){
  const it=state.queue[state.activeIdx];
  const gp=it?it.params:defaults();
  const cm=$('frameColorSelect')?$('frameColorSelect').value:(gp.frameColorSelect||'white');

  if($('bgCustomRow'))$('bgCustomRow').style.display=cm==='custom'?'grid':'none';
  if(cm!=='custom'&&state.pickTarget==='bgColor'){
    togglePickMode('bgColor',$('bgPickCanvasBtn'));
  }

  const isBlur=cm==='blur';
  if($('bgBlurRow'))$('bgBlurRow').style.display=isBlur?'grid':'none';
  if($('bgUploadRow'))$('bgUploadRow').style.display=isBlur?'grid':'none';
  if($('bgImgStatus')){
    $('bgImgStatus').style.display=isBlur?'block':'none';
    $('bgImgStatus').textContent=(it&&it.bgImg)
      ?('目前背景圖：'+(it.bgName||'自訂圖片'))
      :'目前背景圖：使用當前作品自動延伸';
  }
  if($('clearBgImgBtn'))$('clearBgImgBtn').style.display=(it&&it.bgImg)?'inline-flex':'none';

  const snapOn=gp.frameSnap!==false;
  if($('frameSnapCheck'))$('frameSnapCheck').checked=snapOn;
  if($('ffSnap'))$('ffSnap').classList.toggle('on',snapOn);
  if($('frameGuideCheck'))$('frameGuideCheck').checked=!!state.showFrameGuides;

  const shCol=(gp.shadowColor||'#000000').toLowerCase();
  if($('shadowColorPicker'))$('shadowColorPicker').value=shCol;
  if($('shadowColorHex'))$('shadowColorHex').textContent=shCol.toUpperCase();

  const bgCol=(gp.bgCustomColor||'#2a2a35').toLowerCase();
  if($('bgColorPicker'))$('bgColorPicker').value=bgCol;
  if($('bgColorHex'))$('bgColorHex').textContent=bgCol.toUpperCase();

  if($('frameFloat')){
    $('frameFloat').classList.toggle('show',!!(state.frameFreeView&&state.queue.length>0&&!state.maskEditMode&&!state.cropping));
    syncBottomStrip();
  }
}

export function updateFlipBtns(){
  const it=state.queue[state.activeIdx];
  $('flipHBtn').classList.toggle('on',!!(it&&it.params.flipH));
  $('flipVBtn').classList.toggle('on',!!(it&&it.params.flipV));
}

export function saveUI(){
  const p=getCurrentParams(),gp=state.queue[state.activeIdx]?state.queue[state.activeIdx].params:p;
  SLIDERS.forEach(id=>{
    if(EXPORT_ONLY_SLIDERS.has(id))return;
    (GLOBAL_ONLY_SLIDERS.has(id)?gp:p)[id+'Slider']=parseInt($(id+'Slider').value);
  });
  SELECTS.forEach(s=>(GLOBAL_ONLY_SELECTS.has(s.id)?gp:p)[s.id]=$(s.id).value);
  if($('asciiCustomText'))p.asciiText=$('asciiCustomText').value;
  if($('posterTitleInput'))gp.posterTitle=$('posterTitleInput').value;
  if($('posterSubInput'))gp.posterSub=$('posterSubInput').value;
  if($('frameSnapCheck'))gp.frameSnap=$('frameSnapCheck').checked;
  if($('shadowColorPicker'))gp.shadowColor=$('shadowColorPicker').value;
  if($('bgColorPicker'))gp.bgCustomColor=$('bgColorPicker').value;
  updateRailDots();
}

export function loadUI(){
  const p=getCurrentParams(),gp=state.queue[state.activeIdx]?state.queue[state.activeIdx].params:p;
  SLIDERS.forEach(id=>{
    if(EXPORT_ONLY_SLIDERS.has(id)){paintSliderTrack($(id+'Slider'));return;}
    const v=(GLOBAL_ONLY_SLIDERS.has(id)?gp:p)[id+'Slider'];
    const nv=v!==undefined?v:SLIDER_DEF[id];
    $(id+'Slider').value=nv;updateBadge(id,nv);
  });
  SELECTS.forEach(s=>{
    const v=(GLOBAL_ONLY_SELECTS.has(s.id)?gp:p)[s.id];
    $(s.id).value=v!==undefined?v:s.def;
  });
  const at=p.asciiText!==undefined?p.asciiText:'a';
  if($('asciiCustomText'))$('asciiCustomText').value=at;
  if($('hpCustomText'))$('hpCustomText').value=at;
  if($('posterTitleInput'))$('posterTitleInput').value=gp.posterTitle||'';
  if($('posterSubInput'))$('posterSubInput').value=gp.posterSub||'';
  if($('lockSeedBtn')){
    $('lockSeedBtn').innerText=state.seedLocked?'🔒 碎片種子已鎖定':'🔓 鎖定碎片種子';
    $('lockSeedBtn').classList.toggle('on',state.seedLocked);
  }
  drawCurveEditor();
  syncHalftoneUI();syncAsciiUI();syncFrameUI();updateFlipBtns();updateExportInfo();updateRailDots();
}

export function setCompare(v){
  if(state.comparing===v)return;
  state.comparing=v;
  if($('compareBtn'))$('compareBtn').classList.toggle('on',v);
  if($('tbCompare'))$('tbCompare').classList.toggle('on',v);
  requestRender(true);
}

/* ========== 側邊／底部抽屜控制（正式模組 export，取代 window.openPanel/closePanel） ========== */
const relayout=()=>setTimeout(()=>{
  fitCanvas();updatePin();
  if(state.cropping)updateCropDOM();
  if(state.splitMode)updateSplitDOM();
  scheduleOverlay();
},55);

export function openPanel(i){
  const dock=$('dock'),rail=$('rail');
  const groups=[...document.querySelectorAll('#controls > .group')];
  if(i<0||i>=groups.length){closePanel();return;}
  state.currentPanelIdx=i;
  if(state.frameFreeView)state.frameFreeView=false;
  groups.forEach((g,k)=>g.classList.toggle('active',k===i));
  [...rail.children].forEach((b,k)=>b.classList.toggle('active',k===i));
  $('panelTitle').textContent=groups[i].querySelector('.st').textContent;
  $('panelReset').style.display=(i>=2&&i<groups.length)?'inline-flex':'none';
  dock.classList.add('open');
  $('controls').scrollTop=0;
  const b=rail.children[i];if(b&&b.scrollIntoView)b.scrollIntoView({block:'nearest',inline:'nearest'});
  syncFrameUI();
  syncFrameDragState();
  relayout();
}

export function closePanel(){
  const dock=$('dock'),rail=$('rail');
  const groups=[...document.querySelectorAll('#controls > .group')];
  state.currentPanelIdx=-1;
  dock.classList.remove('open');
  groups.forEach(g=>g.classList.remove('active'));
  [...rail.children].forEach(b=>b.classList.remove('active'));
  syncFrameUI();
  syncFrameDragState();
  relayout();
}

function bindDbl(el,fn){
  let t=0,x=0,y=0,dt=0,dx=0,dy=0,done=0;
  const go=()=>{const n=Date.now();if(n-done<450)return;done=n;haptic(8);fn();};
  el.addEventListener('dblclick',e=>{e.preventDefault();e.stopPropagation();go();});
  el.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'){dt=Date.now();dx=e.clientX;dy=e.clientY;}});
  el.addEventListener('pointerup',e=>{
    if(e.pointerType==='mouse')return;
    const n=Date.now();
    if(n-dt>350||Math.hypot(e.clientX-dx,e.clientY-dy)>14){t=0;return;}
    if(n-t<420&&Math.hypot(e.clientX-x,e.clientY-y)<42){t=0;setTimeout(go,20);}else{t=n;x=e.clientX;y=e.clientY;}
  });
}

export function initUI(){
  /* 曲線編輯器互動 */
  const curveCanvas=$('curveCanvas');
  if(curveCanvas){
    let dragPt=null;
    const getMousePos=e=>{
      const rect=curveCanvas.getBoundingClientRect();
      return{x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,1-(e.clientY-rect.top)/rect.height))};
    };
    const removePt=pos=>{
      const pts=getActiveCurves()[state.activeCurveChan];
      const idx=pts.findIndex(p=>Math.hypot(p.x-pos.x,p.y-pos.y)<0.09);
      if(idx>0&&idx<pts.length-1){pts.splice(idx,1);drawCurveEditor();updateRailDots();requestRender();pushHist();haptic(8);}
    };
    let lastTap={t:0,x:0,y:0};
    const tapCheck=(e,pos)=>{
      if(e.pointerType==='mouse')return false;
      const n=Date.now();
      if(n-lastTap.t<400&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<30){lastTap.t=0;removePt(pos);return true;}
      lastTap={t:n,x:e.clientX,y:e.clientY};return false;
    };
    curveCanvas.addEventListener('dblclick',e=>removePt(getMousePos(e)));

    curveCanvas.addEventListener('pointerdown',e=>{
      const pos=getMousePos(e);if(tapCheck(e,pos))return;
      const pts=getActiveCurves()[state.activeCurveChan];
      dragPt=pts.find(p=>Math.hypot(p.x-pos.x,p.y-pos.y)<0.09);
      if(!dragPt){
        dragPt={x:Math.max(.015,Math.min(.985,pos.x)),y:pos.y};pts.push(dragPt);pts.sort((a,b)=>a.x-b.x);
      }
      state.sliderDragging=true;
      curveCanvas.setPointerCapture(e.pointerId);drawCurveEditor();updateRailDots();requestRender(true);
    });
    curveCanvas.addEventListener('pointermove',e=>{
      if(!dragPt)return;
      const pos=getMousePos(e);const arr=getActiveCurves()[state.activeCurveChan],ix=arr.indexOf(dragPt);
      let nx=pos.x;
      if(ix===0)nx=0;else if(ix===arr.length-1)nx=1;
      else nx=Math.max(arr[ix-1].x+.015,Math.min(arr[ix+1].x-.015,nx));
      dragPt.x=nx;dragPt.y=pos.y;
      drawCurveEditor();requestRender(true);
    });
    const endCurve=()=>{if(dragPt){dragPt=null;state.sliderDragging=false;requestRender(false);pushHist();}};
    curveCanvas.addEventListener('pointerup',endCurve);curveCanvas.addEventListener('pointercancel',endCurve);

    document.querySelectorAll('.curve-tab').forEach(tab=>{
      tab.onclick=e=>{
        document.querySelectorAll('.curve-tab').forEach(t=>t.classList.remove('active'));
        e.target.classList.add('active');
        state.activeCurveChan=e.target.dataset.chan;
        drawCurveEditor();
      };
    });
    $('resetCurveBtn').onclick=()=>{
      getActiveCurves()[state.activeCurveChan]=[{x:0,y:0},{x:1,y:1}];
      drawCurveEditor();updateRailDots();requestRender();pushHist();
    };
    drawCurveEditor();
  }

  /* 全部滑桿填色、僅圓形滑桿觸控移動（CSS pointer-events）、雙擊圓形滑桿歸零 */
  document.querySelectorAll('input[type=range]').forEach(sl=>{
    paintSliderTrack(sl);
    const fn=()=>{sl.value=sl.dataset.default;sl.dispatchEvent(new Event('input',{bubbles:true}));sl.dispatchEvent(new Event('change',{bubbles:true}));};
    const base=sl.id.replace(/Slider$/,'');
    bindDbl(sl,fn);
    [base+'Val',base+'Label'].forEach(k=>{const el=$(k);if(el)bindDbl(el,fn);});
    sl.addEventListener('pointerdown',()=>{state.sliderDragging=true;});
    const endSl=()=>{if(state.sliderDragging){state.sliderDragging=false;clearTimeout(state.fastTimer);requestRender(false);}};
    sl.addEventListener('pointerup',endSl);sl.addEventListener('pointercancel',endSl);
  });

  SLIDERS.forEach(id=>{
    const sl=$(id+'Slider');
    let prevVal=parseInt(sl.value);
    sl.addEventListener('input',e=>{
      const v=parseInt(e.target.value),it=state.queue[state.activeIdx];
      if(v===SLIDER_DEF[id]&&prevVal!==v)haptic(5);
      prevVal=v;
      updateBadge(id,v);
      showSliderHud(sl,v+SUF[id]);
      if(EXPORT_ONLY_SLIDERS.has(id)){updateExportInfo();return;}
      if(it)(GLOBAL_ONLY_SLIDERS.has(id)?it.params:getCurrentParams())[id+'Slider']=v;
      updateRailDots();
      scheduleOverlay();
      requestRender(true);
    });
    sl.addEventListener('change',()=>{
      state.sliderDragging=false;
      if(!EXPORT_ONLY_SLIDERS.has(id)){requestRender(false);pushHist();}
    });
  });

  /* 自訂字元與海報文字 */
  ['asciiCustomText','hpCustomText'].forEach(id=>{
    const el=$(id);if(!el)return;
    el.addEventListener('input',()=>{
      const v=el.value;
      if($('asciiCustomText')&&id!=='asciiCustomText')$('asciiCustomText').value=v;
      if($('hpCustomText')&&id!=='hpCustomText')$('hpCustomText').value=v;
      getCurrentParams().asciiText=v;requestRender(true);
    });
    el.addEventListener('change',()=>{requestRender(false);pushHist();});
  });
  ['posterTitleInput','posterSubInput'].forEach(id=>{
    const el=$(id);if(!el)return;
    el.addEventListener('input',()=>{
      const it=state.queue[state.activeIdx];if(!it)return;
      it.params[id==='posterTitleInput'?'posterTitle':'posterSub']=el.value;
      updateRailDots();scheduleOverlay();requestRender(true);
    });
    el.addEventListener('change',()=>{requestRender(false);pushHist();});
  });

  /* 畫框自由定位、自動吸附、參考線、五維陰影顏色與自訂背景色 */
  const setSnapEnabled=on=>{
    const it=state.queue[state.activeIdx];
    if(it)it.params.frameSnap=on;
    syncFrameUI();
    haptic();
    showTip(on?'🧲 已開啟自動吸附（中心與四邊邊界）':'已關閉自動吸附，可任意微調位置');
  };
  if($('frameSnapCheck'))$('frameSnapCheck').onchange=e=>setSnapEnabled(e.target.checked);
  if($('ffSnap'))$('ffSnap').onclick=()=>{
    const it=state.queue[state.activeIdx];
    const cur=it?(it.params.frameSnap!==false):true;
    setSnapEnabled(!cur);
  };
  if($('frameGuideCheck'))$('frameGuideCheck').onchange=e=>{
    state.showFrameGuides=!!e.target.checked;
    syncFrameUI();
    scheduleOverlay();
    haptic();
  };
  if($('frameCenterBtn'))$('frameCenterBtn').onclick=centerFrameImage;
  if($('ffCenter'))$('ffCenter').onclick=centerFrameImage;
  if($('frameFreeDragBtn'))$('frameFreeDragBtn').onclick=()=>{
    if(!state.queue.length){showTip('請先上傳圖片或載入範例圖');return;}
    state.frameFreeView=true;
    closePanel();
    syncFrameUI();
    syncFrameDragState();
    haptic();
    showTip('✋ 單指拖動圖片位置（自動吸附中心與四邊），雙指可縮放檢視',2600);
  };
  if($('ffDone'))$('ffDone').onclick=()=>{
    state.frameFreeView=false;
    openPanel(GROUPS.length-1);
    haptic();
  };

  if($('shadowColorPicker')){
    $('shadowColorPicker').addEventListener('input',e=>{
      const v=e.target.value;
      if($('shadowColorHex'))$('shadowColorHex').textContent=v.toUpperCase();
      const it=state.queue[state.activeIdx];if(!it)return;
      it.params.shadowColor=v;
      updateRailDots();requestRender(true);
    });
    $('shadowColorPicker').addEventListener('change',()=>{requestRender(false);pushHist();});
  }
  if($('shadowColorResetBtn'))$('shadowColorResetBtn').onclick=()=>{
    const it=state.queue[state.activeIdx];
    if($('shadowColorPicker'))$('shadowColorPicker').value='#000000';
    if($('shadowColorHex'))$('shadowColorHex').textContent='#000000';
    if(!it)return;
    it.params.shadowColor='#000000';
    updateRailDots();requestRender();pushHist();haptic();
  };

  if($('bgColorPicker')){
    $('bgColorPicker').addEventListener('input',e=>{
      const v=e.target.value;
      if($('bgColorHex'))$('bgColorHex').textContent=v.toUpperCase();
      const it=state.queue[state.activeIdx];if(!it)return;
      it.params.bgCustomColor=v;
      if(it.params.frameColorSelect!=='custom'){
        it.params.frameColorSelect='custom';
        if($('frameColorSelect'))$('frameColorSelect').value='custom';
        syncFrameUI();
      }
      updateRailDots();requestRender(true);
    });
    $('bgColorPicker').addEventListener('change',()=>{requestRender(false);pushHist();});
  }

  $('rotationSlider').addEventListener('input',()=>{
    const it=state.queue[state.activeIdx];
    if(it){cancelCrop(true);it.params.cropRect=null;updateExportInfo();}
  });
  SELECTS.forEach(s=>$(s.id).addEventListener('change',()=>{
    saveUI();syncHalftoneUI();syncAsciiUI();syncFrameUI();updateExportInfo();scheduleOverlay();requestRender();pushHist();
  }));

  const setCenter=(a,b)=>{
    [a,b].forEach(id=>{$(id+'Slider').value=50;updateBadge(id,50);});
    saveUI();requestRender();pushHist();haptic();
  };
  $('centerDistortBtn').onclick=()=>setCenter('distortCx','distortCy');
  $('centerRadialBtn').onclick=()=>setCenter('radialCx','radialCy');
  $('symCenterBtn').onclick=()=>setCenter('symCx','symCy');
  $('centerPolarBtn').onclick=()=>setCenter('polarCx','polarCy');
  $('centerFishBtn').onclick=()=>setCenter('fishCx','fishCy');
  $('centerSpherizeBtn').onclick=()=>setCenter('spherizeCx','spherizeCy');
  $('centerKaleidoBtn').onclick=()=>setCenter('kaleidoCx','kaleidoCy');
  $('hpCenterBtn').onclick=()=>setCenter('hpCx','hpCy');

  $('resetAllBtn').onclick=()=>{
    const it=state.queue[state.activeIdx];
    if(!it)return;
    cancelCrop(true);
    if(state.pickTarget)togglePickMode(state.pickTarget,document.querySelector('.picking-btn.on'));
    it.params=defaults();
    it.bgImg=null;it.bgUrl='';it.bgName='';
    it.masks.forEach(freeMask);
    it.masks=[];
    state.activeMaskIdx=-1;scClear();
    renderMaskList();syncMaskUI();
    loadUI();scheduleOverlay();requestRender();pushHist();haptic(10);
    showTip('已復原所有參數');
  };

  /* 按住比較原圖 */
  const compBtn=$('compareBtn');
  compBtn.addEventListener('pointerdown',()=>setCompare(true));
  ['pointerup','pointerleave','pointercancel'].forEach(ev=>compBtn.addEventListener(ev,()=>setCompare(false)));

  /* 20 分頁側邊/底部工具列、抽屜與單頁重設 */
  const dock=$('dock'),rail=$('rail'),panel=$('panel'),handle=$('sheetHandle');
  const groups=[...document.querySelectorAll('#controls > .group')];
  const titleOf=g=>g.querySelector('.st').textContent;
  rail.innerHTML=groups.map((g,i)=>{
    const t=TABS[i]||['•',titleOf(g).slice(0,4)];
    return `<button class="rt" data-gi="${i}" title="${titleOf(g).replace(/"/g,'')}"><span class="ri">${t[0]}</span><span class="rl">${t[1]}</span></button>`;
  }).join('');
  const isMob=()=>matchMedia('(max-width:820px)').matches;

  rail.addEventListener('click',e=>{
    const b=e.target.closest('.rt');if(!b)return;
    const i=+b.dataset.gi;haptic(4);
    state.currentPanelIdx===i?closePanel():openPanel(i);
  });
  $('panelClose').onclick=closePanel;

  $('panelReset').onclick=()=>{
    const cur=state.currentPanelIdx,it=state.queue[state.activeIdx];
    if(!it||cur<2||cur>=groups.length)return;
    const p=getCurrentParams(),gp=it.params;
    if(cur===2){
      cancelCrop(true);gp.cropRect=null;gp.rotationSlider=0;gp.flipH=false;gp.flipV=false;
    }else if(cur===4){
      p.curves=getNewCurvesObj();
    }else{
      GROUP_SLIDERS[cur].forEach(id=>{(GLOBAL_ONLY_SLIDERS.has(id)?gp:p)[id+'Slider']=SLIDER_DEF[id];});
      GROUP_SELECTS[cur].forEach(s=>{(GLOBAL_ONLY_SELECTS.has(s.id)?gp:p)[s.id]=s.def;});
      if(cur===groups.length-1){
        gp.frameOffX=0;gp.frameOffY=0;gp.frameSnap=true;
        gp.shadowColor='#000000';gp.bgCustomColor='#2a2a35';
        gp.posterTitle='';gp.posterSub='';
        it.bgImg=null;it.bgUrl='';it.bgName='';
        clearBgBlurCache();
      }
    }
    loadUI();scheduleOverlay();requestRender();pushHist();haptic(8);
    showTip('已重設「'+titleOf(groups[cur])+'」');
  };

  if(!isMob())openPanel(3);

  /* 手機底部面板拖曳手把（下拉低於 95px 自動收合；點一下循環切換 小／中／大／收合） */
  let drag=null;
  handle.addEventListener('pointerdown',e=>{drag={y:e.clientY,h:panel.offsetHeight,moved:false};try{handle.setPointerCapture(e.pointerId);}catch(_){}});
  handle.addEventListener('pointermove',e=>{
    if(!drag)return;
    const dy=drag.y-e.clientY;if(Math.abs(dy)>5)drag.moved=true;if(!drag.moved)return;
    const nextH=drag.h+dy;
    dock.style.setProperty('--sheet-h',Math.round(Math.max(56,Math.min(innerHeight*0.72,nextH)))+'px');
  });
  const endDrag=()=>{
    if(!drag)return;
    const H=innerHeight;
    if(!drag.moved){
      const steps=[.24,.38,.58].map(v=>Math.round(H*v)),h=panel.offsetHeight;
      const nxt=steps.find(s=>s>h+14);
      if(nxt)dock.style.setProperty('--sheet-h',nxt+'px');
      else{dock.style.setProperty('--sheet-h',Math.round(H*0.30)+'px');closePanel();drag=null;return;}
    }else if(panel.offsetHeight<95){
      dock.style.setProperty('--sheet-h',Math.round(H*0.30)+'px');
      closePanel();drag=null;return;
    }
    drag=null;relayout();
  };
  handle.addEventListener('pointerup',endDrag);handle.addEventListener('pointercancel',endDrag);

  /* 頂部列 */
  $('tbUndo').onclick=()=>$('undoBtn').click();
  $('tbRedo').onclick=()=>$('redoBtn').click();
  $('tbExport').onclick=()=>{state.currentPanelIdx===groups.length-1?closePanel():openPanel(groups.length-1);};
  const tc=$('tbCompare');
  tc.addEventListener('pointerdown',e=>{e.preventDefault();if(state.queue[state.activeIdx])setCompare(true);});
  ['pointerup','pointerleave','pointercancel'].forEach(t=>tc.addEventListener(t,()=>setCompare(false)));

  /* 全域鍵盤快捷鍵、剪貼簿貼上圖片與失焦防護 */
  window.addEventListener('paste',e=>{
    const fs=[...((e.clipboardData&&e.clipboardData.files)||[])].filter(f=>f.type.startsWith('image/'));
    if(fs.length){e.preventDefault();handleFiles(fs);}
  });
  ['dragover','drop'].forEach(t=>window.addEventListener(t,e=>e.preventDefault()));
  window.addEventListener('blur',()=>{state.spaceDown=false;if(state.comparing)setCompare(false);state.sliderDragging=false;});
  window.addEventListener('resize',()=>{fitCanvas();updatePin();updateCropDOM();updateSplitDOM();scheduleOverlay();});

  const noTyp=e=>!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)||e.target.type==='range';
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(isPresetModalOpen()){closePresetModal();return;}
      if(state.cropping){cancelCrop(false);return;}
      if(state.pickTarget){togglePickMode(state.pickTarget,document.querySelector('.picking-btn.on'));return;}
      if(state.maskEditMode){$('toggleMaskModeBtn').click();return;}
      if(state.frameFreeView){state.frameFreeView=false;openPanel(groups.length-1);return;}
    }
    if((e.ctrlKey||e.metaKey)&&!(e.target.tagName==='INPUT'&&e.target.type==='text')){
      const k=e.key.toLowerCase();
      if(k==='s'){e.preventDefault();$('downloadBtn').click();return;}
      if(k==='o'){e.preventDefault();$('fileInput').click();return;}
      if(k==='0'){e.preventDefault();state.zoomScale=1;state.panX=state.panY=0;updateCanvasTransform();return;}
      if(k==='z'){e.preventDefault();if(e.shiftKey)$('redoBtn').click();else $('undoBtn').click();return;}
      if(k==='y'){e.preventDefault();$('redoBtn').click();return;}
    }
    if(!noTyp(e))return;
    if(e.code==='Space')state.spaceDown=true;
    if(e.key==='\\'&&!e.repeat)setCompare(true);
    if((e.key==='['||e.key===']')&&state.maskEditMode){
      const sl=$('brushSize'),v=Math.max(5,Math.min(250,parseInt(sl.value)+(e.key===']'?10:-10)));
      sl.value=v;sl.dispatchEvent(new Event('input',{bubbles:true}));
    }
  });
  window.addEventListener('keyup',e=>{
    if(e.code==='Space')state.spaceDown=false;
    if(e.key==='\\')setCompare(false);
  });
}
