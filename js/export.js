import { IS_MOBILE, EXPORT_CAP_PX } from './config.js?v=13.0.0';
import { state } from './state.js?v=13.0.0';
import { $, haptic, showTip, makeWorkCanvas } from './utils.js?v=12.0.0';
import { rawDims } from './storage.js?v=13.0.0';
import { scClear, renderArtworkOnly } from './pipeline.js?v=13.0.0';
import {
  getCanvasAspect,
  computeFrameLayout,
  applyFrameStage
} from './stages/texture_frame.js?v=13.0.0';

/* ========== 整合畫框排版之 IG 高解析匯出管線 ========== */
export function computeExportDims(rw,rh,p=null){
  const P=p||(state.queue[state.activeIdx]?.params)||{};
  const mode=$('exportSizeSelect').value;
  const ratioStr=P.canvasRatioSelect||'original';
  const aspect=getCanvasAspect(rw,rh,P);
  let finalW,finalH;

  if(mode==='ig_post_opt'){
    finalW=1440;
    finalH=Math.max(1,Math.round(1440/aspect));
  }else if(mode==='ig_1080'){
    finalW=1080;
    finalH=Math.max(1,Math.round(1080/aspect));
  }else if(mode==='original'){
    if(ratioStr==='original'){
      finalW=rw;finalH=rh;
    }else{
      const longSide=Math.max(rw,rh);
      if(aspect>=1){finalW=longSide;finalH=Math.max(1,Math.round(longSide/aspect));}
      else{finalH=longSide;finalW=Math.max(1,Math.round(longSide*aspect));}
    }
  }else{
    const mp={'5mp':5,'10mp':10,'15mp':15}[mode]||5;
    const targetPx=mp*1024*1024;
    finalW=Math.max(1,Math.round(Math.sqrt(targetPx*aspect)));
    finalH=Math.max(1,Math.round(Math.sqrt(targetPx/aspect)));
  }

  if(finalW*finalH>EXPORT_CAP_PX){
    const k=Math.sqrt(EXPORT_CAP_PX/(finalW*finalH));
    finalW=Math.max(1,Math.round(finalW*k));
    finalH=Math.max(1,Math.round(finalH*k));
  }
  return{mode,ratioStr,aspect,finalW,finalH};
}

export function syncExportUI(){
  const fmt=$('exportFormatSelect').value;
  $('exportQualityRow').style.display=fmt==='jpg_hq'?'grid':'none';
  updateExportInfo();
}

export function updateExportInfo(){
  const badge=$('exportInfoBadge');if(!badge)return;
  const it=state.queue[state.activeIdx];
  const mode=$('exportSizeSelect').value,fmt=$('exportFormatSelect').value,ab=$('antiBandingSelect').value;
  const isIG=mode==='ig_post_opt'||mode==='ig_1080';
  const ditherOn=ab==='on'||(ab==='auto'&&isIG);
  const fmtTxt=fmt==='png'?'無損 PNG':`JPG ${$('exportQualitySlider').value}%`;
  const abTxt=ditherOn?'抗斷層開啟':'抗斷層關閉';
  if(!it){badge.innerText=`輸出規格：等待載入圖片 · sRGB · ${fmtTxt} · ${abTxt}`;return;}
  const[rw,rh]=rawDims(it);
  const d=computeExportDims(rw,rh,it.params);
  const ratioTxt=d.ratioStr==='original'?'原圖比例':d.ratioStr;
  badge.innerText=`輸出規格：${d.finalW} × ${d.finalH} px (${ratioTxt}) · sRGB · ${fmtTxt} · ${abTxt}`;
}

export function supersampleDownscale(srcCanvas,targetW,targetH){
  let cur=srcCanvas;
  while(cur.width*0.5>targetW&&cur.height*0.5>targetH){
    const nw=Math.max(targetW,Math.round(cur.width*0.5)),nh=Math.max(targetH,Math.round(cur.height*0.5));
    const step=makeWorkCanvas(nw,nh),sctx=step.getContext('2d');
    sctx.imageSmoothingEnabled=true;sctx.imageSmoothingQuality='high';
    sctx.drawImage(cur,0,0,nw,nh);
    if(cur!==srcCanvas){cur.width=0;cur.height=0;}
    cur=step;
  }
  if(cur.width===targetW&&cur.height===targetH)return cur;
  const finalC=makeWorkCanvas(targetW,targetH),fctx=finalC.getContext('2d');
  fctx.imageSmoothingEnabled=true;fctx.imageSmoothingQuality='high';
  fctx.drawImage(cur,0,0,targetW,targetH);
  if(cur!==srcCanvas){cur.width=0;cur.height=0;}
  return finalC;
}

