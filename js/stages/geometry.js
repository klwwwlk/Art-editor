import {
  mulberry32,
  makeWorkCanvas,
  hueRotateCanvas
} from '../utils.js?v=12.0.0';

/* ========== 幾何變形階段 (Geometry, Fluted Glass, Melt & Warp) ========== */
export function applyGeometryStage(src,p,{rk=1}={}){
  let cur=src;
  const w=cur.width,h=cur.height;

  // 1. 鏡像拼貼 (Tile)
  const tileN=p.tileSlider||1;
  if(tileN>1){
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    const tw=w/tileN,th=h/tileN,mir=p.tileModeSelect==='mirror';
    for(let ty=0;ty<tileN;ty++){
      for(let tx=0;tx<tileN;tx++){
        ctx.save();ctx.translate(tx*tw+tw*0.5,ty*th+th*0.5);
        if(mir)ctx.scale(tx%2?-1:1,ty%2?-1:1);
        ctx.drawImage(cur,-tw*0.5,-th*0.5,tw,th);
        ctx.restore();
      }
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 2. 安迪沃荷普普風網格 (Pop Art Warhol Grid)
  const popN=parseInt(p.popGridSelect||'1');
  if(popN>1){
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    const tw=w/popN,th=h/popN,spread=p.popSpreadSlider??90;
    let idx=0;
    for(let ty=0;ty<popN;ty++){
      for(let tx=0;tx<popN;tx++){
        const tile=makeWorkCanvas(Math.max(1,Math.ceil(tw)),Math.max(1,Math.ceil(th)));
        tile.getContext('2d').drawImage(cur,0,0,tile.width,tile.height);
        if(idx>0)hueRotateCanvas(tile,(idx*spread)%360,1.25);
        ctx.drawImage(tile,tx*tw,ty*th,tw,th);
        tile.width=tile.height=0;idx++;
      }
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 3. 對稱格數 (Symmetry)
  const symN=parseInt(p.symModeSelect||'1');
  if(symN>1){
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    const cx=(p.symCxSlider/100)*w,cy=(p.symCySlider/100)*h;
    const baseAng=(p.symAngleSlider||0)*Math.PI/180;
    const step=(Math.PI*2)/symN,diag=Math.hypot(w,h)*1.5;
    ctx.drawImage(cur,0,0);
    for(let i=0;i<symN;i++){
      ctx.save();ctx.translate(cx,cy);ctx.rotate(baseAng+i*step);
      ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,diag,-step*0.5,step*0.5);ctx.closePath();ctx.clip();
      if(i%2===1)ctx.scale(1,-1);
      ctx.rotate(-baseAng);ctx.translate(-cx,-cy);ctx.drawImage(cur,0,0);
      ctx.restore();
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 4. 萬花筒鏡像 (Kaleidoscope)
  const kalN0=p.kaleidoSlider||0,kalN=kalN0%2===0?kalN0:kalN0*2;
  if(kalN>=2){
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    const cx=(p.kaleidoCxSlider/100)*w,cy=(p.kaleidoCySlider/100)*h;
    const baseAng=(p.kaleidoAngleSlider||0)*Math.PI/180;
    const step=(Math.PI*2)/kalN,diag=Math.hypot(w,h)*1.5;
    for(let i=0;i<kalN;i++){
      ctx.save();ctx.translate(cx,cy);ctx.rotate(baseAng+i*step);
      ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,diag,0,step+0.01);ctx.closePath();ctx.clip();
      if(i%2===1){ctx.rotate(step);ctx.scale(1,-1);}
      ctx.rotate(-baseAng);ctx.translate(-cx,-cy);ctx.drawImage(cur,0,0);
      ctx.restore();
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 5. 像素重採樣類變形：極座標 / 魚眼 / 球面 / 流體置換 / 扭曲 / 水晶 / 波形 / 長虹玻璃 / 流體熔解
  const hasPolar=(p.polarSlider||0)>0;
  const hasFish=(p.fishSlider||0)!==0;
  const hasSphere=(p.spherizeSlider||0)!==0;
  const hasDisp=(p.displaceSlider||0)>0;
  const hasDist=(p.distortSlider||0)>0;
  const hasCrystal=(p.crystalSlider||0)>0;
  const hasSig=(p.sigWaveSlider||0)>0;
  const hasFluted=(p.flutedSlider||0)>0;
  const hasMelt=(p.meltSlider||0)>0;

  if(hasPolar||hasFish||hasSphere||hasDisp||hasDist||hasCrystal||hasSig||hasFluted||hasMelt){
    const sctx=cur.getContext('2d');
    const sd=sctx.getImageData(0,0,w,h).data;
    const out=makeWorkCanvas(w,h),octx2=out.getContext('2d');
    const dstImg=octx2.createImageData(w,h),dd=dstImg.data;

    const polAmt=(p.polarSlider||0)/100;
    const polCx=(p.polarCxSlider/100)*w,polCy=(p.polarCySlider/100)*h;
    const polMaxR=Math.hypot(Math.max(polCx,w-polCx),Math.max(polCy,h-polCy))||1;

    const fishAmt=(p.fishSlider||0)/100;
    const fishCx=(p.fishCxSlider/100)*w,fishCy=(p.fishCySlider/100)*h;
    const fishR=Math.min(w,h)*0.5||1;

    const sphAmt=(p.spherizeSlider||0)/100;
    const sphR=(Math.min(w,h)*0.5)*(p.spherizeRadiusSlider/100)||1;
    const sphCx=(p.spherizeCxSlider/100)*w,sphCy=(p.spherizeCySlider/100)*h;

    const dispAmt=(p.displaceSlider||0)*0.45*rk;
    const dispF=(p.displaceFreqSlider||20)*0.008/rk;

    const distAmt=(p.distortSlider||0);
    const distType=p.distortTypeSelect||'wave';
    const distAng=(p.distortAngleSlider||0)*Math.PI/180;
    const distCx=(p.distortCxSlider/100)*w,distCy=(p.distortCySlider/100)*h;

    const sigAmp=(p.sigWaveSlider||0)/100*Math.min(w,h)*0.06;
    const sigF=(p.sigFreqSlider||20)*0.003/rk;
    const sigAng=(p.sigAngleSlider||0)*Math.PI/180,sigC=Math.cos(sigAng),sigS=Math.sin(sigAng);
    const sigT=p.sigType||'sine';

    // 長虹玻璃參數
    const flAmt=(p.flutedSlider||0)/100;
    const flRibW=Math.max(6,w/(p.flutedFreqSlider||26));
    const flAng=(p.flutedAngleSlider||0)*Math.PI/180,flC=Math.cos(flAng),flS=Math.sin(flAng);

    // 流體液化熔解：每欄有機滴流位移預計算
    let meltCols=null;
    if(hasMelt){
      meltCols=new Float32Array(w);
      const mAmp=(p.meltSlider/100)*h*0.36;
      const mF=(p.meltFreqSlider||24)*0.0045/rk;
      const ph=(p.shatterSeed||0.42)*50;
      for(let x=0;x<w;x++){
        const v=0.5+0.28*Math.sin(x*mF+ph)+0.15*Math.sin(x*mF*2.37+ph*1.7)+0.07*Math.cos(x*mF*5.1-ph);
        meltCols[x]=Math.max(0,v)*mAmp;
      }
    }

    let cells=null,cellSize=1;
    if(hasCrystal){
      cellSize=Math.max(4,Math.round((4+(p.crystalSlider/100)*38)*rk));
      const cols=Math.ceil(w/cellSize)+2,rows=Math.ceil(h/cellSize)+2;
      const rnd=mulberry32(Math.floor((p.shatterSeed||0.5)*1e6)+77);
      cells=new Float32Array(cols*rows*2);
      for(let gy=0;gy<rows;gy++){
        for(let gx=0;gx<cols;gx++){
          const idx=(gy*cols+gx)*2;
          cells[idx]=(gx-0.5+rnd()*0.9)*cellSize;
          cells[idx+1]=(gy-0.5+rnd()*0.9)*cellSize;
        }
      }
      cells._cols=cols;cells._rows=rows;
    }

    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        let sx=x,sy=y,glassSpec=0;

        if(hasFluted){
          const u=sx*flC+sy*flS;
          const phase=((u%flRibW)+flRibW)%flRibW/flRibW;
          const refract=Math.sin(phase*Math.PI*2)*flRibW*0.42*flAmt;
          sx+=flC*refract;sy+=flS*refract;
          glassSpec=Math.cos(phase*Math.PI*2)*16*flAmt;
        }

        if(hasMelt){
          const drip=meltCols[Math.max(0,Math.min(w-1,sx|0))];
          const pull=Math.sin((sy/Math.max(1,h))*Math.PI*0.85+0.15);
          sy-=drip*pull;
        }

        if(hasCrystal){
          const gx=Math.floor(sx/cellSize)+1,gy=Math.floor(sy/cellSize)+1;
          let bestD=1e18,bx=sx,by=sy;
          for(let dy=-1;dy<=1;dy++){
            const ny=gy+dy;if(ny<0||ny>=cells._rows)continue;
            for(let dx=-1;dx<=1;dx++){
              const nx=gx+dx;if(nx<0||nx>=cells._cols)continue;
              const idx=(ny*cells._cols+nx)*2;
              const cx=cells[idx],cy=cells[idx+1];
              const d2=(sx-cx)*(sx-cx)+(sy-cy)*(sy-cy);
              if(d2<bestD){bestD=d2;bx=cx;by=cy;}
            }
          }
          sx=bx;sy=by;
        }

        if(hasDist){
          const dx=sx-distCx,dy=sy-distCy,r=Math.hypot(dx,dy);
          if(distType==='spiral'){
            const maxR=Math.min(w,h)*0.6;
            if(r<maxR){
              const twist=(1-r/maxR)*(distAmt*0.08),ca=Math.cos(twist),sa=Math.sin(twist);
              sx=distCx+dx*ca-dy*sa;sy=distCy+dx*sa+dy*ca;
            }
          }else if(distType==='ripple'){
            const off=Math.sin(r*0.08/rk+distAng)*(distAmt*0.35*rk),ang=Math.atan2(dy,dx);
            sx+=Math.cos(ang)*off;sy+=Math.sin(ang)*off;
          }else{
            const amp=distAmt*0.4*rk,fq=0.04/rk,ax=sx,ay=sy;
            sx=ax+Math.sin(ay*fq+distAng)*amp;sy=ay+Math.cos(ax*fq+distAng)*amp;
          }
        }

        if(hasDisp){
          const ax0=sx,ay0=sy;
          sx=ax0+Math.sin(ay0*dispF+Math.cos(ax0*dispF*0.7)*2)*dispAmt;
          sy=ay0+Math.cos(ax0*dispF+Math.sin(ay0*dispF*0.7)*2)*dispAmt;
        }

        if(hasSig){
          const ph=(-sx*sigS+sy*sigC)*sigF;
          let wv=Math.sin(ph);
          if(sigT==='square')wv=wv>=0?1:-1;
          else if(sigT==='triangle')wv=Math.asin(wv)*2/Math.PI;
          sx+=sigC*wv*sigAmp;sy+=sigS*wv*sigAmp;
        }
        if(hasSphere){
          const dx=sx-sphCx,dy=sy-sphCy,r=Math.hypot(dx,dy);
          if(r<sphR&&r>0){
            const nr=r/sphR;
            const k=sphAmt>0?Math.pow(nr,1+sphAmt*1.5):Math.pow(nr,1/(1-sphAmt*1.5));
            const scale=(k*sphR)/r;
            sx=sphCx+dx*scale;sy=sphCy+dy*scale;
          }
        }

        if(hasFish){
          const dx=sx-fishCx,dy=sy-fishCy,r=Math.hypot(dx,dy)/fishR;
          if(r>0&&r<1.4){
            const factor=fishAmt>0?Math.pow(r,1+fishAmt*1.2):Math.pow(r,1/(1-fishAmt*1.2));
            const s=(factor*fishR)/Math.hypot(dx,dy);
            sx=fishCx+dx*s;sy=fishCy+dy*s;
          }
        }

        if(hasPolar){
          const dx=sx-polCx,dy=sy-polCy;
          const r=Math.hypot(dx,dy)/polMaxR;
          const ang=(Math.atan2(dy,dx)+Math.PI)/(Math.PI*2);
          const px=ang*(w-1),py=Math.min(1,r)*(h-1);
          sx=sx*(1-polAmt)+px*polAmt;sy=sy*(1-polAmt)+py*polAmt;
        }

        const di=(y*w+x)*4;
        if(sx<0)sx=0;else if(sx>w-1)sx=w-1;
        if(sy<0)sy=0;else if(sy>h-1)sy=h-1;
        const x0=sx|0,y0=sy|0,x1=x0+1<w?x0+1:x0,y1=y0+1<h?y0+1:y0,fx=sx-x0,fy=sy-y0;
        const i00=(y0*w+x0)*4,i10=(y0*w+x1)*4,i01=(y1*w+x0)*4,i11=(y1*w+x1)*4;
        const w00=(1-fx)*(1-fy),w10=fx*(1-fy),w01=(1-fx)*fy,w11=fx*fy;
        dd[di]=sd[i00]*w00+sd[i10]*w10+sd[i01]*w01+sd[i11]*w11+glassSpec;
        dd[di+1]=sd[i00+1]*w00+sd[i10+1]*w10+sd[i01+1]*w01+sd[i11+1]*w11+glassSpec;
        dd[di+2]=sd[i00+2]*w00+sd[i10+2]*w10+sd[i01+2]*w01+sd[i11+2]*w11+glassSpec;
        dd[di+3]=255;
      }
    }
    octx2.putImageData(dstImg,0,0);
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 6. 條紋錯位 (Stripe Offset — 邊界夾限)
  const stripeAmt=p.stripeSlider||0;
  if(stripeAmt>0){
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    ctx.drawImage(cur,0,0);
    const cnt=Math.max(4,p.stripeCountSlider||30);
    const sh=h/cnt,maxShift=(stripeAmt/100)*w*0.25;
    for(let i=0;i<cnt;i++){
      const dir=i%2===0?1:-1;
      const shift=Math.round(dir*maxShift*Math.sin(i*0.65+(p.shatterSeed||0)*6.28));
      const y0=Math.floor(i*sh),y1=Math.min(h,Math.ceil((i+1)*sh)),rh=y1-y0;
      if(rh<=0)continue;
      ctx.drawImage(cur,0,y0,w,rh,shift,y0,w,rh);
      if(shift>0&&shift<w)ctx.drawImage(cur,w-shift,y0,shift,rh,0,y0,shift,rh);
      else if(shift<0&&-shift<w)ctx.drawImage(cur,0,y0,-shift,rh,w+shift,y0,-shift,rh);
    }
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  // 7. 超感解構重組 (Shatter + BlendMode)
  const shat=p.shatterSlider||0;
  if(shat>0){
    const out=makeWorkCanvas(w,h),ctx=out.getContext('2d');
    ctx.drawImage(cur,0,0);
    const rnd=mulberry32(Math.floor((p.shatterSeed||0.42)*1e6));
    const pieces=Math.round(6+(shat/100)*34);
    const bm=p.blendModeSelect||'normal';
    ctx.globalCompositeOperation=bm==='normal'?'source-over':bm;
    for(let i=0;i<pieces;i++){
      const pw=Math.max(2,Math.min(w,(0.08+rnd()*0.28)*w));
      const ph=Math.max(2,Math.min(h,(0.08+rnd()*0.28)*h));
      const sx=rnd()*Math.max(0,w-pw);
      const sy=rnd()*Math.max(0,h-ph);
      const ox=(rnd()*2-1)*(shat/100)*w*0.25;
      const oy=(rnd()*2-1)*(shat/100)*h*0.25;
      const sc=0.85+rnd()*0.35;
      ctx.save();
      ctx.translate(sx+pw*0.5+ox,sy+ph*0.5+oy);
      if(shat>45&&rnd()<0.35)ctx.rotate((rnd()-0.5)*0.4);
      ctx.scale(sc,sc);
      ctx.drawImage(cur,sx,sy,pw,ph,-pw*0.5,-ph*0.5,pw,ph);
      ctx.restore();
    }
    ctx.globalCompositeOperation='source-over';
    if(cur!==src){cur.width=0;cur.height=0;}
    cur=out;
  }

  return cur;
}
