import {
  hslToRgb,
  rgbToHsl,
  makeWorkCanvas,
  cloneCanvas,
  blurDraw,
  hueRotateCanvas
} from '../utils.js?v=12.0.0';

/* ========== 網屏與半調圖樣繪製輔助（使用區域字元計數器取代全域 _cc） ========== */
export function drawDotShape(ctx,shape,x,y,r,txt,ang=0,charState=null){
  if(r<=0.2)return;
  if(shape==='circle'||shape==='dot'){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }else if(shape==='square'){
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }else if(shape==='diamond'){
    ctx.beginPath();ctx.moveTo(x,y-r*1.25);ctx.lineTo(x+r*1.25,y);ctx.lineTo(x,y+r*1.25);ctx.lineTo(x-r*1.25,y);ctx.closePath();ctx.fill();
  }else if(shape==='triangle'){
    ctx.beginPath();ctx.moveTo(x,y-r*1.2);ctx.lineTo(x+r*1.15,y+r*0.95);ctx.lineTo(x-r*1.15,y+r*0.95);ctx.closePath();ctx.fill();
  }else if(shape==='hexagon'){
    ctx.beginPath();
    for(let i=0;i<6;i++){const a=i*Math.PI/3;const px=x+Math.cos(a)*r*1.1,py=y+Math.sin(a)*r*1.1;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}
    ctx.closePath();ctx.fill();
  }else if(shape==='cross'){
    const t=r*0.55;ctx.fillRect(x-r,y-t,r*2,t*2);ctx.fillRect(x-t,y-r,t*2,r*2);
  }else if(shape==='star'){
    ctx.beginPath();
    for(let i=0;i<10;i++){
      const rad=i%2===0?r*1.25:r*0.52,a=i*Math.PI/5-Math.PI/2;
      const px=x+Math.cos(a)*rad,py=y+Math.sin(a)*rad;
      i?ctx.lineTo(px,py):ctx.moveTo(px,py);
    }
    ctx.closePath();ctx.fill();
  }else if(shape==='heart'){
    const s=r*0.075;
    ctx.beginPath();ctx.moveTo(x,y+6*s);
    ctx.bezierCurveTo(x-12*s,y-4*s,x-6*s,y-14*s,x,y-6*s);
    ctx.bezierCurveTo(x+6*s,y-14*s,x+12*s,y-4*s,x,y+6*s);ctx.fill();
  }else if(shape==='ring'){
    ctx.lineWidth=Math.max(1,r*0.35);
    ctx.beginPath();ctx.arc(x,y,r*0.85,0,Math.PI*2);ctx.stroke();
  }else if(shape==='line'){
    ctx.save();ctx.translate(x,y);if(ang)ctx.rotate(ang);
    ctx.fillRect(-r*1.4,-r*0.38,r*2.8,r*0.76);ctx.restore();
  }else if(shape==='char'){
    const idx=charState?(charState.i++):0;
    const ch=Array.isArray(txt)?txt[idx%txt.length]:(txt||'a')[0];
    ctx.font=`700 ${Math.max(4,Math.round(r*2.4))}px "Space Grotesk","Noto Sans TC",sans-serif`;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(ch,x,y);
  }
}

