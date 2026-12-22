import { getNewCurvesObj } from '../state.js?v=12.0.0';
import {
  hslToRgb,
  rgbToHsl,
  makeWorkCanvas,
  cloneCanvas,
  blurDraw,
  getCurveLookup
} from '../utils.js?v=12.0.0';

/* ========== 色彩調光階段（曝光/高光/陰影/白黑/曲線/抽色/熱成像/雙色/色階/閾值/負片） ========== */
export function applyColorStage(src,p){
  const w=src.width,h=src.height;
  const exp=(p.exposureSlider||0)/100;
  const hi=(p.highlightsSlider||0)/100;
  const sh=(p.shadowsSlider||0)/100;
  const wh=(p.whitesSlider||0)/100;
  const bl=(p.blacksSlider||0)/100;
  const hueShift=p.hueSlider||0;
  const vib=(p.vibranceSlider||0)/100;
  const sat=(p.satSlider||0)/100;
  const con=(p.contrastSlider||0)/100;
  const inv=(p.invertSlider||0)/100;
  const iso=(p.colorIsoSlider||0)/100;
  const isoHue=p.colorIsoHueSlider||0;
  const isoW=p.colorIsoWidthSlider||30;
  const cmykAmt=(p.cmykInvertSlider||0)/100;
  const cmykCh=p.cmykChanSelect||'c';
  const sol=(p.solarizeSlider||0)/100;
  const therm=(p.thermalSlider||0)/100;
  const duo=(p.duoSlider||0)/100;
  const duoA=hslToRgb(p.duoHueASlider??230,0.85,0.22);
  const duoB=hslToRgb(p.duoHueBSlider??40,0.9,0.78);
  const gBand=(p.gradBandSlider||0)/100;
  const gBands=Math.max(2,p.gradBandsSlider||4);
  const post=p.posterizeSlider||0;
  const thresh=p.thresholdSlider||0;

  const curvesObj=p.curves||getNewCurvesObj();
  const lutRGB=getCurveLookup('rgb',curvesObj);
  const lutR=getCurveLookup('r',curvesObj);
  const lutG=getCurveLookup('g',curvesObj);
  const lutB=getCurveLookup('b',curvesObj);

  const idL=l=>{for(let i=0;i<256;i++)if(l[i]!==i)return false;return true;};
  const hasCurves=!(idL(lutRGB)&&idL(lutR)&&idL(lutG)&&idL(lutB));
  const anyColor=exp||hi||sh||wh||bl||hueShift||vib||sat||con||inv||iso||cmykAmt||sol||therm||duo||gBand||post>0||thresh>0||hasCurves;
  if(!anyColor)return src;

  const out=cloneCanvas(src);
  const ctx=out.getContext('2d');
  const img=ctx.getImageData(0,0,w,h),d=img.data;
  const expMul=Math.pow(2,exp*1.6);
  const conFactor=con!==0?(1+con*0.95):1;
  const postLv=post>0?Math.max(2,post):0;

  for(let i=0;i<d.length;i+=4){
    let r=d[i],g=d[i+1],b=d[i+2];

    if(exp||hi||sh||wh||bl){
      r*=expMul;g*=expMul;b*=expMul;
      const lumC=Math.max(0,Math.min(1,(0.2126*r+0.7152*g+0.0722*b)/255));
      const hiMask=Math.max(0,Math.min(1,(lumC-0.45)/0.55));
      const shMask=Math.max(0,Math.min(1,(0.55-lumC)/0.55));
      const delta=(hi*hiMask*hiMask*65)+(sh*shMask*shMask*65)+(wh*lumC*lumC*55)+(bl*(1-lumC)*(1-lumC)*55);
      r+=delta;g+=delta;b+=delta;
    }

    if(con!==0){
      r=(r-128)*conFactor+128;g=(g-128)*conFactor+128;b=(b-128)*conFactor+128;
    }

    r=Math.max(0,Math.min(255,Math.round(r)));
    g=Math.max(0,Math.min(255,Math.round(g)));
    b=Math.max(0,Math.min(255,Math.round(b)));

    if(hasCurves){r=lutRGB[lutR[r]];g=lutRGB[lutG[g]];b=lutRGB[lutB[b]];}

    if(hueShift||vib||sat||iso){
      let[H,S,L]=rgbToHsl(r,g,b);
      if(hueShift)H=(H+hueShift)%360;
      if(vib!==0)S=Math.max(0,Math.min(1,S+vib*(1-S)*0.85));
      if(sat!==0)S=Math.max(0,Math.min(1,S*(1+sat)));
      if(iso>0){
        const diff=Math.abs(((H-isoHue+540)%360)-180);
        const keep=diff<=isoW?1:Math.max(0,1-(diff-isoW)/Math.max(5,isoW*0.6));
        S=S*(1-iso*(1-keep));
      }
      [r,g,b]=hslToRgb(H,S,L);
    }

    if(cmykAmt>0){
      let nr=r,ng=g,nb=b;
      if(cmykCh==='c')nr=255-r;else if(cmykCh==='m')ng=255-g;else nb=255-b;
      r=r*(1-cmykAmt)+nr*cmykAmt;g=g*(1-cmykAmt)+ng*cmykAmt;b=b*(1-cmykAmt)+nb*cmykAmt;
    }

    if(sol>0){
      const sr=r>128?255-r:r,sg=g>128?255-g:g,sb=b>128?255-b:b;
      r=r*(1-sol)+(sr*2)*sol;g=g*(1-sol)+(sg*2)*sol;b=b*(1-sol)+(sb*2)*sol;
    }

    const lum01=Math.max(0,Math.min(1,(0.2126*r+0.7152*g+0.0722*b)/255));

    if(therm>0){
      const[tr,tg,tb]=hslToRgb((1-lum01)*260,0.95,0.12+lum01*0.72);
      r=r*(1-therm)+tr*therm;g=g*(1-therm)+tg*therm;b=b*(1-therm)+tb*therm;
    }

    if(duo>0){
      const dr=duoA[0]+(duoB[0]-duoA[0])*lum01,dg=duoA[1]+(duoB[1]-duoA[1])*lum01,db=duoA[2]+(duoB[2]-duoA[2])*lum01;
      r=r*(1-duo)+dr*duo;g=g*(1-duo)+dg*duo;b=b*(1-duo)+db*duo;
    }

    if(gBand>0){
      const q=Math.min(gBands-1,Math.floor(lum01*gBands))/(gBands-1);
      const[br,bg,bb]=hslToRgb((q*300+(p.hueSlider||0))%360,0.75,0.18+q*0.68);
      r=r*(1-gBand)+br*gBand;g=g*(1-gBand)+bg*gBand;b=b*(1-gBand)+bb*gBand;
    }

    if(postLv>1){
      const step=255/(postLv-1);
      r=Math.round(r/step)*step;g=Math.round(g/step)*step;b=Math.round(b/step)*step;
    }

    if(thresh>0){const v=(lum01*100)>=thresh?255:0;r=v;g=v;b=v;}

    if(inv>0){r=r*(1-inv)+(255-r)*inv;g=g*(1-inv)+(255-g)*inv;b=b*(1-inv)+(255-b)*inv;}

    d[i]=Math.max(0,Math.min(255,Math.round(r)));
    d[i+1]=Math.max(0,Math.min(255,Math.round(g)));
    d[i+2]=Math.max(0,Math.min(255,Math.round(b)));
  }

  ctx.putImageData(img,0,0);
  return out;
}

