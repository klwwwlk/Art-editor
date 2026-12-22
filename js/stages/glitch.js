import {
  mulberry32,
  makeWorkCanvas,
  cloneCanvas
} from '../utils.js?v=12.0.0';

/* ========== 數位故障階段（馬賽克/拜耳抖色/RGB 色偏/JPG 破塊/切片/像素排序/VHS/殘影） ========== */
export function applyGlitchStage(src,p,{rk=1}={}){
  let cur=src;
  const w=cur.width,h=cur.height;

  const mos=p.mosaicSlider||0;
  if(mos>0){
    const bs=Math.max(2,Math.round(mos*1.1*rk));
    const sw=Math.max(1,Math.round(w/bs)),sh=Math.max(1,Math.round(h/bs));
    const tmp=makeWorkCanvas(sw,sh);tmp.getContext('2d').drawImage(cur,0,0,sw,sh);
    const out=makeWorkCanvas(w,h),octx2=out.getContext('2d');
    octx2.imageSmoothingEnabled=false;octx2.drawImage(tmp,0,0,w,h);
    tmp.width=0;tmp.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const dithAmt=(p.ditherSlider||0)/100;
  if(dithAmt>0){
    const px=Math.max(1,Math.round((p.ditherSizeSlider||4)*rk)),lv=Math.max(2,p.ditherLevelsSlider||3);
    const sw=Math.max(1,Math.round(w/px)),sh=Math.max(1,Math.round(h/px));
    const tmp=makeWorkCanvas(sw,sh),tctx=tmp.getContext('2d');
    tctx.drawImage(cur,0,0,sw,sh);
    const id=tctx.getImageData(0,0,sw,sh),d=id.data;
    const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5],step=255/(lv-1);
    for(let y=0;y<sh;y++){
      for(let x=0;x<sw;x++){
        const i=(y*sw+x)*4,thr=(bayer[(y&3)*4+(x&3)]/16-0.5)*step;
        d[i]=Math.max(0,Math.min(255,Math.round((d[i]+thr)/step)*step));
        d[i+1]=Math.max(0,Math.min(255,Math.round((d[i+1]+thr)/step)*step));
        d[i+2]=Math.max(0,Math.min(255,Math.round((d[i+2]+thr)/step)*step));
      }
    }
    tctx.putImageData(id,0,0);
    const up=makeWorkCanvas(w,h),uctx=up.getContext('2d');
    uctx.imageSmoothingEnabled=false;uctx.drawImage(tmp,0,0,w,h);
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    ctx.globalAlpha=dithAmt;ctx.drawImage(up,0,0);ctx.globalAlpha=1;
    tmp.width=0;tmp.height=0;up.width=0;up.height=0;
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const chr=p.chromaSlider||0;
  if(chr>0){
    const ang=(p.chromaAngleSlider||0)*Math.PI/180;
    const dx=Math.round(Math.cos(ang)*chr*1.4*rk),dy=Math.round(Math.sin(ang)*chr*1.4*rk);
    const sd=cur.getContext('2d').getImageData(0,0,w,h).data;
    const out=makeWorkCanvas(w,h),octx2=out.getContext('2d');
    const dst=octx2.createImageData(w,h),dd=dst.data;
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const rx=Math.max(0,Math.min(w-1,x+dx)),ry=Math.max(0,Math.min(h-1,y+dy));
        const bx=Math.max(0,Math.min(w-1,x-dx)),by=Math.max(0,Math.min(h-1,y-dy));
        const i=(y*w+x)*4,ri=(ry*w+rx)*4,bi=(by*w+bx)*4;
        dd[i]=sd[ri];dd[i+1]=sd[i+1];dd[i+2]=sd[bi+2];dd[i+3]=sd[i+3];
      }
    }
    octx2.putImageData(dst,0,0);
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const jpgAmt=(p.jpegGlitSlider||0)/100;
  if(jpgAmt>0){
    const bs=Math.max(4,Math.round((p.jpegBlockSizeSlider||16)*rk));
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const rnd=mulberry32(Math.floor((p.shatterSeed||0.3)*1e6)+19);
    const cnt=Math.round(jpgAmt*90);
    for(let i=0;i<cnt;i++){
      const bx=Math.min(w-1,Math.floor(rnd()*(w/bs))*bs);
      const by=Math.min(h-1,Math.floor(rnd()*(h/bs))*bs);
      const bw=Math.min(w-bx,bs*(1+Math.floor(rnd()*3)));
      const bh=Math.min(h-by,bs);
      if(bw<=0||bh<=0)continue;
      const ox=(rnd()*2-1)*bs*2;
      ctx.drawImage(cur,bx,by,bw,bh,bx+ox,by,bw,bh);
      if(rnd()<0.35){
        ctx.fillStyle=rnd()<0.5?'rgba(0,255,200,0.28)':'rgba(255,0,180,0.28)';
        ctx.fillRect(bx+ox,by,bw,bh);
      }
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const sliceAmt=(p.sliceSlider||0)/100;
  if(sliceAmt>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const rnd=mulberry32(Math.floor((p.shatterSeed||0.7)*1e6)+91);
    const cnt=Math.round(4+sliceAmt*28);
    for(let i=0;i<cnt;i++){
      const sy=Math.min(h-1,Math.floor(rnd()*h));
      const sh=Math.min(h-sy,Math.max(2,Math.floor(rnd()*h*0.08)));
      if(sh<=0)continue;
      const ox=(rnd()*2-1)*w*0.22*sliceAmt;
      ctx.drawImage(cur,0,sy,w,sh,ox,sy,w,sh);
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const sortAmt=(p.pixelSortSlider||0)/100;
  if(sortAmt>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const img=ctx.getImageData(0,0,w,h),d=img.data,px=new Uint32Array(d.buffer);
    const vert=p.sortDirSelect==='v';
    const thrLow=(1-sortAmt)*110,thrHigh=255-(1-sortAmt)*40;
    const lum=new Uint8Array(w*h);
    for(let i=0,q=0;i<lum.length;i++,q+=4)lum[i]=(d[q]*77+d[q+1]*151+d[q+2]*28)>>8;
    const L=vert?w:h,N=vert?h:w,stride=vert?w:1,cnt=new Int32Array(256),tmp=new Uint32Array(N);
    for(let l=0;l<L;l++){
      const b=vert?l:l*w;let i=0;
      while(i<N){
        const lv=lum[b+i*stride];
        if(lv<thrLow||lv>thrHigh){i++;continue;}
        let j=i+1;
        while(j<N){const l2=lum[b+j*stride];if(l2<thrLow||l2>thrHigh)break;j++;}
        const n=j-i;
        if(n>3){
          cnt.fill(0);
          for(let k=i;k<j;k++)cnt[lum[b+k*stride]]++;
          let acc=0;for(let v=0;v<256;v++){const c=cnt[v];cnt[v]=acc;acc+=c;}
          for(let k=i;k<j;k++){const idx=b+k*stride;tmp[cnt[lum[idx]]++]=px[idx];}
          for(let k=0;k<n;k++)px[b+(i+k)*stride]=tmp[k];
        }
        i=j;
      }
    }
    ctx.putImageData(img,0,0);
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const vhsAmt=(p.vhsSlider||0)/100;
  if(vhsAmt>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const vFreq=(p.vhsFreqSlider||30)*0.0017/rk,sh=Math.max(2,Math.round(2*rk));
    for(let y=0;y<h;y+=sh){
      const band=Math.sin(y*vFreq+(p.shatterSeed||0)*12);
      if(band>0.55){
        const rh=Math.min(sh,h-y);if(rh<=0)continue;
        const shift=Math.round((band-0.55)*w*0.18*vhsAmt);
        ctx.drawImage(cur,0,y,w,rh,shift,y,w,rh);
      }
    }
    ctx.fillStyle=`rgba(255,255,255,${vhsAmt*0.09})`;
    const ls=Math.max(4,Math.round(4*rk)),lt=Math.max(1,Math.round(rk));
    for(let y=0;y<h;y+=ls)ctx.fillRect(0,y,w,lt);
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  const echoN=p.echoSlider||0;
  if(echoN>0){
    const out=cloneCanvas(cur),ctx=out.getContext('2d');
    const dist=((p.echoDistSlider??30)/100)*Math.min(w,h)*0.25,ang=(p.echoAngleSlider||0)*Math.PI/180;
    ctx.globalCompositeOperation=p.echoBlendSelect||'lighten';
    for(let i=1;i<=echoN;i++){
      const t=i/echoN;ctx.globalAlpha=Math.max(0.12,(1-t*0.75)*0.65);
      ctx.drawImage(cur,Math.cos(ang)*dist*t,Math.sin(ang)*dist*t);
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  return cur;
}
