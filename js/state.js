import {
  SLIDERS,
  SELECTS,
  SLIDER_DEF,
  EXPORT_ONLY_SLIDERS
} from './config.js?v=13.0.0';

/* ========== 共享可變狀態（單一 state 物件避免 ES Modules export let 不可重賦值） ========== */
export const state={
  queue:[],
  activeIdx:0,
  activeMaskIdx:-1,
  maskEditMode:false,
  cropping:false,
  pickTarget:null,
  splitMode:false,
  splitPos:0.5,
  showHist:false,
  zoomScale:1,
  panX:0,
  panY:0,
  comparing:false,
  multiTouch:false,
  spaceDown:false,
  sliderDragging:false,
  queueVer:0,
  dataVer:0,
  RK:1,
  lastPreviewBase:null,
  seedLocked:false,
  renderPending:false,
  wantFast:false,
  fastTimer:0,
  activeCurveChan:'rgb',
  brushToolMode:'add',
  brushCursor:null,
  ovPending:false,
  maskVer:0,
  cropBox:{x:0.1,y:0.1,w:0.8,h:0.8},
  savedCropBackup:null,
  paramClip:null,
  lastOvZoom:1,
  currentPanelIdx:-1,
  frameFreeView:false,
  showFrameGuides:false,
  frameGuides:null
};

export function getNewCurvesObj(){
  return {
    rgb:[{x:0,y:0},{x:1,y:1}],
    r:[{x:0,y:0},{x:1,y:1}],
    g:[{x:0,y:0},{x:1,y:1}],
    b:[{x:0,y:0},{x:1,y:1}]
  };
}

export function defaults(){
  const p={
    flipH:false,
    flipV:false,
    cropRect:null,
    shatterSeed:Math.random(),
    asciiText:'a',
    frameOffX:0,
    frameOffY:0,
    frameSnap:true,
    bgCustomColor:'#2a2a35',
    shadowColor:'#000000',
    posterTitle:'',
    posterSub:'',
    curves:getNewCurvesObj()
  };
  SLIDERS.forEach(id=>{if(!EXPORT_ONLY_SLIDERS.has(id))p[id+'Slider']=SLIDER_DEF[id];});
  SELECTS.forEach(s=>p[s.id]=s.def);
  return p;
}

export function getCurrentParams(){
  const it=state.queue[state.activeIdx];
  if(!it)return defaults();
  if(state.maskEditMode&&state.activeMaskIdx>=0&&it.masks[state.activeMaskIdx]){
    return it.masks[state.activeMaskIdx].params;
  }
  return it.params;
}
