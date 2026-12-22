import {
  QUEUE_MAX,
  HIST_MAX,
  PRESET_KEY,
  RECIPES,
  RANDOM_POOL,
  SELECTS,
  SLIDER_DEF,
  GLOBAL_ONLY_SELECTS
} from './config.js?v=13.0.0';
import { state, defaults, getCurrentParams } from './state.js?v=13.0.0';
import { $, haptic, showTip, makeWorkCanvas } from './utils.js?v=12.0.0';
import { scClear, requestRender } from './pipeline.js?v=13.0.0';
import { freeMask, renderMaskList, syncMaskUI, scheduleOverlay } from './masking.js?v=13.0.0';
import { cancelCrop, updateCanvasTransform, syncFrameDragState, togglePickMode } from './viewport.js?v=13.0.0';
import { loadUI, updateRailDots, syncFrameUI } from './ui.js?v=13.0.0';
import { updateExportInfo } from './export.js?v=13.0.0';
import { clearBgBlurCache } from './stages/texture_frame.js?v=13.0.0';

/* ========== 圖片佇列、Mipmap、空狀態與範例圖 ========== */
const escHtml=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function releaseItemUrls(it){
  if(!it)return;
  if(it.thumbUrl)URL.revokeObjectURL(it.thumbUrl);
  if(it._bgUrls){
    for(const u of it._bgUrls){
      if(!state.queue.some(q=>q!==it&&(q.bgUrl===u||(q._bgUrls&&q._bgUrls.has(u))))){
        URL.revokeObjectURL(u);
      }
    }
    it._bgUrls.clear();
  }
}

export function syncBottomStrip(){
  const bar=$('thumbBar'),strip=$('bottomStrip');
  const mf=$('maskFloat'),ff=$('frameFloat');
  const barActive=!!((mf&&mf.classList.contains('show'))||(ff&&ff.classList.contains('show')));
  const showThumbs=state.queue.length>0&&!barActive;
  if(bar)bar.style.display=showThumbs?'flex':'none';
  if(strip)strip.style.display=(showThumbs||barActive)?'flex':'none';
}

export function syncEmptyUI(){
  const has=state.queue.length>0;
  $('emptyHero').classList.toggle('hidden',has);
  $('stageCanvas').style.display=has?'block':'none';
  $('histBox').classList.toggle('show',has&&state.showHist);
  if(!has){
    $('overlayCanvas').style.display='none';
    $('splitLine').style.display='none';
    if($('maskFloat'))$('maskFloat').classList.remove('show');
    if($('frameFloat'))$('frameFloat').classList.remove('show');
  }
  syncBottomStrip();
  syncFrameDragState();
}

export function rawDims(it,ignoreCrop=false){
  if(!it||!it.img)return[100,100];
  const iw=it.img.naturalWidth||it.img.width;
  const ih=it.img.naturalHeight||it.img.height;
  const rad=(it.params.rotationSlider||0)*Math.PI/180;
  const c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
  let rw=Math.max(1,Math.round(iw*c+ih*s));
  let rh=Math.max(1,Math.round(iw*s+ih*c));
  if(!ignoreCrop&&it.params.cropRect){
    rw=Math.max(1,Math.round(rw*it.params.cropRect.w));
    rh=Math.max(1,Math.round(rh*it.params.cropRect.h));
  }
  return[rw,rh];
}

export function getMip(it,sc){
  if(!it.mips)it.mips=[it.img];
  const iw=it.img.naturalWidth||it.img.width,ih=it.img.naturalHeight||it.img.height;
  let lv=0;
  while(lv<8&&Math.pow(.5,lv+1)>=sc*1.0001){
    lv++;
    if(!it.mips[lv]){
      const f=Math.pow(2,lv),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(iw/f));c.height=Math.max(1,Math.round(ih/f));
      const x=c.getContext('2d');x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';
      x.drawImage(it.mips[lv-1],0,0,c.width,c.height);it.mips[lv]=c;
    }
  }
  return it.mips[lv];
}

