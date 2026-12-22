import { IS_MOBILE } from './config.js?v=13.0.0';
import { state, defaults } from './state.js?v=13.0.0';
import {
  $,
  haptic,
  paintSliderTrack,
  cloneCanvas,
  rgbToHsl
} from './utils.js?v=12.0.0';
import { rawDims, pushHist, syncBottomStrip } from './storage.js?v=13.0.0';
import { requestRender } from './pipeline.js?v=13.0.0';
import {
  cancelCrop,
  toggleSplitMode,
  togglePickMode,
  updatePin,
  drawFrameGuides,
  syncFrameDragState
} from './viewport.js?v=13.0.0';
import { loadUI, saveUI, updateBadge, syncFrameUI } from './ui.js?v=13.0.0';

/* ========== Lightroom 級別分層遮色片系統（含亮度遮色片與雙指防誤觸） ========== */
let dragMode=null,lastPt=null,startPt=null,origComp=null,brushBackup=null,brushCompRef=null;

export function freeMask(m){
  if(!m)return;
  if(m._cs){for(const k in m._cs){m._cs[k].width=m._cs[k].height=0;}m._cs=null;}
  if(m.comps)m.comps.forEach(c=>{if(c.canvas){c.canvas.width=0;c.canvas.height=0;c.canvas=null;}});
}

export function activeMask(){
  const it=state.queue[state.activeIdx];
  if(!it||state.activeMaskIdx<0||!it.masks[state.activeMaskIdx])return null;
  return it.masks[state.activeMaskIdx];
}

export function activeComp(){
  if(!state.maskEditMode)return null;
  const m=activeMask();
  if(!m||m.activeCompIdx<0||!m.comps[m.activeCompIdx])return null;
  return m.comps[m.activeCompIdx];
}

export function makeComp(type,op='add'){
  const id='c_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  if(type==='brush'){
    const c=document.createElement('canvas'),it=state.queue[state.activeIdx];let bw=1024,bh=1024;
    if(it){const[rw,rh]=rawDims(it),k=1024/Math.max(rw,rh);bw=Math.max(16,Math.round(rw*k));bh=Math.max(16,Math.round(rh*k));}
    c.width=bw;c.height=bh;
    return{id,type:'brush',op,canvas:c,_dv:0};
  }
  if(type==='linear')return{id,type:'linear',op,x1:0.25,y1:0.5,x2:0.75,y2:0.5,feather:50};
  if(type==='luma')return{id,type:'luma',op,mode:'highlights',thresh:55,feather:40};
  return{id,type:'radial',op,cx:0.5,cy:0.5,size:30,round:100,angle:0,feather:50};
}

export function createMaskLayer(firstType){
  const it=state.queue[state.activeIdx];if(!it)return;
  const idx=it.masks.length+1;
  const m={
    id:'m_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
    name:`遮色片 ${idx}`,
    protect:false,
    invert:false,
    activeCompIdx:0,
    comps:[makeComp(firstType,'add')],
    params:Object.assign(defaults(),{noiseSlider:0}),
    _dirty:true
  };
  it.masks.push(m);
  state.activeMaskIdx=it.masks.length-1;
  renderMaskList();syncMaskUI();loadUI();scheduleOverlay();requestRender();pushHist();haptic();
}

export function addCompToActiveMask(type,op){
  const m=activeMask();if(!m)return;
  const c=makeComp(type,op);
  m.comps.push(c);
  m.activeCompIdx=m.comps.length-1;
  m._dirty=true;
  renderMaskList();syncMaskUI();scheduleOverlay();requestRender();pushHist();haptic();
}