/* ========== 光影 Pro（色溫/色調/Halation/褪色/分離色調/銳化/高斯模糊/素描） ========== */
export function applyProStage(src,p,{rk=1}={}){
  const temp=p.tempSlider||0,tint=p.tintSlider||0,fade=(p.fadeSlider||0)/100,sa=(p.splitAmtSlider||0)/100;
  const sharp=(p.sharpenSlider||0)/100,bl=p.gblurSlider||0,sk=(p.sketchSlider||0)/100,hal=(p.halationSlider||0)/100;
  if(!(temp||tint||fade||sa||sharp||bl||sk||hal))return src;
  const w=src.width,h=src.height;
  let cur=cloneCanvas(src);
  const swap=n=>{cur.width=cur.height=0;cur=n;};

  if(temp||tint||fade||sa){
    const ctx=cur.getContext('2d'),im=ctx.getImageData(0,0,w,h),d=im.data;
    const sh=hslToRgb(p.splitShHueSlider??220,.8,.5),hi=hslToRgb(p.splitHiHueSlider??40,.8,.5);
    const tr=temp*.45+tint*.2,tg=-tint*.4,tb=-temp*.45+tint*.2,k=sa*.5;
    for(let i=0;i<d.length;i+=4){
      let r=d[i]+tr,g=d[i+1]+tg,b=d[i+2]+tb;
      if(sa>0){
        const l=(.299*r+.587*g+.114*b)/255,a=(1-l)*k,c=l*k;
        r+=(sh[0]-128)*a+(hi[0]-128)*c;g+=(sh[1]-128)*a+(hi[1]-128)*c;b+=(sh[2]-128)*a+(hi[2]-128)*c;
      }
      if(fade>0){const f=1-fade*.22,o=fade*46;r=r*f+o;g=g*f+o;b=b*f+o;}
      d[i]=r;d[i+1]=g;d[i+2]=b;
    }
    ctx.putImageData(im,0,0);
  }
  // 電影底片紅光暈 (CineStill 800T Halation)
  if(hal>0){
    const sw=Math.max(1,w>>2),sh=Math.max(1,h>>2);
    const tmp=makeWorkCanvas(sw,sh),tctx=tmp.getContext('2d');
    tctx.drawImage(cur,0,0,sw,sh);
    const id=tctx.getImageData(0,0,sw,sh),d=id.data;
    for(let i=0;i<d.length;i+=4){
      const lum=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
      if(lum<195){d[i]=0;d[i+1]=0;d[i+2]=0;}
      else{
        const k=(lum-195)/60;
        d[i]=Math.min(255,255*k);d[i+1]=Math.min(255,82*k);d[i+2]=Math.min(255,28*k);
      }
    }
    tctx.putImageData(id,0,0);
    const blurC=makeWorkCanvas(sw,sh);
    blurDraw(blurC.getContext('2d'),tmp,0,0,sw,sh,Math.max(3,Math.round(12*rk)));
    const ctx=cur.getContext('2d');
    ctx.globalCompositeOperation='screen';ctx.globalAlpha=hal*0.85;
    ctx.drawImage(blurC,0,0,w,h);
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    tmp.width=tmp.height=blurC.width=blurC.height=0;
  }
  if(bl>0){const o=makeWorkCanvas(w,h);blurDraw(o.getContext('2d'),cur,0,0,w,h,bl*.3*rk);swap(o);}
  if(sharp>0){
    const b=makeWorkCanvas(w,h);blurDraw(b.getContext('2d'),cur,0,0,w,h,(1+sharp*2)*rk);
    const cx=cur.getContext('2d'),im=cx.getImageData(0,0,w,h),d=im.data,bd=b.getContext('2d').getImageData(0,0,w,h).data,k=sharp*2.2;
    for(let i=0;i<d.length;i+=4){d[i]+=(d[i]-bd[i])*k;d[i+1]+=(d[i+1]-bd[i+1])*k;d[i+2]+=(d[i+2]-bd[i+2])*k;}
    cx.putImageData(im,0,0);b.width=b.height=0;
  }
  if(sk>0){
    const b=makeWorkCanvas(w,h);blurDraw(b.getContext('2d'),cur,0,0,w,h,(5+sk*6)*rk);
    const cx=cur.getContext('2d'),im=cx.getImageData(0,0,w,h),d=im.data,bd=b.getContext('2d').getImageData(0,0,w,h).data;
    for(let i=0;i<d.length;i+=4){
      const a=.299*d[i]+.587*d[i+1]+.114*d[i+2],c=.299*bd[i]+.587*bd[i+1]+.114*bd[i+2];
      const v=Math.min(255,a*255/Math.max(1,c));
      d[i]=d[i]*(1-sk)+v*sk;d[i+1]=d[i+1]*(1-sk)+v*sk;d[i+2]=d[i+2]*(1-sk)+v*sk;
    }
    cx.putImageData(im,0,0);b.width=b.height=0;
  }
  return cur;
}