export function buildOrientedBase(it,tw,th){
  const iw=it.img.naturalWidth||it.img.width,ih=it.img.naturalHeight||it.img.height;
  const rad=(it.params.rotationSlider||0)*Math.PI/180,co=Math.abs(Math.cos(rad)),si=Math.abs(Math.sin(rad));
  const fw=iw*co+ih*si,fh=iw*si+ih*co,cr=it.params.cropRect||{x:0,y:0,w:1,h:1};
  const sx=tw/(cr.w*fw),sy=th/(cr.h*fh),src=getMip(it,Math.max(sx,sy));
  const out=document.createElement('canvas');out.width=tw;out.height=th;
  const c=out.getContext('2d');c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.setTransform(sx,0,0,sy,-cr.x*fw*sx,-cr.y*fh*sy);
  c.translate(fw/2,fh/2);c.rotate(rad);c.scale(it.params.flipH?-1:1,it.params.flipV?-1:1);
  c.drawImage(src,-iw/2,-ih/2,iw,ih);
  return out;
}

export function updateExpoDropdown(){
  const sel=$('expoSrcSelect');if(!sel)return;
  const cur=sel.value;
  sel.innerHTML='<option value="-1">無</option>'+state.queue.map((it,i)=>`<option value="${i}">#${i+1} ${escHtml(it.name.slice(0,18))}</option>`).join('');
  if([...sel.options].some(o=>o.value===cur))sel.value=cur;
}

/* 載入第 1 張照片即顯示底部狀態縮圖列，且右上角常駐關閉叉叉 */
export function renderThumbBar(){
  const bar=$('thumbBar');if(!bar)return;
  syncBottomStrip();
  if(!state.queue.length){bar.innerHTML='';return;}

  const cur=state.queue[state.activeIdx];
  let metaHtml='';
  if(cur&&cur.img){
    const iw=cur.img.naturalWidth||cur.img.width,ih=cur.img.naturalHeight||cur.img.height;
    metaHtml=`<span class="th-meta">${state.activeIdx+1}/${state.queue.length} · ${escHtml(cur.name.slice(0,26))} (${iw}×${ih})</span>`;
  }

  bar.innerHTML=state.queue.map((it,i)=>`
    <div class="th-wrap">
      <img class="th${i===state.activeIdx?' active':''}" src="${it.thumbUrl}" data-idx="${i}" title="${escHtml(it.name)}">
      <span class="th-del" data-del="${i}" title="關閉此照片">×</span>
    </div>
  `).join('')+metaHtml;

  bar.querySelectorAll('.th').forEach(el=>{
    el.onclick=()=>{
      state.activeIdx=parseInt(el.dataset.idx);
      state.activeMaskIdx=state.queue[state.activeIdx].masks.length?0:-1;
      cancelCrop(true);
      renderThumbBar();renderMaskList();syncMaskUI();updateExpoDropdown();loadUI();updateHistBtns();scheduleOverlay();requestRender();
    };
  });
  bar.querySelectorAll('.th-del').forEach(el=>{
    el.onclick=e=>{
      e.stopPropagation();
      const idx=parseInt(el.dataset.del);
      const rem=state.queue.splice(idx,1)[0];
      state.dataVer++;
      if(idx<state.activeIdx)state.activeIdx--;
      const fx=p=>{const v=parseInt(p.expoSrcSelect);if(v===idx)p.expoSrcSelect='-1';else if(v>idx)p.expoSrcSelect=String(v-1);};
      state.queue.forEach(q=>{fx(q.params);q.masks.forEach(m=>fx(m.params));});
      if(rem&&rem.mips)rem.mips.forEach(c=>{if(c&&c!==rem.img)c.width=c.height=0;});
      if(rem){rem.masks.forEach(freeMask);releaseItemUrls(rem);}
      if(state.activeIdx>=state.queue.length)state.activeIdx=Math.max(0,state.queue.length-1);
      state.activeMaskIdx=state.queue[state.activeIdx]&&state.queue[state.activeIdx].masks.length?0:-1;
      cancelCrop(true);scClear();

      if(!state.queue.length){
        if(state.pickTarget)togglePickMode(state.pickTarget,document.querySelector('.picking-btn.on'));
        if(state.splitMode){
          state.splitMode=false;
          $('tbSplit').classList.remove('on');
          if($('splitBtn'))$('splitBtn').classList.remove('on');
        }
        state.maskEditMode=false;
        state.frameFreeView=false;
        state.frameGuides=null;
        state.lastPreviewBase=null;
      }

      syncEmptyUI();renderThumbBar();renderMaskList();syncMaskUI();syncFrameUI();syncFrameDragState();updateExpoDropdown();updateHistBtns();
      if(state.queue.length){loadUI();scheduleOverlay();requestRender();}
      else{
        const canvas=$('stageCanvas'),overlay=$('overlayCanvas');
        canvas.width=0;canvas.height=0;overlay.width=0;overlay.height=0;
        updateExportInfo();updateRailDots();
      }
    };
  });
}