export function evaluateMaskAlpha(m,w,h,baseCanvas,baseKey=''){
  if(!m||!m.comps||!m.comps.length)return null;
  if(m._dirty){
    m._v=++state.maskVer;
    if(m._cs)for(const k in m._cs){m._cs[k].width=m._cs[k].height=0;}
    m._cs={};m._dirty=false;
  }
  m._cs=m._cs||{};
  const hasLuma=m.comps.some(c=>c.type==='luma');
  const ck=w+'x'+h+(m.invert?'_I':'')+(hasLuma?'_'+baseKey:'');
  if(m._cs[ck])return m._cs[ck];
  const ks=Object.keys(m._cs);if(ks.length>3){m._cs[ks[0]].width=m._cs[ks[0]].height=0;delete m._cs[ks[0]];}
  const mc=m._cs[ck]=document.createElement('canvas');
  mc.width=w;mc.height=h;
  const ctx=mc.getContext('2d');
  ctx.clearRect(0,0,w,h);

  const tmp=document.createElement('canvas');
  tmp.width=w;tmp.height=h;
  const tctx=tmp.getContext('2d');

  for(const c of m.comps){
    tctx.clearRect(0,0,w,h);
    if(c.type==='brush'&&c.canvas){
      tctx.drawImage(c.canvas,0,0,w,h);
    }else if(c.type==='luma'){
      const ref=baseCanvas||state.lastPreviewBase;
      if(ref&&ref.width>0&&ref.height>0){
        tctx.drawImage(ref,0,0,w,h);
        const id=tctx.getImageData(0,0,w,h),d=id.data;
        const thr=(c.thresh??55)/100,fw=Math.max(0.02,(c.feather??40)/100*0.45);
        const hi=c.mode!=='shadows';
        for(let i=0;i<d.length;i+=4){
          const lum=(0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2])/255;
          let a=hi?(lum-(thr-fw))/(fw*2):((thr+fw)-lum)/(fw*2);
          a=Math.max(0,Math.min(1,a));
          d[i]=255;d[i+1]=255;d[i+2]=255;d[i+3]=Math.round(a*255);
        }
        tctx.putImageData(id,0,0);
      }
    }else if(c.type==='linear'){
      const x1=c.x1*w,y1=c.y1*h,x2=c.x2*w,y2=c.y2*h;
      const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
      if(len<1){
        tctx.fillStyle='#fff';tctx.fillRect(0,0,w,h);
      }else{
        const f=Math.max(0.01,(c.feather??50)/100);
        const mx=(x1+x2)*0.5,my=(y1+y2)*0.5;
        const ux=dx/len,uy=dy/len;
        const half=Math.max(1,len*0.5*f);
        const g=tctx.createLinearGradient(mx-ux*half,my-uy*half,mx+ux*half,my+uy*half);
        g.addColorStop(0,'rgba(255,255,255,1)');
        g.addColorStop(1,'rgba(255,255,255,0)');
        tctx.fillStyle=g;tctx.fillRect(0,0,w,h);
      }
    }else if(c.type==='radial'){
      const cx=c.cx*w,cy=c.cy*h;
      const baseR=Math.max(4,Math.min(w,h)*(c.size/100));
      const rx=baseR,ry=Math.max(2,baseR*(c.round/100));
      const f=Math.max(0.01,(c.feather??50)/100);
      const innerStop=Math.max(0,1-f);
      tctx.save();
      tctx.translate(cx,cy);tctx.rotate((c.angle||0)*Math.PI/180);tctx.scale(1,ry/rx);
      const g=tctx.createRadialGradient(0,0,0,0,0,rx);
      g.addColorStop(0,'rgba(255,255,255,1)');
      g.addColorStop(innerStop,'rgba(255,255,255,1)');
      g.addColorStop(1,'rgba(255,255,255,0)');
      tctx.fillStyle=g;tctx.beginPath();tctx.arc(0,0,rx,0,Math.PI*2);tctx.fill();
      tctx.restore();
    }
    ctx.globalCompositeOperation=c.op==='sub'?'destination-out':'source-over';
    ctx.drawImage(tmp,0,0);
  }
  ctx.globalCompositeOperation='source-over';
  if(m.invert){
    tctx.clearRect(0,0,w,h);
    tctx.fillStyle='#fff';tctx.fillRect(0,0,w,h);
    tctx.globalCompositeOperation='destination-out';
    tctx.drawImage(mc,0,0);
    tctx.globalCompositeOperation='source-over';
    ctx.clearRect(0,0,w,h);ctx.drawImage(tmp,0,0);
  }
  tmp.width=0;tmp.height=0;
  m._dirty=false;
  return mc;
}