export function applyAntiBandingDither(targetCanvas){
  const w=targetCanvas.width,h=targetCanvas.height,ctx=targetCanvas.getContext('2d');
  const img=ctx.getImageData(0,0,w,h),d=img.data;
  let seed=0x9E3779B9;
  const nextRnd=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return((seed>>>0)/4294967296);};
  for(let i=0;i<d.length;i+=4){
    const n=(nextRnd()+nextRnd()-1)*1.2;
    d[i]=Math.max(0,Math.min(255,Math.round(d[i]+n)));
    d[i+1]=Math.max(0,Math.min(255,Math.round(d[i+1]+n)));
    d[i+2]=Math.max(0,Math.min(255,Math.round(d[i+2]+n)));
  }
  ctx.putImageData(img,0,0);
}

export function initExport(){
  ['exportSizeSelect','exportFormatSelect','antiBandingSelect'].forEach(id=>{
    $(id).addEventListener('change',syncExportUI);
  });
  syncExportUI();

  $('downloadBtn').onclick=async()=>{
    const it=state.queue[state.activeIdx];
    if(!it){showTip('請先上傳圖片');return;}
    if(state.cropping)$('applyCropBtn').click();

    showTip('正在進行高解析渲染與 IG 最佳化處理...',0);
    await new Promise(r=>setTimeout(r,30));scClear();

    try{
      const P=it.params;
      const[rw,rh]=rawDims(it);
      const dims=computeExportDims(rw,rh,P);
      const lay=computeFrameLayout(dims.finalW,dims.finalH,rw,rh,P);

      // 計算主圖實際顯示大小，針對 IG 模式自動啟用最高 2x 超採樣縮圖以保留銳利細節
      const needBgSharp=(P.frameColorSelect==='blur'&&!it.bgImg&&(P.bgBlurSlider??40)<15);
      const artScale=Math.max(
        lay.dw/Math.max(1,rw),
        lay.dh/Math.max(1,rh),
        needBgSharp?Math.max(dims.finalW/Math.max(1,rw),dims.finalH/Math.max(1,rh)):0
      );
      const baseArtW=Math.max(1,Math.round(rw*artScale));
      const baseArtH=Math.max(1,Math.round(rh*artScale));

      const isIG=dims.mode==='ig_post_opt'||dims.mode==='ig_1080';
      let ssFactor=isIG&&rw>baseArtW?Math.min(2,rw/Math.max(1,baseArtW)):1;
      if(baseArtW*baseArtH*ssFactor*ssFactor>EXPORT_CAP_PX){
        ssFactor=Math.max(1,Math.sqrt(EXPORT_CAP_PX/(baseArtW*baseArtH)));
      }
      const renderW=Math.max(1,Math.round(baseArtW*ssFactor));
      const renderH=Math.max(1,Math.round(baseArtH*ssFactor));

      const{art:rendered}=renderArtworkOnly(it,renderW,renderH,false);
      const scaledArt=supersampleDownscale(rendered,baseArtW,baseArtH);
      if(rendered!==scaledArt){rendered.width=0;rendered.height=0;}

      const frameRk=Math.max(dims.finalW,dims.finalH)/1440;
      const exportCanvas=applyFrameStage(scaledArt,P,{
        cw:dims.finalW,
        ch:dims.finalH,
        rk:frameRk,
        bgImg:it.bgImg||null,
        cache:false
      });
      if(exportCanvas!==scaledArt){scaledArt.width=0;scaledArt.height=0;}

      const ab=$('antiBandingSelect').value;
      if(ab==='on'||(ab==='auto'&&isIG))applyAntiBandingDither(exportCanvas);

      const fmt=$('exportFormatSelect').value,isPng=fmt==='png',mime=isPng?'image/png':'image/jpeg';
      const q=Math.max(0.8,Math.min(1,(parseInt($('exportQualitySlider').value)||94)/100));
      const blob=await new Promise(res=>exportCanvas.toBlob(res,mime,isPng?undefined:q));
      exportCanvas.width=0;exportCanvas.height=0;

      if(!blob){showTip('匯出失敗，請重試');return;}
      const baseName=(it.name||'artwork').replace(/\.[^.]+$/,'');
      const rTag=dims.ratioStr==='original'?'orig':dims.ratioStr.replace(':','x');
      const sTag=dims.mode==='ig_post_opt'?'IG1440w':dims.mode==='ig_1080'?'IG1080w':dims.mode;
      const ext=isPng?'png':'jpg';
      const fileName=`${baseName}_Art-editor_v13_${sTag}_${rTag}.${ext}`;
      if(IS_MOBILE&&navigator.canShare){
        try{
          const f=new File([blob],fileName,{type:mime});
          if(navigator.canShare({files:[f]})){await navigator.share({files:[f]});showTip('✅ 已開啟分享／儲存',2400);return;}
        }catch(er){if(er&&er.name==='AbortError'){showTip('已取消',1200);return;}}
      }
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
      showTip(`✅ 已匯出 ${dims.finalW}×${dims.finalH} (${Math.round(blob.size/1024)} KB)`,2600);
      haptic(12);
    }catch(err){
      console.error(err);
      showTip('匯出發生錯誤：'+err.message,3000);
    }
  };
}