export async function handleFiles(fileList){
  const files=[...fileList].filter(f=>f.type.startsWith('image/'));
  if(!files.length)return;
  const remain=QUEUE_MAX-state.queue.length;
  if(remain<=0){showTip(`已達最多 ${QUEUE_MAX} 張上限`);return;}
  const batch=files.slice(0,remain);
  showTip(`正在載入 ${batch.length} 張圖片...`,0);
  const ver=++state.queueVer;

  for(const f of batch){
    const url=URL.createObjectURL(f);
    const img=await new Promise(res=>{
      const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=url;
    });
    if(!img||ver!==state.queueVer){URL.revokeObjectURL(url);continue;}
    state.queue.push({
      id:'img_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
      name:f.name,img,thumbUrl:url,
      bgImg:null,bgUrl:'',bgName:'',_bgUrls:new Set(),
      params:defaults(),masks:[],hist:[],histIdx:-1
    });
    state.activeIdx=state.queue.length-1;
    pushHist();
  }
  state.activeMaskIdx=-1;
  syncEmptyUI();renderThumbBar();renderMaskList();syncMaskUI();syncFrameDragState();updateExpoDropdown();loadUI();updateHistBtns();
  state.zoomScale=1;state.panX=0;state.panY=0;updateCanvasTransform();
  requestRender();
  showTip(`已載入 ${batch.length} 張圖片`);
}

/* ========== 復原 / 重做 (Undo / Redo) ========== */
export function cloneSnapshot(it){
  const bgRef=it.bgImg?{img:it.bgImg,url:it.bgUrl||'',name:it.bgName||''}:null;
  const s={
    params:JSON.parse(JSON.stringify(it.params)),
    bgRef,
    masks:it.masks.map(m=>({
      id:m.id,name:m.name,protect:m.protect,invert:!!m.invert,activeCompIdx:m.activeCompIdx,
      params:JSON.parse(JSON.stringify(m.params)),
      comps:m.comps.map(c=>{
        if(c.type==='brush'&&c.canvas){
          if(!c._url||c._urlv!==c._dv){c._url=c.canvas.toDataURL();c._urlv=c._dv;}
          return{id:c.id,type:'brush',op:c.op,dataUrl:c._url,w:c.canvas.width,h:c.canvas.height,dv:c._dv||0};
        }
        return{...c};
      })
    }))
  };
  s.sig=JSON.stringify([
    s.params,
    bgRef?bgRef.url||bgRef.name:'',
    s.masks.map(m=>[m.id,m.name,m.protect,m.invert,m.params,m.comps.map(c=>c.type==='brush'?[c.id,c.op,c.dv]:c)])
  ]);
  return s;
}

export function updateHistBtns(){
  const it=state.queue[state.activeIdx];
  $('undoBtn').disabled=!it||it.histIdx<=0;
  $('redoBtn').disabled=!it||it.histIdx>=it.hist.length-1;
  if($('tbUndo')){$('tbUndo').disabled=$('undoBtn').disabled;$('tbRedo').disabled=$('redoBtn').disabled;}
}

export function pushHist(){
  const it=state.queue[state.activeIdx];if(!it)return;
  const snap=cloneSnapshot(it),last=it.hist[it.histIdx];
  if(last&&last.sig===snap.sig)return;
  if(it.histIdx<it.hist.length-1)it.hist=it.hist.slice(0,it.histIdx+1);
  it.hist.push(snap);
  if(it.hist.length>HIST_MAX)it.hist.shift();
  it.histIdx=it.hist.length-1;
  updateHistBtns();
}