export function renderMaskList(){
  const list=$('maskListContainer');if(!list)return;
  const it=state.queue[state.activeIdx];
  if(!it||!it.masks.length){
    list.innerHTML='<div class="hint" style="text-align:center;padding:6px 0">尚未建立遮色片，請點選下方工具新增</div>';
    return;
  }
  list.innerHTML=it.masks.map((m,i)=>`
    <div class="mask-item${i===state.activeMaskIdx?' active':''}" data-midx="${i}">
      <span>${m.protect?'🛡 ':''}${m.invert?'🔄 ':''}${m.name} (${m.comps.length})</span>
      <div class="m-actions">
        <span class="m-btn" data-mdup="${i}" title="複製">複製</span>
        <span class="m-del" data-mdel="${i}" title="刪除">✕</span>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.mask-item').forEach(el=>{
    el.onclick=e=>{
      if(e.target.dataset.mdel!==undefined||e.target.dataset.mdup!==undefined)return;
      state.activeMaskIdx=parseInt(el.dataset.midx);
      renderMaskList();syncMaskUI();loadUI();scheduleOverlay();requestRender();
    };
  });
  list.querySelectorAll('[data-mdup]').forEach(el=>{
    el.onclick=e=>{
      e.stopPropagation();
      const idx=parseInt(el.dataset.mdup),src=it.masks[idx];if(!src)return;
      const copy={
        id:'m_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
        name:src.name+' 副本',protect:src.protect,invert:!!src.invert,
        activeCompIdx:src.activeCompIdx,
        params:JSON.parse(JSON.stringify(src.params)),
        comps:src.comps.map(c=>{
          if(c.type==='brush'&&c.canvas){
            const nc=document.createElement('canvas');nc.width=c.canvas.width;nc.height=c.canvas.height;
            nc.getContext('2d').drawImage(c.canvas,0,0);
            return{id:'c_'+Math.random().toString(36).slice(2,7),type:'brush',op:c.op,canvas:nc,_dv:0};
          }
          return{...c,id:'c_'+Math.random().toString(36).slice(2,7)};
        }),
        _dirty:true
      };
      it.masks.splice(idx+1,0,copy);state.activeMaskIdx=idx+1;
      renderMaskList();syncMaskUI();loadUI();scheduleOverlay();requestRender();pushHist();
    };
  });
  list.querySelectorAll('[data-mdel]').forEach(el=>{
    el.onclick=e=>{
      e.stopPropagation();
      const idx=parseInt(el.dataset.mdel);
      freeMask(it.masks[idx]);it.masks.splice(idx,1);
      if(state.activeMaskIdx>=it.masks.length)state.activeMaskIdx=it.masks.length-1;
      renderMaskList();syncMaskUI();loadUI();scheduleOverlay();requestRender();pushHist();
    };
  });
}

export function renderCompList(){
  const cl=$('compList');if(!cl)return;
  const m=activeMask();
  if(!m||!m.comps.length){cl.innerHTML='';return;}
  const typeLabel={brush:'🖌 筆刷',linear:'📐 線性漸層',radial:'⭕ 放射漸層',luma:'☀️ 亮度範圍'};
  cl.innerHTML=m.comps.map((c,i)=>`
    <div class="mask-item${i===m.activeCompIdx?' active':''}${c.op==='sub'?' sub':''}" data-cidx="${i}">
      <span><span class="m-op">${c.op==='sub'?'➖ 減去':'✚ 加入'}</span> ${typeLabel[c.type]||c.type} #${i+1}</span>
      <div class="m-actions">
        <span class="m-btn" data-cinv="${i}" title="切換加減">反轉</span>
        ${m.comps.length>1?`<span class="m-del" data-cdel="${i}" title="刪除元件">✕</span>`:''}
      </div>
    </div>
  `).join('');

  cl.querySelectorAll('.mask-item').forEach(el=>{
    el.onclick=e=>{
      if(e.target.dataset.cdel!==undefined||e.target.dataset.cinv!==undefined)return;
      m.activeCompIdx=parseInt(el.dataset.cidx);syncMaskUI();scheduleOverlay();
    };
  });
  cl.querySelectorAll('[data-cinv]').forEach(el=>{
    el.onclick=e=>{
      e.stopPropagation();
      const idx=parseInt(el.dataset.cinv);
      m.comps[idx].op=m.comps[idx].op==='sub'?'add':'sub';
      m._dirty=true;syncMaskUI();scheduleOverlay();requestRender();pushHist();
    };
  });
  cl.querySelectorAll('[data-cdel]').forEach(el=>{
    el.onclick=e=>{
      e.stopPropagation();
      const idx=parseInt(el.dataset.cdel);
      const rem=m.comps.splice(idx,1)[0];
      if(rem&&rem.canvas){rem.canvas.width=0;rem.canvas.height=0;}
      if(m.activeCompIdx>=m.comps.length)m.activeCompIdx=m.comps.length-1;
      m._dirty=true;renderMaskList();syncMaskUI();scheduleOverlay();requestRender();pushHist();
    };
  });
}

export function syncMaskUI(){
  const panel=$('maskPanel'),btn=$('toggleMaskModeBtn'),mf=$('maskFloat'),canvas=$('stageCanvas');
  if(!panel||!btn)return;
  panel.style.display=state.maskEditMode?'flex':'none';
  btn.innerText=state.maskEditMode?'✅ 退出遮色片編輯模式':'🎭 進入遮色片編輯模式';
  btn.classList.toggle('on',state.maskEditMode);

  const m=activeMask(),c=activeComp();
  const editArea=$('maskEditArea');
  if(mf){
    mf.classList.toggle('show',state.maskEditMode&&!!m);
    const isB=!!(c&&c.type==='brush');
    $('mfBrush').style.display=isB?'inline-flex':'none';
    $('mfErase').style.display=isB?'inline-flex':'none';
    $('mfBrush').classList.toggle('on',state.brushToolMode==='add');
    $('mfErase').classList.toggle('on',state.brushToolMode==='sub');
    $('mfRed').classList.toggle('on',$('showRedOverlay').checked);
    syncBottomStrip();
  }
  if(!state.maskEditMode||!m){
    editArea.style.display='none';
    canvas.classList.remove('mask-brush','mask-grad','mask-grab');
    scheduleOverlay();return;
  }
  editArea.style.display='flex';
  $('maskProtect').checked=!!m.protect;
  $('invertWholeMaskBtn').classList.toggle('on',!!m.invert);
  renderCompList();

  const compEdit=$('compEdit');
  canvas.classList.remove('mask-brush','mask-grad','mask-grab');
  if(!c){compEdit.style.display='none';return;}
  compEdit.style.display='flex';

  $('lumaOptions').style.display=c.type==='luma'?'flex':'none';
  $('gradOptions').style.display=(c.type==='linear'||c.type==='radial'||c.type==='luma')?'flex':'none';
  $('radialOptions').style.display=c.type==='radial'?'flex':'none';
  $('brushOptions').style.display=c.type==='brush'?'flex':'none';

  if(c.type==='luma'){
    $('lumaHiBtn').classList.toggle('on',c.mode!=='shadows');
    $('lumaShBtn').classList.toggle('on',c.mode==='shadows');
    const tv=c.thresh??55,fv=c.feather??40;
    $('lumaThresh').value=tv;$('lumaThreshVal').innerText=tv+'%';paintSliderTrack($('lumaThresh'));
    $('gradFeather').value=fv;$('gradFeatherVal').innerText=fv+'%';paintSliderTrack($('gradFeather'));
    $('compHint').innerText='自動依照圖片明暗亮度產生選取區，非常適合局部套用光暈、霓虹或暗部調色！';
  }
  if(c.type==='linear'||c.type==='radial'){
    const fv=c.feather??50;
    $('gradFeather').value=fv;$('gradFeatherVal').innerText=fv+'%';paintSliderTrack($('gradFeather'));
    canvas.classList.add('mask-grad');
    $('compHint').innerText=c.type==='linear'
      ?'在畫面上拖曳設定線性漸層方向，或直接拖曳控制點微調範圍。'
      :'拖曳中心點移動位置，拖曳外圈手把調整大小與角度。';
  }
  if(c.type==='radial'){
    $('radSize').value=c.size;$('radSizeVal').innerText=c.size+'%';paintSliderTrack($('radSize'));
    $('radRound').value=c.round;$('radRoundVal').innerText=c.round+'%';paintSliderTrack($('radRound'));
    $('radAngle').value=c.angle;$('radAngleVal').innerText=c.angle+'°';paintSliderTrack($('radAngle'));
  }
  if(c.type==='brush'){
    canvas.classList.add('mask-brush');
    $('toolAddBtn').classList.toggle('on',state.brushToolMode==='add');
    $('toolSubBtn').classList.toggle('on',state.brushToolMode==='sub');
    $('compHint').innerText='單指塗抹選取區，雙指縮放平移不誤觸筆刷！下方所有特效滑桿皆即時套用於此區。';
  }
}

export function scheduleOverlay(){
  if(state.ovPending)return;
  state.ovPending=true;
  requestAnimationFrame(()=>{state.ovPending=false;drawOverlay();});
}

export function drawOverlay(){
  const canvas=$('stageCanvas'),overlay=$('overlayCanvas'),octx=overlay.getContext('2d');
  const cw=Math.round(canvas.clientWidth),ch=Math.round(canvas.clientHeight);
  if(cw<=0||ch<=0||!state.queue.length){overlay.style.display='none';return;}
  overlay.style.display='block';
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const bw=Math.round(cw*dpr),bh=Math.round(ch*dpr);
  if(overlay.width!==bw||overlay.height!==bh){overlay.width=bw;overlay.height=bh;}
  octx.setTransform(dpr,0,0,dpr,0,0);
  octx.clearRect(0,0,cw,ch);

  const m=state.maskEditMode?activeMask():null;
  if(!m){
    drawFrameGuides(octx,cw,ch);
    return;
  }

  if($('showRedOverlay').checked){
    const alphaMc=evaluateMaskAlpha(m,cw,ch,state.lastPreviewBase,'ov');
    if(alphaMc){
      octx.save();
      octx.drawImage(alphaMc,0,0,cw,ch);
      octx.globalCompositeOperation='source-in';
      octx.fillStyle='rgba(255, 45, 55, 0.44)';
      octx.fillRect(0,0,cw,ch);
      octx.restore();
    }
  }

  const c=activeComp();if(!c)return;
  const invZ=1/Math.max(0.2,state.zoomScale);
  octx.save();
  octx.lineWidth=1.6*invZ;

  if(c.type==='linear'){
    const x1=c.x1*cw,y1=c.y1*ch,x2=c.x2*cw,y2=c.y2*ch;
    const mx=(x1+x2)*0.5,my=(y1+y2)*0.5;
    octx.strokeStyle='rgba(255,255,255,0.92)';
    octx.setLineDash([4*invZ,4*invZ]);
    octx.beginPath();octx.moveTo(x1,y1);octx.lineTo(x2,y2);octx.stroke();
    octx.setLineDash([]);
    [[x1,y1,'#fff'],[mx,my,'#111'],[x2,y2,'#fff']].forEach(([px,py,fill],idx)=>{
      octx.beginPath();octx.arc(px,py,(idx===1?6.5:5.5)*invZ,0,Math.PI*2);
      octx.fillStyle=fill;octx.fill();
      octx.strokeStyle=idx===1?'#fff':'#111';octx.stroke();
    });
  }else if(c.type==='radial'){
    const cx=c.cx*cw,cy=c.cy*ch;
    const rx=Math.max(4,Math.min(cw,ch)*(c.size/100));
    const ry=Math.max(2,rx*(c.round/100));
    const ang=(c.angle||0)*Math.PI/180;
    octx.save();octx.translate(cx,cy);octx.rotate(ang);
    octx.strokeStyle='rgba(255,255,255,0.92)';
    octx.beginPath();octx.ellipse(0,0,rx,ry,0,0,Math.PI*2);octx.stroke();
    const inner=Math.max(0,1-(c.feather??50)/100);
    if(inner>0.02){
      octx.setLineDash([3*invZ,3*invZ]);
      octx.strokeStyle='rgba(255,255,255,0.55)';
      octx.beginPath();octx.ellipse(0,0,rx*inner,ry*inner,0,0,Math.PI*2);octx.stroke();
      octx.setLineDash([]);
    }
    octx.restore();
    const hx=cx+Math.cos(ang)*rx,hy=cy+Math.sin(ang)*rx;
    [[cx,cy,'#111'],[hx,hy,'#fff']].forEach(([px,py,fill],idx)=>{
      octx.beginPath();octx.arc(px,py,(idx===0?6.5:5.5)*invZ,0,Math.PI*2);
      octx.fillStyle=fill;octx.fill();
      octx.strokeStyle=idx===0?'#fff':'#111';octx.stroke();
    });
  }else if(c.type==='brush'&&state.brushCursor){
    const rawSz=parseInt($('brushSize').value,10);
    const rawF=parseInt($('brushFeather').value,10);
    const r=(Number.isFinite(rawSz)?rawSz:44)*0.5;
    const f=(Number.isFinite(rawF)?rawF:35)/100;
    const bx=state.brushCursor.x*cw,by=state.brushCursor.y*ch;
    octx.beginPath();octx.arc(bx,by,r,0,Math.PI*2);
    octx.strokeStyle='rgba(255,255,255,0.95)';octx.stroke();
    octx.beginPath();octx.arc(bx,by,Math.max(1,r-1.5*invZ),0,Math.PI*2);
    octx.strokeStyle='rgba(0,0,0,0.75)';octx.stroke();
    if(f>0.05){
      const innerR=Math.max(1,r*Math.max(0.03,(1-f)*0.92));
      octx.save();
      octx.setLineDash([3*invZ,3*invZ]);
      octx.strokeStyle='rgba(255,255,255,0.62)';
      octx.beginPath();octx.arc(bx,by,innerR,0,Math.PI*2);octx.stroke();
      octx.restore();
    }
  }
  octx.restore();
}

export function cancelTentativeMaskStroke(){
  if(dragMode==='paint'&&brushBackup&&brushCompRef&&brushCompRef.canvas){
    const bctx=brushCompRef.canvas.getContext('2d');
    bctx.clearRect(0,0,brushCompRef.canvas.width,brushCompRef.canvas.height);
    bctx.drawImage(brushBackup,0,0);
    brushBackup.width=brushBackup.height=0;brushBackup=null;
    const m=activeMask();if(m){m._dirty=true;scheduleOverlay();requestRender(true);}
  }
  dragMode=null;lastPt=startPt=origComp=brushCompRef=null;
}

export function initMasking(){
  const canvas=$('stageCanvas');

  $('toggleMaskModeBtn').onclick=()=>{
    if(!state.queue[state.activeIdx])return;
    cancelCrop(true);
    if(state.splitMode)toggleSplitMode();
    if(state.pickTarget)togglePickMode(state.pickTarget,document.querySelector('.picking-btn.on'));
    if(state.frameFreeView)state.frameFreeView=false;
    state.maskEditMode=!state.maskEditMode;
    if(state.maskEditMode&&state.queue[state.activeIdx].masks.length>0&&state.activeMaskIdx<0)state.activeMaskIdx=0;
    syncFrameUI();syncFrameDragState();
    renderMaskList();syncMaskUI();loadUI();scheduleOverlay();requestRender();haptic();
  };
  $('mfBrush').onclick=()=>{state.brushToolMode='add';syncMaskUI();haptic();};
  $('mfErase').onclick=()=>{state.brushToolMode='sub';syncMaskUI();haptic();};
  $('mfRed').onclick=()=>{$('showRedOverlay').checked=!$('showRedOverlay').checked;syncMaskUI();scheduleOverlay();haptic();};
  $('mfExit').onclick=()=>$('toggleMaskModeBtn').click();

  $('showRedOverlay').onchange=()=>{syncMaskUI();scheduleOverlay();};
  $('maskProtect').onchange=e=>{const m=activeMask();if(!m)return;m.protect=e.target.checked;renderMaskList();requestRender();pushHist();};
  $('invertWholeMaskBtn').onclick=()=>{const m=activeMask();if(!m)return;m.invert=!m.invert;m._dirty=true;renderMaskList();syncMaskUI();scheduleOverlay();requestRender();pushHist();haptic();};
  $('lumaHiBtn').onclick=()=>{const m=activeMask(),c=activeComp();if(!m||!c||c.type!=='luma')return;c.mode='highlights';m._dirty=true;syncMaskUI();scheduleOverlay();requestRender();pushHist();};
  $('lumaShBtn').onclick=()=>{const m=activeMask(),c=activeComp();if(!m||!c||c.type!=='luma')return;c.mode='shadows';m._dirty=true;syncMaskUI();scheduleOverlay();requestRender();pushHist();};

  $('addBrushMaskBtn').onclick=()=>createMaskLayer('brush');
  $('addLinearMaskBtn').onclick=()=>createMaskLayer('linear');
  $('addRadialMaskBtn').onclick=()=>createMaskLayer('radial');
  $('addLumaMaskBtn').onclick=()=>createMaskLayer('luma');
  $('cAddBrush').onclick=()=>addCompToActiveMask('brush','add');
  $('cAddLinear').onclick=()=>addCompToActiveMask('linear','add');
  $('cAddRadial').onclick=()=>addCompToActiveMask('radial','add');
  $('cAddLuma').onclick=()=>addCompToActiveMask('luma','add');
  $('cSubBrush').onclick=()=>addCompToActiveMask('brush','sub');
  $('cSubLinear').onclick=()=>addCompToActiveMask('linear','sub');
  $('cSubRadial').onclick=()=>addCompToActiveMask('radial','sub');
  $('cSubLuma').onclick=()=>addCompToActiveMask('luma','sub');

  $('toolAddBtn').onclick=()=>{state.brushToolMode='add';syncMaskUI();};
  $('toolSubBtn').onclick=()=>{state.brushToolMode='sub';syncMaskUI();};
  $('clearPaintBtn').onclick=()=>{
    const m=activeMask(),c=activeComp();
    if(!m||!c||c.type!=='brush'||!c.canvas)return;c._dv=(c._dv||0)+1;
    c.canvas.getContext('2d').clearRect(0,0,c.canvas.width,c.canvas.height);
    m._dirty=true;scheduleOverlay();requestRender();pushHist();haptic();
  };

  [['gradFeather','feather','%'],['lumaThresh','thresh','%'],['radSize','size','%'],['radRound','round','%'],['radAngle','angle','°']].forEach(([id,prop,unit])=>{
    const el=$(id);if(!el)return;
    el.addEventListener('input',()=>{
      const v=parseInt(el.value);
      $(id+'Val').innerText=v+unit;paintSliderTrack(el);
      const m=activeMask(),c=activeComp();
      if(m&&c){c[prop]=v;m._dirty=true;scheduleOverlay();requestRender(true);}
    });
    el.addEventListener('change',()=>{state.sliderDragging=false;requestRender(false);pushHist();});
  });
  [['brushSize','px'],['brushFlow','%'],['brushFeather','%']].forEach(([id,unit])=>{
    const el=$(id);if(!el)return;
    el.addEventListener('input',()=>{
      $(id+'Val').innerText=el.value+unit;paintSliderTrack(el);scheduleOverlay();
    });
  });

  const normPos=e=>{
    const r=canvas.getBoundingClientRect();
    return{
      x:Math.max(0,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width))),
      y:Math.max(0,Math.min(1,(e.clientY-r.top)/Math.max(1,r.height))),
      px:e.clientX-r.left,py:e.clientY-r.top,
      w:Math.max(1,r.width),h:Math.max(1,r.height)
    };
  };

  function stampBrush(c,nx,ny){
    if(!c||!c.canvas)return;
    c._dv=(c._dv||0)+1;
    const bw=c.canvas.width,bh=c.canvas.height;
    const bctx=c.canvas.getContext('2d');
    const dispW=Math.max(1,canvas.clientWidth);
    const rawSize=parseInt($('brushSize').value,10);
    const rawFlow=parseInt($('brushFlow').value,10);
    const rawFeather=parseInt($('brushFeather').value,10);
    const brushSize=Number.isFinite(rawSize)?rawSize:44;
    const flow=(Number.isFinite(rawFlow)?rawFlow:65)/100;
    const feather=(Number.isFinite(rawFeather)?rawFeather:35)/100;
    const r=Math.max(1,brushSize*0.5*(bw/dispW));
    const cx=nx*bw,cy=ny*bh;

    bctx.save();
    bctx.globalCompositeOperation=state.brushToolMode==='sub'?'destination-out':'source-over';
    const g=bctx.createRadialGradient(cx,cy,0,cx,cy,r);
    if(feather<=0.01){
      g.addColorStop(0,`rgba(255,255,255,${flow})`);
      g.addColorStop(0.96,`rgba(255,255,255,${flow})`);
      g.addColorStop(1,'rgba(255,255,255,0)');
    }else{
      // 多段平滑冪次曲線衰減，避免拖曳筆畫時外圈羽化區被重複疊加壓硬
      const inner=Math.max(0,(1-feather)*0.92);
      const exp=1+feather*1.25;
      g.addColorStop(0,`rgba(255,255,255,${flow})`);
      if(inner>0.01)g.addColorStop(inner,`rgba(255,255,255,${flow})`);
      const steps=5;
      for(let i=1;i<steps;i++){
        const t=i/steps;
        const stop=inner+(1-inner)*t;
        const a=flow*Math.pow(1-t,exp);
        g.addColorStop(stop,`rgba(255,255,255,${a.toFixed(4)})`);
      }
      g.addColorStop(1,'rgba(255,255,255,0)');
    }
    bctx.fillStyle=g;
    bctx.beginPath();bctx.arc(cx,cy,r,0,Math.PI*2);bctx.fill();
    bctx.restore();
  }

  function strokeLine(c,p0,p1){
    const rawSize=parseInt($('brushSize').value,10);
    const brushSize=Number.isFinite(rawSize)?rawSize:44;
    const dist=Math.hypot((p1.x-p0.x)*canvas.clientWidth,(p1.y-p0.y)*canvas.clientHeight);
    const step=Math.max(2,brushSize*0.18);
    const n=Math.max(1,Math.ceil(dist/step));
    for(let i=1;i<=n;i++){
      const t=i/n;
      stampBrush(c,p0.x+(p1.x-p0.x)*t,p0.y+(p1.y-p0.y)*t);
    }
  }

  canvas.addEventListener('pointermove',e=>{
    if(state.maskEditMode&&activeComp()&&activeComp().type==='brush'&&e.pointerType==='mouse'){
      const p=normPos(e);state.brushCursor={x:p.x,y:p.y};scheduleOverlay();
    }
    if(!dragMode)return;
    if(state.multiTouch){cancelTentativeMaskStroke();return;}
    const p=normPos(e),m=activeMask(),c=activeComp();
    if(!m||!c)return;

    if(dragMode==='paint'){
      strokeLine(c,lastPt,p);lastPt=p;m._dirty=true;scheduleOverlay();requestRender(true);
    }else if(dragMode==='lin1'){
      c.x1=p.x;c.y1=p.y;m._dirty=true;scheduleOverlay();requestRender(true);
    }else if(dragMode==='lin2'||dragMode==='linNew'){
      c.x2=p.x;c.y2=p.y;m._dirty=true;scheduleOverlay();requestRender(true);
    }else if(dragMode==='linMid'){
      const dx=p.x-startPt.x,dy=p.y-startPt.y;
      c.x1=Math.max(0,Math.min(1,origComp.x1+dx));c.y1=Math.max(0,Math.min(1,origComp.y1+dy));
      c.x2=Math.max(0,Math.min(1,origComp.x2+dx));c.y2=Math.max(0,Math.min(1,origComp.y2+dy));
      m._dirty=true;scheduleOverlay();requestRender(true);
    }else if(dragMode==='radMove'){
      c.cx=p.x;c.cy=p.y;m._dirty=true;scheduleOverlay();requestRender(true);
    }else if(dragMode==='radEdge'){
      const dx=(p.x-c.cx)*p.w,dy=(p.y-c.cy)*p.h;
      const sz=Math.max(1,Math.min(100,Math.round(Math.hypot(dx,dy)/Math.min(p.w,p.h)*100)));
      const ang=(Math.round(Math.atan2(dy,dx)*180/Math.PI)+360)%360;
      c.size=sz;c.angle=ang;
      $('radSize').value=sz;$('radSizeVal').innerText=sz+'%';paintSliderTrack($('radSize'));
      $('radAngle').value=ang;$('radAngleVal').innerText=ang+'°';paintSliderTrack($('radAngle'));
      m._dirty=true;scheduleOverlay();requestRender(true);
    }
  });

  canvas.addEventListener('pointerdown',e=>{
    if(state.multiTouch||state.spaceDown||e.button===1||state.cropping)return;
    const it=state.queue[state.activeIdx];if(!it)return;
    const p=normPos(e);

    if(state.pickTarget){
      e.preventDefault();e.stopPropagation();
      if(state.pickTarget==='color'){
        const sx=Math.min(canvas.width-1,Math.max(0,Math.floor(p.x*canvas.width)));
        const sy=Math.min(canvas.height-1,Math.max(0,Math.floor(p.y*canvas.height)));
        const d=canvas.getContext('2d').getImageData(sx,sy,1,1).data;
        const[H]=rgbToHsl(d[0],d[1],d[2]);
        const hv=Math.round(H)%360;
        $('colorIsoHueSlider').value=hv;updateBadge('colorIsoHue',hv);
        if(parseInt($('colorIsoSlider').value)===0){$('colorIsoSlider').value=85;updateBadge('colorIso',85);}
        saveUI();togglePickMode('color',$('colorPickBtn'));requestRender();pushHist();haptic();
      }else if(state.pickTarget==='bgColor'){
        const sx=Math.min(canvas.width-1,Math.max(0,Math.floor(p.x*canvas.width)));
        const sy=Math.min(canvas.height-1,Math.max(0,Math.floor(p.y*canvas.height)));
        const d=canvas.getContext('2d').getImageData(sx,sy,1,1).data;
        const hex='#'+[d[0],d[1],d[2]].map(v=>v.toString(16).padStart(2,'0')).join('');
        it.params.frameColorSelect='custom';
        it.params.bgCustomColor=hex;
        togglePickMode('bgColor',$('bgPickCanvasBtn'));
        loadUI();requestRender();pushHist();haptic();
      }else{
        const cx=Math.round(p.x*100),cy=Math.round(p.y*100);
        $(state.pickTarget+'CxSlider').value=cx;updateBadge(state.pickTarget+'Cx',cx);
        $(state.pickTarget+'CySlider').value=cy;updateBadge(state.pickTarget+'Cy',cy);
        saveUI();updatePin();requestRender();pushHist();haptic();
      }
      return;
    }

    const m=state.maskEditMode?activeMask():null,c=activeComp();
    if(!m||!c||c.type==='luma')return;
    e.preventDefault();canvas.setPointerCapture(e.pointerId);

    if(c.type==='brush'){
      if(brushBackup){brushBackup.width=brushBackup.height=0;}
      brushBackup=cloneCanvas(c.canvas);brushCompRef=c;
      dragMode='paint';lastPt=p;
      stampBrush(c,p.x,p.y);
      m._dirty=true;scheduleOverlay();requestRender(true);
    }else if(c.type==='linear'){
      const hitR=IS_MOBILE?30:24;
      const d1=Math.hypot(p.px-c.x1*p.w,p.py-c.y1*p.h);
      const d2=Math.hypot(p.px-c.x2*p.w,p.py-c.y2*p.h);
      const dm=Math.hypot(p.px-((c.x1+c.x2)*0.5)*p.w,p.py-((c.y1+c.y2)*0.5)*p.h);
      if(d1<hitR)dragMode='lin1';
      else if(d2<hitR)dragMode='lin2';
      else if(dm<hitR){dragMode='linMid';startPt=p;origComp={...c};}
      else{c.x1=p.x;c.y1=p.y;c.x2=p.x;c.y2=p.y;dragMode='linNew';m._dirty=true;scheduleOverlay();}
    }else if(c.type==='radial'){
      const hitR=IS_MOBILE?32:26;
      const cx=c.cx*p.w,cy=c.cy*p.h;
      const rx=Math.max(4,Math.min(p.w,p.h)*(c.size/100));
      const ang=(c.angle||0)*Math.PI/180;
      const hx=cx+Math.cos(ang)*rx,hy=cy+Math.sin(ang)*rx;
      if(Math.hypot(p.px-hx,p.py-hy)<hitR)dragMode='radEdge';
      else if(Math.hypot(p.px-cx,p.py-cy)<hitR*1.35)dragMode='radMove';
      else{c.cx=p.x;c.cy=p.y;dragMode='radMove';m._dirty=true;scheduleOverlay();requestRender(true);}
    }
  });

  const endDrag=()=>{
    if(dragMode){
      if(brushBackup){brushBackup.width=brushBackup.height=0;brushBackup=null;}
      dragMode=null;lastPt=startPt=origComp=brushCompRef=null;
      requestRender(false);pushHist();
    }
  };
  canvas.addEventListener('pointerup',endDrag);
  canvas.addEventListener('pointercancel',endDrag);
  canvas.addEventListener('pointerleave',()=>{state.brushCursor=null;scheduleOverlay();});
}
