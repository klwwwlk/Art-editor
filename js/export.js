import { IS_MOBILE, EXPORT_CAP_PX } from './config.js?v=12.0.0';
import { state } from './state.js?v=12.0.0';
import { $, haptic, showTip, makeWorkCanvas, blurDraw } from './utils.js?v=12.0.0';
import { rawDims } from './storage.js?v=12.0.0';
import { scClear, renderFullComposition } from './pipeline.js?v=12.0.0';

/* ========== IG 最佳化匯出管線 ========== */
export function computeExportDims(rw,rh){
  const mode=$('exportSizeSelect').value,bg=$('igBgSelect').value;
  const isStory=mode==='ig_story_opt'||mode==='ig_story_1080';
  const storyW=mode==='ig_story_opt'?1440:1080;
  const storyH=mode==='ig_story_opt'?2560:1920;
  let W=rw,H=rh;
  if(mode==='ig_post_opt'){
    W=1440;H=Math.max(1,Math.round(rh*(1440/rw)));
  }else if(isStory){
    const padPct=(bg!=='crop')?(parseInt($('igPaddingSlider').value)||0)/100:0;
    const availW=Math.max(1,Math.round(storyW*(1-padPct*2)));
    const availH=Math.max(1,Math.round(storyH*(1-padPct*2)));
    const s=bg==='crop'?Math.max(storyW/rw,storyH/rh):Math.min(availW/rw,availH/rh);
    W=Math.max(1,Math.round(rw*s));H=Math.max(1,Math.round(rh*s));
  }else{
    const mp={'5mp':5,'10mp':10,'15mp':15}[mode];
    if(mp){const s=Math.sqrt(mp*1024*1024/(rw*rh));W=Math.max(1,Math.round(rw*s));H=Math.max(1,Math.round(rh*s));}
  }
  if(!isStory&&mode!=='ig_post_opt'&&W*H>EXPORT_CAP_PX){
    const k=Math.sqrt(EXPORT_CAP_PX/(W*H));W=Math.round(W*k);H=Math.round(H*k);
  }
  return{mode,bg,isStory,storyW,storyH,W,H,finalW:isStory?storyW:W,finalH:isStory?storyH:H};
}

export function syncExportUI(){
  const mode=$('exportSizeSelect').value,bg=$('igBgSelect').value,fmt=$('exportFormatSelect').value;
  const isStory=mode==='ig_story_opt'||mode==='ig_story_1080';
  $('igBgSelectRow').style.display=isStory?'grid':'none';
  $('igPaddingRow').style.display=(isStory&&bg!=='crop')?'grid':'none';
  $('exportQualityRow').style.display=fmt==='jpg_hq'?'grid':'none';
  updateExportInfo();
}

export function updateExportInfo(){
  const badge=$('exportInfoBadge');if(!badge)return;
  const it=state.queue[state.activeIdx];
  const mode=$('exportSizeSelect').value,fmt=$('exportFormatSelect').value,ab=$('antiBandingSelect').value;
  const isIG=mode==='ig_post_opt'||mode==='ig_story_opt'||mode==='ig_story_1080';
  const ditherOn=ab==='on'||(ab==='auto'&&isIG);
  const fmtTxt=fmt==='png'?'無損 PNG':`JPG ${$('exportQualitySlider').value}%`;
  const abTxt=ditherOn?'抗斷層開啟':'抗斷層關閉';
  if(!it){badge.innerText=`輸出規格：等待載入圖片 · sRGB · ${fmtTxt} · ${abTxt}`;return;}
  const[rw,rh]=rawDims(it);
  const d=computeExportDims(rw,rh);
  badge.innerText=`輸出規格：${d.finalW} × ${d.finalH} px · sRGB · ${fmtTxt} · ${abTxt}`;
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
  ['exportSizeSelect','igBgSelect','exportFormatSelect','antiBandingSelect'].forEach(id=>{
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
      const[rw,rh]=rawDims(it);
      const dims=computeExportDims(rw,rh);

      let ssFactor=(dims.mode==='ig_post_opt'||dims.isStory)&&rw>dims.W?Math.min(2,rw/Math.max(1,dims.W)):1;
      if(dims.W*dims.H*ssFactor*ssFactor>EXPORT_CAP_PX)ssFactor=Math.max(1,Math.sqrt(EXPORT_CAP_PX/(dims.W*dims.H)));
      const renderW=Math.max(1,Math.round(dims.W*ssFactor)),renderH=Math.max(1,Math.round(dims.H*ssFactor));

      const rendered=renderFullComposition(it,renderW,renderH,false);
      const scaledArt=supersampleDownscale(rendered,dims.W,dims.H);
      if(rendered!==scaledArt){rendered.width=0;rendered.height=0;}

      let exportCanvas=scaledArt;
      if(dims.isStory){
        const sc=makeWorkCanvas(dims.storyW,dims.storyH),sctx=sc.getContext('2d');
        sctx.imageSmoothingEnabled=true;sctx.imageSmoothingQuality='high';
        if(dims.bg==='crop'){
          sctx.drawImage(scaledArt,Math.round((dims.storyW-dims.W)*0.5),Math.round((dims.storyH-dims.H)*0.5),dims.W,dims.H);
        }else{
          if(dims.bg==='blur'){
            const coverScale=Math.max(dims.storyW/dims.W,dims.storyH/dims.H)*1.12;
            const bw=Math.round(dims.W*coverScale),bh=Math.round(dims.H*coverScale);
            sctx.save();
            blurDraw(sctx,scaledArt,Math.round((dims.storyW-bw)*0.5),Math.round((dims.storyH-bh)*0.5),bw,bh,44*dims.storyW/1080);
            sctx.fillStyle='rgba(0,0,0,0.14)';sctx.fillRect(0,0,dims.storyW,dims.storyH);
            sctx.restore();
          }else{
            sctx.fillStyle=dims.bg==='white'?'#ffffff':'#000000';
            sctx.fillRect(0,0,dims.storyW,dims.storyH);
          }
          sctx.save();
          sctx.shadowColor='rgba(0,0,0,0.32)';sctx.shadowBlur=32;sctx.shadowOffsetY=10;
          sctx.drawImage(scaledArt,Math.round((dims.storyW-dims.W)*0.5),Math.round((dims.storyH-dims.H)*0.5),dims.W,dims.H);
          sctx.restore();
        }
        scaledArt.width=0;scaledArt.height=0;exportCanvas=sc;
      }

      const ab=$('antiBandingSelect').value,isIG=dims.mode==='ig_post_opt'||dims.isStory;
      if(ab==='on'||(ab==='auto'&&isIG))applyAntiBandingDither(exportCanvas);

      const fmt=$('exportFormatSelect').value,isPng=fmt==='png',mime=isPng?'image/png':'image/jpeg';
      const q=Math.max(0.8,Math.min(1,(parseInt($('exportQualitySlider').value)||94)/100));
      const blob=await new Promise(res=>exportCanvas.toBlob(res,mime,isPng?undefined:q));
      exportCanvas.width=0;exportCanvas.height=0;

      if(!blob){showTip('匯出失敗，請重試');return;}
      const baseName=(it.name||'artwork').replace(/\.[^.]+$/,'');
      const tag=dims.mode==='ig_post_opt'?'IG_1440w':dims.mode==='ig_story_opt'?'IG_Story_1440x2560':dims.mode==='ig_story_1080'?'IG_Story_1080x1920':dims.mode;
      const ext=isPng?'png':'jpg';
      const fileName=`${baseName}_Art12_${tag}.${ext}`;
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