export async function applySnapshot(it,snap){
  updateHistBtns();
  it.params=JSON.parse(JSON.stringify(snap.params));
  it.bgImg=snap.bgRef?snap.bgRef.img:null;
  it.bgUrl=snap.bgRef?snap.bgRef.url:'';
  it.bgName=snap.bgRef?snap.bgRef.name:'';
  clearBgBlurCache();

  const tok=it._tok=(it._tok||0)+1;
  const nm=await Promise.all(snap.masks.map(async m=>{
    const comps=await Promise.all(m.comps.map(async c=>{
      if(c.type==='brush'){
        const nc=document.createElement('canvas');nc.width=c.w||512;nc.height=c.h||512;
        if(c.dataUrl){
          await new Promise(res=>{
            const im=new Image();im.onload=()=>{nc.getContext('2d').drawImage(im,0,0,nc.width,nc.height);res();};im.onerror=res;im.src=c.dataUrl;
          });
        }
        return{id:c.id,type:'brush',op:c.op,canvas:nc,_dv:c.dv||0,_url:c.dataUrl,_urlv:c.dv||0};
      }
      return{...c};
    }));
    return{
      id:m.id,name:m.name,protect:m.protect,invert:!!m.invert,activeCompIdx:m.activeCompIdx,
      params:JSON.parse(JSON.stringify(m.params)),comps,_dirty:true
    };
  }));
  if(it._tok!==tok){nm.forEach(freeMask);return;}
  it.masks.forEach(freeMask);it.masks=nm;
  if(state.activeMaskIdx>=it.masks.length)state.activeMaskIdx=it.masks.length-1;
  renderMaskList();syncMaskUI();loadUI();scheduleOverlay();requestRender();updateHistBtns();
}

/* ========== 本地預設集 (LocalStorage + 自訂 Modal) ========== */
export function loadPresets(){
  try{return JSON.parse(localStorage.getItem(PRESET_KEY)||'{}');}catch(_){return{};}
}

export function refreshPresetSelect(){
  const sel=$('presetSelect'),ps=loadPresets(),keys=Object.keys(ps);
  sel.innerHTML=keys.length?keys.map(k=>`<option value="${escHtml(k)}">${escHtml(k)}</option>`).join(''):'<option value="">(無預設)</option>';
}

export function isPresetModalOpen(){
  const m=$('presetModal');
  return !!(m&&m.classList.contains('open'));
}

export function closePresetModal(){
  const m=$('presetModal');
  if(m)m.classList.remove('open');
}

function keepFrameAndGeo(p){
  return{
    flipH:p.flipH,flipV:p.flipV,cropRect:p.cropRect,rotationSlider:p.rotationSlider,
    canvasRatioSelect:p.canvasRatioSelect,fitModeSelect:p.fitModeSelect,
    frameImgScaleSlider:p.frameImgScaleSlider,frameOffX:p.frameOffX,frameOffY:p.frameOffY,frameSnap:p.frameSnap,
    frameSizeSlider:p.frameSizeSlider,frameRadiusSlider:p.frameRadiusSlider,
    frameShadowSlider:p.frameShadowSlider,shadowBlurSlider:p.shadowBlurSlider,
    shadowDistSlider:p.shadowDistSlider,shadowAngleSlider:p.shadowAngleSlider,shadowColor:p.shadowColor,
    frameColorSelect:p.frameColorSelect,bgCustomColor:p.bgCustomColor,bgBlurSlider:p.bgBlurSlider,
    paletteStripSelect:p.paletteStripSelect,posterTitle:p.posterTitle,posterSub:p.posterSub
  };
}