/* ========== 風格化、油畫、光暈與半調階段 ========== */
export function applyStylizeStage(src,p,{rk=1,isMobile=false}={}){
  let cur=src;
  const w=cur.width,h=cur.height;

  // 0. 印象派油畫 (Fast Quantized Intensity-Bucket Oil Paint)
  const oilAmt=(p.oilPaintSlider||0)/100;
  if(oilAmt>0){
    const maxS=isMobile?520:760;
    const sc=Math.max(w,h)>maxS?maxS/Math.max(w,h):1;
    const sw=Math.max(16,Math.round(w*sc)),sh=Math.max(16,Math.round(h*sc));
    const small=makeWorkCanvas(sw,sh),sctx=small.getContext('2d');
    sctx.drawImage(cur,0,0,sw,sh);
    const sd=sctx.getImageData(0,0,sw,sh).data;
    const dst=sctx.createImageData(sw,sh),dd=dst.data;
    const rad=Math.max(2,Math.min(7,Math.round((p.oilRadiusSlider||4)*Math.max(0.6,sc*1.5))));
    const lv=14,cnt=new Int32Array(lv),sr=new Int32Array(lv),sg=new Int32Array(lv),sb=new Int32Array(lv);
    for(let y=0;y<sh;y++){
      const y0=Math.max(0,y-rad),y1=Math.min(sh-1,y+rad);
      for(let x=0;x<sw;x++){
        const x0=Math.max(0,x-rad),x1=Math.min(sw-1,x+rad);
        cnt.fill(0);sr.fill(0);sg.fill(0);sb.fill(0);
        let bestB=0,bestC=0;
        for(let ny=y0;ny<=y1;ny++){
          let idx=(ny*sw+x0)*4;
          for(let nx=x0;nx<=x1;nx++,idx+=4){
            const r=sd[idx],g=sd[idx+1],b=sd[idx+2];
            const bucket=(((r+g+b)*lv)/768)|0;
            const c=++cnt[bucket];
            sr[bucket]+=r;sg[bucket]+=g;sb[bucket]+=b;
            if(c>bestC){bestC=c;bestB=bucket;}
          }
        }
        const di=(y*sw+x)*4;
        dd[di]=sr[bestB]/bestC;dd[di+1]=sg[bestB]/bestC;dd[di+2]=sb[bestB]/bestC;dd[di+3]=255;
      }
    }
    sctx.putImageData(dst,0,0);
    const out=cloneCanvas(cur),octx2=out.getContext('2d');
    octx2.globalAlpha=oilAmt;octx2.imageSmoothingQuality='high';
    octx2.drawImage(small,0,0,w,h);octx2.globalAlpha=1;
    small.width=small.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 1. 柔焦光暈 (Glow) & 高光發光抽取 (Bloom)
  const glowAmt=(p.glowSlider||0)/50;
  if(glowAmt>0){
    const tmp=makeWorkCanvas(Math.max(1,w>>2),Math.max(1,h>>2));
    const tctx=tmp.getContext('2d');
    blurDraw(tctx,cur,0,0,tmp.width,tmp.height,Math.max(2,Math.round(glowAmt*16*rk)));
    hueRotateCanvas(tmp,p.glowHueSlider||0);
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    ctx.globalAlpha=Math.min(0.85,glowAmt*0.7);
    ctx.globalCompositeOperation='screen';
    ctx.drawImage(tmp,0,0,w,h);
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    tmp.width=0;tmp.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const bloomAmt=(p.bloomSlider||0)/100;
  if(bloomAmt>0){
    const sw=Math.max(1,w>>2),sh=Math.max(1,h>>2);
    const tmp=makeWorkCanvas(sw,sh),tctx=tmp.getContext('2d');
    tctx.drawImage(cur,0,0,sw,sh);
    const id=tctx.getImageData(0,0,sw,sh),d=id.data;
    const thr=((p.bloomThreshSlider||80)/100)*255;
    for(let i=0;i<d.length;i+=4){
      const lum=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
      if(lum<thr){d[i]=0;d[i+1]=0;d[i+2]=0;}
      else{
        const k=0.55+0.45*(lum-thr)/Math.max(1,255-thr);
        d[i]=Math.min(255,d[i]*k);d[i+1]=Math.min(255,d[i+1]*k);d[i+2]=Math.min(255,d[i+2]*k);
      }
    }
    tctx.putImageData(id,0,0);
    const blurC=makeWorkCanvas(sw,sh),bctx=blurC.getContext('2d');
    blurDraw(bctx,tmp,0,0,sw,sh,Math.max(4,Math.round(bloomAmt*24*rk)));
    hueRotateCanvas(blurC,p.bloomHueSlider||0);

    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    ctx.globalAlpha=bloomAmt*0.9;ctx.globalCompositeOperation='screen';
    ctx.drawImage(blurC,0,0,w,h);
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    tmp.width=0;tmp.height=0;blurC.width=0;blurC.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 2. 放射模糊 / 動態模糊 / 移軸微縮模糊
  const radBlur=p.radialBlurSlider||0;
  if(radBlur>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const cx=(p.radialCxSlider/100)*w,cy=(p.radialCySlider/100)*h;
    ctx.globalAlpha=0.14;
    for(let i=1;i<=10;i++){
      const sc=1+(i/10)*(radBlur/50)*0.24;
      ctx.save();ctx.translate(cx,cy);ctx.scale(sc,sc);ctx.translate(-cx,-cy);
      ctx.drawImage(cur,0,0);ctx.restore();
    }
    ctx.globalAlpha=1;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const motBlur=p.motionBlurSlider||0;
  if(motBlur>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const ang=(p.motionAngleSlider||0)*Math.PI/180,dist=(motBlur/50)*Math.min(w,h)*0.08;
    ctx.globalAlpha=0.14;
    for(let i=-5;i<=5;i++){
      if(i===0)continue;
      ctx.drawImage(cur,Math.cos(ang)*dist*(i/5),Math.sin(ang)*dist*(i/5));
    }
    ctx.globalAlpha=1;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const tiltAmt=p.tiltSlider||0;
  if(tiltAmt>0){
    const blurC=makeWorkCanvas(w,h),bctx=blurC.getContext('2d');
    blurDraw(bctx,cur,0,0,w,h,Math.max(2,Math.round((tiltAmt/100)*18*rk)));
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const focusY=(p.tiltPosSlider/100)*h,band=h*0.18;
    const maskC=makeWorkCanvas(w,h),mctx=maskC.getContext('2d');
    const g=mctx.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'rgba(255,255,255,1)');
    g.addColorStop(Math.max(0,(focusY-band)/h),'rgba(255,255,255,0)');
    g.addColorStop(Math.min(1,(focusY+band)/h),'rgba(255,255,255,0)');
    g.addColorStop(1,'rgba(255,255,255,1)');
    mctx.fillStyle=g;mctx.fillRect(0,0,w,h);
    bctx.filter='none';bctx.globalCompositeOperation='destination-in';bctx.drawImage(maskC,0,0);
    ctx.drawImage(bctx.canvas,0,0);
    blurC.width=0;blurC.height=0;maskC.width=0;maskC.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 3. 描邊 / 霓虹 / 浮雕 / 明度地形圖
  const edgeAmt=(p.edgeSlider||0)/100,neonAmt=(p.neonSlider||0)/100,embossAmt=(p.embossSlider||0)/100,contAmt=(p.contourSlider||0)/100;
  if(edgeAmt>0||neonAmt>0||embossAmt>0||contAmt>0){
    const sd=cur.getContext('2d').getImageData(0,0,w,h).data;
    const out=cloneCanvas(cur),octx2=out.getContext('2d');
    const dst=octx2.getImageData(0,0,w,h),dd=dst.data;
    const[nr,ng,nb]=hslToRgb(p.neonHueSlider??300,1,0.55);
    const[cr,cg,cb]=hslToRgb(p.contourHueSlider||0,0.95,0.55);
    const dens=Math.max(2,Math.round(2+(p.contourDensitySlider||30)*0.22)),st=Math.max(1,Math.round(rk));

    for(let y=st;y<h-st;y++){
      for(let x=st;x<w-st;x++){
        const i=(y*w+x)*4;
        const lC=0.299*sd[i]+0.587*sd[i+1]+0.114*sd[i+2];
        const iR=i+4*st,iD=i+w*4*st,iTL=i-(w+1)*4*st;
        const lR=0.299*sd[iR]+0.587*sd[iR+1]+0.114*sd[iR+2];
        const lD=0.299*sd[iD]+0.587*sd[iD+1]+0.114*sd[iD+2];
        const lTL=0.299*sd[iTL]+0.587*sd[iTL+1]+0.114*sd[iTL+2];
        const grad=Math.min(255,Math.hypot(lR-lC,lD-lC)*2.8);

        let r=dd[i],g=dd[i+1],b=dd[i+2];
        if(edgeAmt>0){r=r*(1-edgeAmt)+grad*edgeAmt;g=g*(1-edgeAmt)+grad*edgeAmt;b=b*(1-edgeAmt)+grad*edgeAmt;}
        if(neonAmt>0){const k=grad/255;r=r*(1-neonAmt)+(nr*k)*neonAmt;g=g*(1-neonAmt)+(ng*k)*neonAmt;b=b*(1-neonAmt)+(nb*k)*neonAmt;}
        if(embossAmt>0){const ev=Math.max(0,Math.min(255,128+(lC-lTL)*2));r=r*(1-embossAmt)+ev*embossAmt;g=g*(1-embossAmt)+ev*embossAmt;b=b*(1-embossAmt)+ev*embossAmt;}
        if(contAmt>0){
          const bC=Math.floor((lC/255)*dens),bR=Math.floor((lR/255)*dens),bD=Math.floor((lD/255)*dens);
          if(bC!==bR||bC!==bD){r=r*(1-contAmt)+cr*contAmt;g=g*(1-contAmt)+cg*contAmt;b=b*(1-contAmt)+cb*contAmt;}
        }
        dd[i]=r;dd[i+1]=g;dd[i+2]=b;
      }
    }
    octx2.putImageData(dst,0,0);
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 4. Risograph 雙色錯位印刷
  const risoAmt=(p.risographSlider||0)/100;
  if(risoAmt>0){
    const ang=(p.risoAngleSlider??45)*Math.PI/180,off=Math.max(2,Math.min(w,h)*0.012*risoAmt);
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    ctx.fillStyle='#fbf9f3';ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='multiply';ctx.globalAlpha=0.85;
    ctx.drawImage(cur,Math.cos(ang)*off,Math.sin(ang)*off);
    const hc=cloneCanvas(cur);hueRotateCanvas(hc,155,1.6);
    ctx.drawImage(hc,-Math.cos(ang)*off,-Math.sin(ang)*off);hc.width=hc.height=0;
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    const blend=cloneCanvas(cur),bctx=blend.getContext('2d');
    bctx.globalAlpha=risoAmt;bctx.drawImage(out,0,0);bctx.globalAlpha=1;
    out.width=0;out.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=blend;
  }

  // 5. 網點密度 (Halftone Dot Matrix)
  const htSize=p.halftoneSlider||0;
  if(htSize>0){
    let step=Math.max(3,Math.round(htSize*1.2*rk));
    const maxCells=isMobile?90000:260000;
    if((w*h)/(step*step)>maxCells)step=Math.ceil(Math.sqrt((w*h)/maxCells));
    const sd=cur.getContext('2d').getImageData(0,0,w,h).data;
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const dotLayer=makeWorkCanvas(w,h),dctx=dotLayer.getContext('2d');
    dctx.fillStyle='#fff';dctx.fillRect(0,0,w,h);
    const isColor=p.halftoneModeSelect==='color',hueShift=p.halftoneHueSlider||0;
    for(let y=step*0.5;y<h;y+=step){
      for(let x=step*0.5;x<w;x+=step){
        const ix=Math.min(w-1,Math.floor(x)),iy=Math.min(h-1,Math.floor(y));
        const i=(iy*w+ix)*4;
        const r=sd[i],g=sd[i+1],b=sd[i+2];
        const lum=(0.299*r+0.587*g+0.114*b)/255;
        const rad=(1-lum)*step*0.52;
        if(rad<=0.3)continue;
        if(isColor){
          const[H,S,L]=rgbToHsl(r,g,b);
          dctx.fillStyle=`hsl(${(H+hueShift)%360},${Math.round(S*100)}%,${Math.round(L*100)}%)`;
        }else dctx.fillStyle='#111';
        dctx.beginPath();dctx.arc(x,y,rad,0,Math.PI*2);dctx.fill();
      }
    }
    ctx.globalAlpha=(p.halftoneOpacitySlider??100)/100;ctx.drawImage(dotLayer,0,0);ctx.globalAlpha=1;
    dotLayer.width=0;dotLayer.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 6. 彩色網屏與字元點陣重組 (PS Color Halftone / Custom Char Matrix)
  const ascAmt=(p.asciiSlider||0)/100;
  if(ascAmt>0){
    let step=Math.max(3,(p.asciiSizeSlider||6)*rk);
    const shape=p.asciiShapeSelect||'circle',mode=p.asciiModeSelect||'cmyk';
    const gain=1+((p.asciiContrastSlider??50)-50)/65,minDot=(p.asciiMinSlider||0)/100;
    const baseAng=(p.asciiAngleSlider||0)*Math.PI/180,hue=p.asciiHueSlider??240;
    const txt=Array.from((p.asciiText||'a').replace(/\s+/g,''));if(!txt.length)txt.push('a');
    const charState={i:0};

    const sd=cur.getContext('2d').getImageData(0,0,w,h).data;
    const layer=makeWorkCanvas(w,h),lctx=layer.getContext('2d');
    lctx.fillStyle=mode==='rgb'?'#050505':'#ffffff';lctx.fillRect(0,0,w,h);

    const channels=mode==='cmyk'
      ?[{c:'rgba(0,220,255,0.85)',ang:15*Math.PI/180+baseAng,ch:'c'},
        {c:'rgba(255,0,170,0.85)',ang:75*Math.PI/180+baseAng,ch:'m'},
        {c:'rgba(255,230,0,0.85)',ang:0+baseAng,ch:'y'},
        {c:'rgba(20,20,20,0.82)',ang:45*Math.PI/180+baseAng,ch:'k'}]
      :mode==='rgb'
      ?[{c:'rgba(255,40,40,0.9)',ang:15*Math.PI/180+baseAng,ch:'r'},
        {c:'rgba(40,255,80,0.9)',ang:45*Math.PI/180+baseAng,ch:'g'},
        {c:'rgba(60,110,255,0.9)',ang:75*Math.PI/180+baseAng,ch:'b'}]
      :[{c:null,ang:baseAng,ch:'all'}];

    lctx.globalCompositeOperation=mode==='rgb'?'screen':(channels.length>1?'multiply':'source-over');
    const diag=Math.hypot(w,h),cx=w*0.5,cy=h*0.5;
    {
      const mc=shape==='char'?(isMobile?18000:48000):(isMobile?180000:420000);
      const cells=(diag*diag)/(step*step)*channels.length;
      if(cells>mc)step*=Math.sqrt(cells/mc);
    }
    for(const chObj of channels){
      const ca=Math.cos(chObj.ang),sa=Math.sin(chObj.ang);
      for(let gy=-diag*0.5;gy<diag*0.5;gy+=step){
        for(let gx=-diag*0.5;gx<diag*0.5;gx+=step){
          const px=cx+gx*ca-gy*sa,py=cy+gx*sa+gy*ca;
          if(px<-step||px>=w+step||py<-step||py>=h+step)continue;
          const ix=Math.max(0,Math.min(w-1,Math.floor(px))),iy=Math.max(0,Math.min(h-1,Math.floor(py)));
          const i=(iy*w+ix)*4;
          const r=sd[i]/255,g=sd[i+1]/255,b=sd[i+2]/255,lum=0.299*r+0.587*g+0.114*b;
          let val=0;
          if(chObj.ch==='c')val=1-r;else if(chObj.ch==='m')val=1-g;else if(chObj.ch==='y')val=1-b;
          else if(chObj.ch==='k')val=Math.max(0,1-Math.max(r,g,b)*1.15);
          else if(chObj.ch==='r')val=r;else if(chObj.ch==='g')val=g;else if(chObj.ch==='b')val=b;
          else val=1-lum;

          val=Math.max(minDot,Math.min(1,(val-0.5)*gain+0.5));
          const rad=val*step*0.54;if(rad<=0.25)continue;

          if(chObj.c){lctx.fillStyle=chObj.c;lctx.strokeStyle=chObj.c;}
          else if(mode==='mono'){lctx.fillStyle='#111';lctx.strokeStyle='#111';}
          else if(mode==='hue'){lctx.fillStyle=`hsl(${hue},85%,45%)`;lctx.strokeStyle=lctx.fillStyle;}
          else if(mode==='duo'){lctx.fillStyle=lum<0.45?'#111':`hsl(${hue},85%,48%)`;lctx.strokeStyle=lctx.fillStyle;}
          else{lctx.fillStyle=`rgb(${sd[i]},${sd[i+1]},${sd[i+2]})`;lctx.strokeStyle=lctx.fillStyle;}
          drawDotShape(lctx,shape,px,py,rad,txt,chObj.ang,charState);
        }
      }
    }
    lctx.globalCompositeOperation='source-over';
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    ctx.globalAlpha=ascAmt;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;
    layer.width=0;layer.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 7. 半調圖樣 (Halftone Pattern)
  const hpAmt=(p.hpSlider||0)/100;
  if(hpAmt>0){
    const type=p.hpTypeSelect||'dot';
    let step=Math.max(3,(p.hpSizeSlider||8)*rk);
    {
      const dg=Math.hypot(w,h),mc=type==='char'?(isMobile?18000:48000):(isMobile?180000:420000);
      const cells=dg*dg/(step*step)*(type==='line'||type==='wave'?1.67:1);
      if(cells>mc)step*=Math.sqrt(cells/mc);
    }
    const gain=1+((p.hpContrastSlider??50)-50)/65,ang=(p.hpAngleSlider??45)*Math.PI/180;
    const cMode=p.hpColorSelect||'bw',hue=p.hpHueSlider??200;
    const txt=Array.from((p.asciiText||'a').replace(/\s+/g,''));if(!txt.length)txt.push('a');
    const charState={i:0};

    const sd=cur.getContext('2d').getImageData(0,0,w,h).data;
    const layer=makeWorkCanvas(w,h),lctx=layer.getContext('2d');
    const darkBg=cMode==='wb'||cMode==='colorK';
    lctx.fillStyle=cMode==='hue2'?`hsl(${hue},80%,55%)`:(darkBg?'#0b0b0d':'#ffffff');
    lctx.fillRect(0,0,w,h);

    const setInk=(r,g,b)=>{
      if(cMode==='bw'||cMode==='hue2')return'#111114';
      if(cMode==='wb')return'#ffffff';
      if(cMode==='hue')return`hsl(${hue},85%,45%)`;
      return`rgb(${r},${g},${b})`;
    };

    if(type==='circle'){
      const cx=(p.hpCxSlider/100)*w,cy=(p.hpCySlider/100)*h,maxR=Math.hypot(Math.max(cx,w-cx),Math.max(cy,h-cy));
      for(let rad=step;rad<maxR;rad+=step){
        const segs=Math.max(24,Math.round((2*Math.PI*rad)/step));
        for(let s=0;s<segs;s++){
          const a0=(s/segs)*Math.PI*2,a1=((s+1)/segs)*Math.PI*2,am=(a0+a1)*0.5;
          const px=cx+Math.cos(am)*rad,py=cy+Math.sin(am)*rad;
          if(px<0||px>=w||py<0||py>=h)continue;
          const i=(Math.floor(py)*w+Math.floor(px))*4;
          const lum=(0.299*sd[i]+0.587*sd[i+1]+0.114*sd[i+2])/255;
          const tone=darkBg?lum:(1-lum);
          const lw=Math.max(0,Math.min(step*0.92,((tone-0.5)*gain+0.5)*step*0.92));
          if(lw<0.3)continue;
          lctx.strokeStyle=setInk(sd[i],sd[i+1],sd[i+2]);lctx.lineWidth=lw;
          lctx.beginPath();lctx.arc(cx,cy,rad,a0,a1+0.02);lctx.stroke();
        }
      }
    }else if(type==='line'||type==='wave'){
      const diag=Math.hypot(w,h),cx=w*0.5,cy=h*0.5,ca=Math.cos(ang),sa=Math.sin(ang);
      for(let gy=-diag*0.5;gy<diag*0.5;gy+=step){
        for(let gx=-diag*0.5;gx<diag*0.5;gx+=step*0.6){
          const wy=type==='wave'?Math.sin(gx*0.08/rk)*step*0.35:0;
          const px=cx+gx*ca-(gy+wy)*sa,py=cy+gx*sa+(gy+wy)*ca;
          if(px<0||px>=w||py<0||py>=h)continue;
          const i=(Math.floor(py)*w+Math.floor(px))*4;
          const lum=(0.299*sd[i]+0.587*sd[i+1]+0.114*sd[i+2])/255;
          const tone=darkBg?lum:(1-lum);
          const th=Math.max(0,Math.min(step*0.9,((tone-0.5)*gain+0.5)*step*0.9));
          if(th<0.3)continue;
          lctx.save();lctx.translate(px,py);lctx.rotate(ang);
          lctx.fillStyle=setInk(sd[i],sd[i+1],sd[i+2]);
          lctx.fillRect(-step*0.35,-th*0.5,step*0.7,th);lctx.restore();
        }
      }
    }else{
      const diag=Math.hypot(w,h),cx=w*0.5,cy=h*0.5,ca=Math.cos(ang),sa=Math.sin(ang);
      for(let gy=-diag*0.5;gy<diag*0.5;gy+=step){
        for(let gx=-diag*0.5;gx<diag*0.5;gx+=step){
          const px=cx+gx*ca-gy*sa,py=cy+gx*sa+gy*ca;
          if(px<0||px>=w||py<0||py>=h)continue;
          const i=(Math.floor(py)*w+Math.floor(px))*4;
          const lum=(0.299*sd[i]+0.587*sd[i+1]+0.114*sd[i+2])/255;
          const tone=darkBg?lum:(1-lum);
          const rad=Math.max(0,Math.min(step*0.55,((tone-0.5)*gain+0.5)*step*0.55));
          if(rad<0.25)continue;
          const ink=setInk(sd[i],sd[i+1],sd[i+2]);
          lctx.fillStyle=ink;lctx.strokeStyle=ink;
          drawDotShape(lctx,type,px,py,rad,txt,ang,charState);
        }
      }
    }
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    ctx.globalAlpha=hpAmt;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;
    layer.width=0;layer.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 8. LED 子像素螢幕
  const ledAmt=(p.ledSlider||0)/100;
  if(ledAmt>0){
    const sz=Math.max(3,Math.round((p.ledSizeSlider||6)*rk));
    const sd=cur.getContext('2d').getImageData(0,0,w,h).data;
    const layer=makeWorkCanvas(w,h),lctx=layer.getContext('2d');
    lctx.fillStyle='#050507';lctx.fillRect(0,0,w,h);
    const subW=Math.max(1,(sz-1)/3);
    for(let y=0;y<h;y+=sz){
      for(let x=0;x<w;x+=sz){
        const ix=Math.min(w-1,x+(sz>>1)),iy=Math.min(h-1,y+(sz>>1)),i=(iy*w+ix)*4,bh=Math.max(1,sz-1);
        lctx.fillStyle=`rgb(${sd[i]},0,0)`;lctx.fillRect(x,y,subW,bh);
        lctx.fillStyle=`rgb(0,${sd[i+1]},0)`;lctx.fillRect(x+subW,y,subW,bh);
        lctx.fillStyle=`rgb(0,0,${sd[i+2]})`;lctx.fillRect(x+subW*2,y,subW,bh);
      }
    }
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    ctx.globalAlpha=ledAmt;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;
    layer.width=0;layer.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  return cur;
}