export function initStorage(){
  const wrap=$('canvasWrapper'),pModal=$('presetModal'),pInput=$('presetNameInput');

  /* 內建範例藝術圖 */
  $('loadDemoBtn').onclick=()=>{
    const c=makeWorkCanvas(1200,1500),ctx=c.getContext('2d');
    const bg=ctx.createLinearGradient(0,0,1200,1500);
    bg.addColorStop(0,'#0f172a');bg.addColorStop(0.45,'#312e81');bg.addColorStop(0.75,'#be185d');bg.addColorStop(1,'#f59e0b');
    ctx.fillStyle=bg;ctx.fillRect(0,0,1200,1500);
    const sun=ctx.createRadialGradient(640,480,30,640,480,320);
    sun.addColorStop(0,'#fff7ed');sun.addColorStop(0.35,'#fb923c');sun.addColorStop(0.75,'rgba(244,63,94,0.45)');sun.addColorStop(1,'rgba(244,63,94,0)');
    ctx.fillStyle=sun;ctx.beginPath();ctx.arc(640,480,320,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='rgba(15,23,42,0.82)';
    ctx.beginPath();ctx.moveTo(140,1500);ctx.lineTo(140,780);ctx.arc(440,780,300,Math.PI,0);ctx.lineTo(740,1500);ctx.closePath();ctx.fill();
    const g2=ctx.createLinearGradient(440,500,1080,1450);
    g2.addColorStop(0,'#38bdf8');g2.addColorStop(0.5,'#818cf8');g2.addColorStop(1,'#f472b6');
    ctx.fillStyle=g2;ctx.globalCompositeOperation='screen';
    ctx.beginPath();ctx.arc(820,980,290,0,Math.PI*2);ctx.fill();
    ctx.globalCompositeOperation='source-over';
    ctx.strokeStyle='rgba(255,255,255,0.85)';ctx.lineWidth=6;
    for(let i=0;i<6;i++){ctx.beginPath();ctx.arc(600,720,160+i*52,0.2,Math.PI*1.35);ctx.stroke();}
    ctx.fillStyle='#ffffff';
    for(let i=0;i<18;i++){const x=120+(i*197)%960,y=100+(i*283)%1250;ctx.beginPath();ctx.arc(x,y,4+(i%5)*3,0,Math.PI*2);ctx.fill();}
    c.toBlob(blob=>{
      if(!blob)return;
      const f=new File([blob],'Demo_Studio_Art.png',{type:'image/png'});
      handleFiles([f]);
    },'image/png');
  };

  $('fileInput').onchange=e=>{handleFiles(e.target.files);e.target.value='';};

  /* 上傳與清除自訂模糊背景圖 */
  if($('bgFileInput')){
    $('bgFileInput').onchange=async e=>{
      const f=e.target.files&&e.target.files[0];
      e.target.value='';
      if(!f||!f.type.startsWith('image/'))return;
      const it=state.queue[state.activeIdx];
      if(!it){showTip('請先上傳主要照片');return;}
      const url=URL.createObjectURL(f);
      const img=await new Promise(res=>{
        const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=url;
      });
      if(!img){URL.revokeObjectURL(url);showTip('背景圖片載入失敗');return;}
      const curIt=state.queue[state.activeIdx];
      if(!curIt){URL.revokeObjectURL(url);return;}
      if(!curIt._bgUrls)curIt._bgUrls=new Set();
      curIt._bgUrls.add(url);
      curIt.bgImg=img;
      curIt.bgUrl=url;
      curIt.bgName=f.name;
      curIt.params.frameColorSelect='blur';
      clearBgBlurCache();
      loadUI();
      requestRender();
      pushHist();
      haptic(8);
      const P=curIt.params;
      const coversFull=(P.canvasRatioSelect||'original')==='original'&&(P.frameSizeSlider||0)===0&&(P.frameImgScaleSlider??100)>=100&&Math.abs(P.frameOffX||0)<1e-4&&Math.abs(P.frameOffY||0)<1e-4;
      showTip('🖼 已載入背景圖：'+f.name+(coversFull?'（增加邊界寬度或切換畫布比例即可顯露背景）':''),3200);
    };
  }
  if($('clearBgImgBtn')){
    $('clearBgImgBtn').onclick=()=>{
      const it=state.queue[state.activeIdx];
      if(!it||!it.bgImg)return;
      it.bgImg=null;
      it.bgUrl='';
      it.bgName='';
      clearBgBlurCache();
      loadUI();
      requestRender();
      pushHist();
      haptic();
      showTip('已改回使用當前作品作為模糊背景');
    };
  }

  wrap.addEventListener('dragover',e=>{e.preventDefault();wrap.classList.add('dragover');});
  wrap.addEventListener('dragleave',()=>wrap.classList.remove('dragover'));
  wrap.addEventListener('drop',e=>{e.preventDefault();wrap.classList.remove('dragover');if(e.dataTransfer.files)handleFiles(e.dataTransfer.files);});

  $('undoBtn').onclick=()=>{const it=state.queue[state.activeIdx];if(!it||it.histIdx<=0)return;it.histIdx--;haptic();applySnapshot(it,it.hist[it.histIdx]);};
  $('redoBtn').onclick=()=>{const it=state.queue[state.activeIdx];if(!it||it.histIdx>=it.hist.length-1)return;it.histIdx++;haptic();applySnapshot(it,it.hist[it.histIdx]);};

  /* 碎片種子（位於「解構與對稱」區塊）、隨機重構與微調變體 */
  $('seedBtn').onclick=()=>{const p=getCurrentParams();p.shatterSeed=Math.random();requestRender();pushHist();haptic();showTip('🔀 已更換隨機碎片種子');};
  $('lockSeedBtn').onclick=()=>{
    state.seedLocked=!state.seedLocked;
    $('lockSeedBtn').innerText=state.seedLocked?'🔒 碎片種子已鎖定':'🔓 鎖定碎片種子';
    $('lockSeedBtn').classList.toggle('on',state.seedLocked);
    haptic();
  };

  $('randomBtn').onclick=()=>{
    if(!state.queue[state.activeIdx])return;
    const p=getCurrentParams(),amt=(parseInt($('diffSlider').value)||50)/100;
    const oldSeed=p.shatterSeed;
    const keep={
      ...keepFrameAndGeo(p),
      orderSelect:p.orderSelect,noiseSlider:p.noiseSlider,asciiText:p.asciiText,expoSrcSelect:p.expoSrcSelect
    };
    Object.assign(p,defaults(),keep);
    p.shatterSeed=state.seedLocked?oldSeed:Math.random();

    const count=Math.max(2,Math.round(2+amt*5));
    for(let i=0;i<count;i++){
      const id=RANDOM_POOL[Math.floor(Math.random()*RANDOM_POOL.length)];
      const sl=$(id+'Slider');if(!sl)continue;
      const mn=parseFloat(sl.min),mx=parseFloat(sl.max),df=SLIDER_DEF[id]||0;
      const span=(mx-mn)*amt;
      const dir=mn<0?(Math.random()*2-1):Math.random();
      p[id+'Slider']=Math.round(Math.max(mn,Math.min(mx,df+dir*span)));
    }
    SELECTS.forEach(s=>{
      if(s.id==='expoSrcSelect'||s.id==='orderSelect'||GLOBAL_ONLY_SELECTS.has(s.id))return;
      const el=$(s.id);
      if(el&&el.options.length&&Math.random()<amt*0.5){
        p[s.id]=el.options[Math.floor(Math.random()*el.options.length)].value;
      }
    });
    loadUI();requestRender();pushHist();haptic(8);
  };

  $('mutateBtn').onclick=()=>{
    if(!state.queue[state.activeIdx])return;
    const p=getCurrentParams();
    if(!state.seedLocked)p.shatterSeed=Math.random();
    let mutated=0;
    RANDOM_POOL.forEach(id=>{
      const v=p[id+'Slider'],df=SLIDER_DEF[id]||0;
      if(v!==df){
        const sl=$(id+'Slider'),mn=parseFloat(sl.min),mx=parseFloat(sl.max);
        const delta=(Math.random()*2-1)*(mx-mn)*0.16;
        p[id+'Slider']=Math.round(Math.max(mn,Math.min(mx,v+delta)));
        mutated++;
      }
    });
    if(mutated===0){
      for(let i=0;i<2;i++){
        const id=RANDOM_POOL[Math.floor(Math.random()*RANDOM_POOL.length)];
        const sl=$(id+'Slider'),mn=parseFloat(sl.min),mx=parseFloat(sl.max);
        p[id+'Slider']=Math.round(mn<0?(Math.random()*2-1)*mx*0.4:mx*(0.2+Math.random()*0.35));
      }
    }
    loadUI();requestRender();pushHist();haptic(8);
    showTip('✨ 已微調現有風格變體');
  };

  /* 8 組精選配方 */
  document.querySelectorAll('.recipe-btn').forEach(btn=>{
    btn.onclick=()=>{
      if(!state.queue[state.activeIdx]){showTip('請先上傳圖片或載入範例圖');return;}
      const r=RECIPES[btn.dataset.recipe];if(!r)return;
      const p=getCurrentParams();
      const keep=keepFrameAndGeo(p);
      Object.assign(p,defaults(),keep,r);
      loadUI();requestRender();pushHist();haptic(8);
      showTip('已套用配方：'+btn.innerText);
    };
  });

  /* 預設 Modal 與 CRUD（相容既有 art_deconstruct_v10_presets） */
  $('savePresetBtn').onclick=()=>{
    if(!state.queue[state.activeIdx])return;
    pInput.value='我的風格 '+(Object.keys(loadPresets()).length+1);
    pModal.classList.add('open');
    setTimeout(()=>{pInput.focus();pInput.select();},50);
  };
  $('presetModalCancel').onclick=closePresetModal;
  pModal.addEventListener('click',e=>{if(e.target===pModal)closePresetModal();});
  $('presetModalOk').onclick=()=>{
    const name=(pInput.value||'').trim();
    if(!name){showTip('請輸入預設名稱');return;}
    const ps=loadPresets();
    const snap=JSON.parse(JSON.stringify(getCurrentParams()));
    ['cropRect','rotationSlider','flipH','flipV','expoSrcSelect','diffSlider'].forEach(k=>delete snap[k]);
    ps[name]=snap;
    try{localStorage.setItem(PRESET_KEY,JSON.stringify(ps));}
    catch(_){showTip('儲存空間不足，請刪除舊預設');closePresetModal();return;}
    refreshPresetSelect();$('presetSelect').value=name;
    closePresetModal();showTip('已儲存預設：'+name);haptic();
  };
  pInput.addEventListener('keydown',e=>{if(e.key==='Enter')$('presetModalOk').click();else if(e.key==='Escape')closePresetModal();});

  $('applyPresetBtn').onclick=()=>{
    if(!state.queue[state.activeIdx])return;
    const k=$('presetSelect').value,ps=loadPresets();
    if(!k||!ps[k])return;
    const p=getCurrentParams(),pp=JSON.parse(JSON.stringify(ps[k]));
    ['expoSrcSelect','diffSlider','frameStyleSelect','igPaddingSlider'].forEach(key=>delete pp[key]);
    const geoKeep={flipH:p.flipH,flipV:p.flipV,cropRect:p.cropRect,rotationSlider:p.rotationSlider,expoSrcSelect:p.expoSrcSelect};
    Object.assign(p,defaults(),geoKeep,pp);
    loadUI();requestRender();pushHist();haptic();
    showTip('已套用預設：'+k);
  };
  $('delPresetBtn').onclick=()=>{
    const k=$('presetSelect').value,ps=loadPresets();
    if(!k||!ps[k])return;
    delete ps[k];
    try{localStorage.setItem(PRESET_KEY,JSON.stringify(ps));}catch(_){}
    refreshPresetSelect();showTip('已刪除預設');
  };

  /* 複製 / 貼上參數 / 批次套用 */
  const copyP=g=>{
    const o=JSON.parse(JSON.stringify(g?state.queue[state.activeIdx].params:getCurrentParams()));
    ['cropRect','rotationSlider','flipH','flipV','expoSrcSelect'].forEach(k=>delete o[k]);
    return o;
  };
  $('copyParamsBtn').onclick=()=>{if(!state.queue[state.activeIdx])return;state.paramClip=copyP();showTip('已複製目前參數');haptic();};
  $('pasteParamsBtn').onclick=()=>{
    if(!state.queue[state.activeIdx])return;
    if(!state.paramClip){showTip('尚未複製參數');return;}
    Object.assign(getCurrentParams(),JSON.parse(JSON.stringify(state.paramClip)));
    loadUI();requestRender();pushHist();showTip('已貼上參數');haptic();
  };
  $('applyAllBtn').onclick=()=>{
    if(state.queue.length<2){showTip('只有一張圖片');return;}
    const cur=state.activeIdx,srcIt=state.queue[cur],src=copyP(true);
    state.queue.forEach((q,i)=>{
      if(i===cur)return;
      Object.assign(q.params,JSON.parse(JSON.stringify(src)));
      if(srcIt.bgImg){
        if(!q._bgUrls)q._bgUrls=new Set();
        if(srcIt.bgUrl)q._bgUrls.add(srcIt.bgUrl);
        q.bgImg=srcIt.bgImg;q.bgUrl=srcIt.bgUrl;q.bgName=srcIt.bgName;
      }
      state.activeIdx=i;pushHist();
    });
    state.activeIdx=cur;updateHistBtns();showTip(`已套用至其他 ${state.queue.length-1} 張圖片`);haptic();
  };
}
