/* ========== SSOT 參數與常數註冊表 (Art-editor v13) ========== */
export const VERSION='13.0.0';

export const IS_MOBILE=(window.matchMedia&&matchMedia('(pointer:coarse)').matches)||Math.min(screen.width||9999,innerWidth)<=768;
export const MAX_SIDE=IS_MOBILE?3072:4096;
export const MAX_PIXELS=IS_MOBILE?8e6:16e6;
export const SCMAX=IS_MOBILE?4:7;
export const EXPORT_CAP_PX=IS_MOBILE?9e6:25e6;
export const QUEUE_MAX=20;
export const HIST_MAX=25;

/* 必須保留舊版鍵名，避免既有使用者預設遺失 */
export const PRESET_KEY='art_deconstruct_v10_presets';

export const EXPORT_ONLY_SLIDERS=new Set(['exportQuality','diff']);
export const GLOBAL_ONLY_SLIDERS=new Set([
  'rotation',
  'frameImgScale',
  'frameSize',
  'frameRadius',
  'frameShadow',
  'shadowBlur',
  'shadowDist',
  'shadowAngle',
  'bgBlur'
]);
export const GLOBAL_ONLY_SELECTS=new Set([
  'canvasRatioSelect',
  'fitModeSelect',
  'frameColorSelect',
  'paletteStripSelect'
]);

export const SKIPK=[
  'diffSlider','rotationSlider','cropRect','flipH','flipV',
  'canvasRatioSelect','fitModeSelect','frameImgScaleSlider',
  'frameOffX','frameOffY','frameSnap',
  'frameSizeSlider','frameRadiusSlider',
  'frameShadowSlider','shadowBlurSlider','shadowDistSlider','shadowAngleSlider','shadowColor',
  'frameColorSelect','bgCustomColor','bgBlurSlider',
  'paletteStripSelect','posterTitle','posterSub'
];

export const PICK_BTNS={
  sym:'symPickBtn',kaleido:'kaleidoPickBtn',spherize:'spherizePickBtn',
  distort:'distortPickBtn',color:'colorPickBtn',radial:'radialPickBtn',
  hp:'hpPickBtn',polar:'polarPickBtn',fish:'fishPickBtn',
  bgColor:'bgPickCanvasBtn'
};

export const TABS=[
  ['⚙️','預設'],['🎭','遮色片'],['✂️','裁切'],['☀️','光影'],['📈','曲線'],
  ['🧩','解構'],['🔮','萬花筒'],['🌀','扭曲'],['🎨','色彩'],['✨','光暈'],
  ['💧','模糊'],['📺','故障'],['⚪','半調'],['🖨️','印藝'],['🌍','極座標'],
  ['🎞️','氛圍'],['💡','創意'],['🎚️','調色Pro'],['🖼️','多曝'],['📸','畫框匯出']
];

export const RANDOM_POOL=['shatter','kaleido','spherize','displace','distort','hue','vibrance','sat','contrast','colorIso','bloom','sigWave','radialBlur','motionBlur','chroma','mosaic','halftone','glow','vhs','ascii','jpegGlit','slice','pixelSort','echo','hp','risograph','thermal','solarize','contour','cmykInvert','gradBand','duo','posterize','edge','polar','fish','tile','vignette','scan','paper','leak','crystal','stripe','dither','neon','emboss','led','tilt','temp','tint','fade','splitAmt','sketch','fluted','oilPaint','melt','halation'];

export const RECIPES={
  cine:{contrastSlider:18,highlightsSlider:-15,shadowsSlider:15,splitAmtSlider:55,splitShHueSlider:205,splitHiHueSlider:34,halationSlider:48,fadeSlider:18,vignetteSlider:32,noiseSlider:22},
  riso:{risographSlider:82,risoAngleSlider:38,halftoneSlider:14,halftoneModeSelect:'color',halftoneOpacitySlider:42,paperSlider:52,contrastSlider:22,noiseSlider:18},
  cyber:{chromaSlider:18,chromaAngleSlider:15,neonSlider:38,neonHueSlider:305,scanSlider:42,vhsSlider:32,bloomSlider:45,bloomThreshSlider:72,bloomHueSlider:195,contrastSlider:26},
  glass:{flutedSlider:72,flutedFreqSlider:28,flutedAngleSlider:0,glowSlider:22,vibranceSlider:28,contrastSlider:12,noiseSlider:8},
  oil:{oilPaintSlider:85,oilRadiusSlider:5,tempSlider:18,vibranceSlider:24,paperSlider:45,vignetteSlider:20,noiseSlider:10},
  cmyk:{asciiSlider:88,asciiShapeSelect:'circle',asciiSizeSlider:7,asciiContrastSlider:62,asciiModeSelect:'cmyk',paperSlider:35,contrastSlider:15},
  bw:{satSlider:-100,contrastSlider:42,highlightsSlider:12,blacksSlider:-20,fadeSlider:12,noiseSlider:38,vignetteSlider:45,sharpenSlider:25},
  pop:{popGridSelect:'2',popSpreadSlider:95,posterizeSlider:5,satSlider:45,contrastSlider:32,edgeSlider:18}
};

const S=(id,l,min,max,d,u='',step=1)=>({t:'s',id,l,min,max,d,u,step});
const E=(id,l,o,extra={})=>({t:'e',id,l,o,...extra});
const B=(id,l,c='')=>({t:'b',id,l,c});
const H=h=>({t:'h',h});
const G=rows=>({t:'g',rows});

export const GROUPS=[
 {title:'流程與預設',rows:[
  H('<div class="two"><button id="undoBtn" disabled>↩ 復原</button><button id="redoBtn" disabled>↪ 重做</button></div>'),
  H('<div class="two"><button id="compareBtn">👁 按住原圖</button><button id="splitBtn">◧ 分割對比</button></div>'),
  G([
    H('<div class="two"><button id="randomBtn" class="pri">🎲 隨機重構</button><button id="mutateBtn" class="acc2">✨ 微調變體</button></div>'),
    S('diff','與原圖差異度',0,100,50,'%',1)
  ]),
  G([
    H('<div class="st">🎨 一鍵精選風格配方</div>'),
    H(`<div class="recipe-grid">
      <button class="recipe-btn" data-recipe="cine">🎞 電影青橙</button>
      <button class="recipe-btn" data-recipe="riso">🖨 Riso 海報</button>
      <button class="recipe-btn" data-recipe="cyber">🌌 賽博故障</button>
      <button class="recipe-btn" data-recipe="glass">🫧 長虹玻璃</button>
      <button class="recipe-btn" data-recipe="oil">🎨 印象油畫</button>
      <button class="recipe-btn" data-recipe="cmyk">📰 CMYK 網屏</button>
      <button class="recipe-btn" data-recipe="bw">🖤 銀鹽黑白</button>
      <button class="recipe-btn" data-recipe="pop">🎭 普普四格</button>
    </div>`)
  ]),
  E('orderSelect','效果順序',[['default','預設順序'],['color','色彩先行'],['glitch','毀損先行'],['warp','扭曲最後']]),
  E('presetSelect','我的預設',[['','(無預設)']],{np:1}),
  H('<div class="two"><button id="savePresetBtn">💾 儲存預設</button><button id="applyPresetBtn">▶ 套用預設</button></div>'),
  B('delPresetBtn','🗑 刪除預設'),
  H('<div class="two"><button id="copyParamsBtn">📋 複製參數</button><button id="pasteParamsBtn">📥 貼上參數</button></div>'),
  B('applyAllBtn','📚 套用目前參數至全部圖片'),B('resetAllBtn','🔄 復原所有參數 (Reset All)','danger')]},

 {title:'🎭 Lightroom 級別分層遮色片 (Masking)',rows:[
  H(`
  <div class="mask-nav"><button id="toggleMaskModeBtn" class="pri">🎭 進入遮色片編輯模式</button></div>
  <div id="maskPanel" style="display:none;" class="sub-group">
    <div class="row chk-row"><label>顯示紅色選取區</label><input type="checkbox" id="showRedOverlay" checked></div>
    <div class="st">遮色片圖層列表</div>
    <div class="mask-list" id="maskListContainer"></div>
    <div class="hint">新增遮色片圖層（支援雙指縮放不誤觸筆刷）：</div>
    <div class="two">
      <button id="addBrushMaskBtn">🖌 筆刷</button>
      <button id="addLumaMaskBtn">☀️ 亮度範圍</button>
    </div>
    <div class="two">
      <button id="addLinearMaskBtn">📐 線性漸層</button>
      <button id="addRadialMaskBtn">⭕ 放射漸層</button>
    </div>
    <div id="maskEditArea" style="display:none;flex-direction:column;gap:8px;">
      <div class="two">
        <div class="row chk-row"><label>🛡 保護此遮色片</label><input type="checkbox" id="maskProtect"></div>
        <button id="invertWholeMaskBtn">🔄 整體反轉</button>
      </div>
      <div class="hint">保護勾選：退出後調整全域參數不影響此區。整體反轉：快速切換選取內外側。</div>
      <div class="st">此圖層的元件（可疊加多個）</div>
      <div class="mask-list" id="compList"></div>
      <div class="hint">✚ 加入元件（擴大選取區）</div>
      <div class="two"><button id="cAddBrush">🖌 筆刷</button><button id="cAddLuma">☀️ 亮度</button></div>
      <div class="two"><button id="cAddLinear">📐 線性</button><button id="cAddRadial">⭕ 放射</button></div>
      <div class="hint">➖ 減去元件（從選取區挖掉）</div>
      <div class="two"><button id="cSubBrush">🖌 筆刷</button><button id="cSubLuma">☀️ 亮度</button></div>
      <div class="two"><button id="cSubLinear">📐 線性</button><button id="cSubRadial">⭕ 放射</button></div>
      <div id="compEdit" style="display:none;flex-direction:column;gap:8px;">
        <div id="lumaOptions" class="sub-group" style="display:none">
          <div class="two"><button id="lumaHiBtn" class="on">☀️ 選取亮部</button><button id="lumaShBtn">🌑 選取暗部</button></div>
          <div class="row"><label>亮度門檻</label><div class="sc"><input type="range" id="lumaThresh" min="0" max="100" value="55" data-default="55"><span class="vb" id="lumaThreshVal">55%</span></div></div>
        </div>
        <div id="gradOptions" class="sub-group">
          <div class="row"><label>羽化柔邊</label><div class="sc"><input type="range" id="gradFeather" min="0" max="100" value="50" data-default="50"><span class="vb" id="gradFeatherVal">50%</span></div></div>
        </div>
        <div id="radialOptions" class="sub-group" style="display:none">
          <div class="row"><label>大小</label><div class="sc"><input type="range" id="radSize" min="1" max="100" value="30" data-default="30"><span class="vb" id="radSizeVal">30%</span></div></div>
          <div class="row"><label>圓度 (100%＝正圓)</label><div class="sc"><input type="range" id="radRound" min="10" max="100" value="100" data-default="100"><span class="vb" id="radRoundVal">100%</span></div></div>
          <div class="row"><label>橢圓角度</label><div class="sc"><input type="range" id="radAngle" min="0" max="359" value="0" data-default="0"><span class="vb" id="radAngleVal">0°</span></div></div>
        </div>
        <div id="brushOptions" class="sub-group" style="display:none">
          <div class="two"><button id="toolAddBtn" class="on">🖌 繪製</button><button id="toolSubBtn">🧽 擦除</button></div>
          <div class="row"><label>筆刷尺寸</label><div class="sc"><input type="range" id="brushSize" min="5" max="250" value="44" data-default="44"><span class="vb" id="brushSizeVal">44px</span></div></div>
          <div class="row"><label>筆刷流量</label><div class="sc"><input type="range" id="brushFlow" min="5" max="100" value="65" data-default="65"><span class="vb" id="brushFlowVal">65%</span></div></div>
          <div class="row"><label>筆刷羽化</label><div class="sc"><input type="range" id="brushFeather" min="0" max="100" value="35" data-default="35"><span class="vb" id="brushFeatherVal">35%</span></div></div>
          <button id="clearPaintBtn">🧹 清除此筆刷元件</button>
        </div>
        <div class="hint" id="compHint"></div>
      </div>
    </div>
  </div>
  `)
 ]},

 {title:'裁切與旋轉',rows:[
  E('cropRatioSelect','裁切比例',[['free','自由比例'],['original','保持原圖'],['1:1','1 : 1 (IG 方圖)'],['4:5','4 : 5 (IG 貼文)'],['3:4','3 : 4 (IG 新版貼文)'],['4:3','4 : 3'],['5:4','5 : 4'],['9:16','9 : 16 (IG 限動)'],['16:9','16 : 9']],{np:1}),
  H('<div class="two"><button id="toggleCropBtn">✂️ 啟用裁切</button><button id="applyCropBtn" class="pri" style="display:none">✔ 套用裁切</button></div>'),
  S('rotation','旋轉角度',0,360,0,'°',1),
  H('<div class="two"><button id="rotateBtn">↻ 旋轉 90°</button><button id="rotate45Btn">↻ 旋轉 45°</button></div>'),
  H('<div class="two"><button id="flipHBtn">⇆ 水平鏡像</button><button id="flipVBtn">⇅ 垂直鏡像</button></div>')]},

 {title:'基礎光影與曝光 (Lightroom)',rows:[
  S('exposure','曝光度 (Exposure)',-100,100,0,'',1),
  S('highlights','高光 (Highlights)',-100,100,0,'',1),
  S('shadows','陰影 (Shadows)',-100,100,0,'',1),
  S('whites','白色階 (Whites)',-100,100,0,'',1),
  S('blacks','黑色階 (Blacks)',-100,100,0,'',1)]},

 {title:'平滑色彩曲線 (Tone Curves)',rows:[
  H(`
  <div class="curve-editor-wrap">
    <div class="curve-tabs">
      <button class="curve-tab active" data-chan="rgb">RGB</button>
      <button class="curve-tab" data-chan="r" style="color:#f66">紅 R</button>
      <button class="curve-tab" data-chan="g" style="color:#6f6">綠 G</button>
      <button class="curve-tab" data-chan="b" style="color:#69f">藍 B</button>
    </div>
    <canvas id="curveCanvas" class="curve-canvas" width="220" height="220"></canvas>
    <div class="hint">點擊新增節點、拖曳調整，雙擊節點刪除。</div>
    <button id="resetCurveBtn" style="padding:4px;font-size:.74rem">重設當前曲線</button>
  </div>
  `)
 ]},

 {title:'解構與對稱',rows:[
  G([
    S('shatter','超感解構重組',0,100,0,'',1),
    H('<div class="two"><button id="seedBtn">🔀 隨機碎片種子</button><button id="lockSeedBtn">🔓 鎖定碎片種子</button></div>'),
    E('blendModeSelect','混合模式',[['normal','正常'],['difference','差異'],['multiply','色彩疊加'],['screen','濾色'],['overlay','覆蓋']])
  ]),
  G([
    E('symModeSelect','對稱格數',[['1','關閉'],['2','2格'],['4','4格'],['8','8格'],['16','16格']]),
    S('symAngle','對稱角度',0,360,0,'°',1),
    S('symCx','對稱中心 X',0,100,50,'%',1),S('symCy','對稱中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="symCenterBtn">🎯 對稱置中</button><button id="symPickBtn">📍 畫面點選</button></div>')
  ])]},

 {title:'萬花筒與空間幾何',rows:[
  G([S('kaleido','萬花筒鏡像',0,24,0,'格',1),S('kaleidoAngle','萬花筒角度',0,360,0,'°',1),
    S('kaleidoCx','萬花筒中心 X',0,100,50,'%',1),S('kaleidoCy','萬花筒中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="centerKaleidoBtn">🎯 鏡像置中</button><button id="kaleidoPickBtn">📍 畫面點選</button></div>')]),
  G([
    S('spherize','球面變形',-100,100,0,'',1),S('spherizeRadius','球面範圍',10,100,50,'%',1),
    S('spherizeCx','球面中心 X',0,100,50,'%',1),S('spherizeCy','球面中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="centerSpherizeBtn">🎯 球面置中</button><button id="spherizePickBtn">📍 畫面點選</button></div>')
  ]),
  G([S('displace','流體置換',0,100,0,'',1),S('displaceFreq','波浪頻率',1,100,20,'',1)])]},

 {title:'多維度扭曲',rows:[
  G([
    E('distortTypeSelect','扭曲類型',[['wave','正弦波浪'],['spiral','螺旋漩渦'],['ripple','數學波紋']]),
    S('distort','扭曲強度',0,100,0,'',1),S('distortAngle','扭曲角度',0,360,0,'°',1),
    S('distortCx','扭曲中心 X',0,100,50,'%',1),S('distortCy','扭曲中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="centerDistortBtn">🎯 扭曲置中</button><button id="distortPickBtn">📍 畫面點選</button></div>')
  ])]},

 {title:'色彩調光與智慧吸色抽色',rows:[
  S('hue','色相偏移',0,360,0,'°',1),
  S('vibrance','自然飽和度 (Vibrance)',-100,100,0,'',1),
  S('sat','總飽和度 (Saturation)',-100,100,0,'',1),
  S('contrast','對比度',-100,100,0,'',1),S('invert','負片強度',0,100,0,'%',1),
  G([
    S('colorIso','單色隔離抽色',0,100,0,'%',1),S('colorIsoHue','目標色相',0,360,0,'°',1),S('colorIsoWidth','抽色寬度',5,90,30,'°',1),
    B('colorPickBtn','📍 吸取畫面色彩')
  ])]},

 {title:'光暈與波形調變',rows:[
  G([
    S('bloom','光暈發光抽取',0,100,0,'%',1),S('bloomThresh','高光門檻',50,100,80,'%',1),S('bloomHue','光暈色相',0,360,0,'°',1)
  ]),
  G([
    S('sigWave','波形訊號調變',0,100,0,'%',1),S('sigFreq','波形頻率',1,100,20,'',1),S('sigAngle','訊號方向',0,360,0,'°',1),E('sigType','波形種類',[['sine','正弦波'],['square','方波'],['triangle','三角波']])
  ])]},

 {title:'模糊與質感',rows:[
  G([
    S('radialBlur','放射模糊',0,50,0,'',1),S('radialCx','放射中心 X',0,100,50,'%',1),S('radialCy','放射中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="centerRadialBtn">🎯 放射置中</button><button id="radialPickBtn">📍 畫面點選</button></div>')
  ]),
  G([S('motionBlur','動態模糊',0,50,0,'',1),S('motionAngle','模糊角度',0,360,0,'°',1)]),
  G([S('chroma','RGB 色偏',0,50,0,'',1),S('chromaAngle','色偏角度',0,360,0,'°',1)]),
  S('mosaic','馬賽克',0,50,0,'',1),
  G([
    E('halftoneModeSelect','網點模式',[['color','彩色'],['gray','黑白灰階']]),
    S('halftoneHue','網點色相',0,360,0,'°',1),
    S('halftone','網點密度',0,50,0,'',1),S('halftoneOpacity','網點不透明度',0,100,100,'%',1)
  ]),
  G([S('glow','柔焦光暈',0,50,0,'',1),S('glowHue','光暈色彩',0,360,0,'°',1)]),
  S('noise','底片顆粒',0,100,10,'',1)]},

 {title:'數位故障與字元點陣重組',rows:[
  G([S('vhs','VHS 雜訊',0,100,0,'',1),S('vhsFreq','VHS 帶狀頻率',1,100,30,'',1)]),
  G([
    S('ascii','彩色網屏強度',0,100,0,'%',1),
    E('asciiShapeSelect','網點形狀',[['circle','● 圓形'],['square','■ 方形'],['diamond','◆ 菱形'],['triangle','▲ 三角形'],['hexagon','⬢ 六邊形'],['cross','✚ 十字'],['star','★ 星形'],['heart','♥ 愛心'],['ring','◎ 圓環'],['line','▬ 線條網屏'],['char','Ａ 自訂字元 (中英文/符號)']]),
    S('asciiSize','網點大小 (網格間距)',2,30,6,'px',1),
    S('asciiContrast','階調增益 (網點反差)',0,100,50,'%',1),
    S('asciiMin','最小網點 (保留高光)',0,50,0,'%',1),
    S('asciiAngle','網屏角度偏移',0,90,0,'°',1),
    E('asciiModeSelect','色彩模式',[['cmyk','CMYK 全彩 (PS 彩色網屏)'],['rgb','RGB 三色網屏'],['duo','雙色 (色相＋黑)'],['hue','單色相'],['mono','黑白網點'],['color','原色取樣']]),
    S('asciiHue','網點色相 (雙色/單色相)',0,360,240,'°',1),
    H('<div class="row" id="asciiTextRow"><label>自訂字元</label><input type="text" id="asciiCustomText" value="a" placeholder="輸入中英文字或符號"></div>')
  ]),
  G([S('jpegGlit','JPG 區塊破塊',0,100,0,'',1),S('jpegBlockSize','區塊尺寸',4,64,16,'px',1)]),
  S('slice','切片位移',0,100,0,'',1),
  G([S('pixelSort','像素排序',0,100,0,'',1),E('sortDirSelect','排序方向',[['h','水平'],['v','垂直']])]),
  G([
    S('echo','殘影重複',0,10,0,'',1),S('echoDist','殘影距離',0,100,30,'',1),S('echoAngle','殘影角度',0,360,0,'°',1),
    E('echoBlendSelect','殘影疊加模式',[['lighten','變亮 (Lighten)'],['screen','濾色 (Screen)'],['overlay','覆蓋 (Overlay)'],['multiply','色彩疊加 (Multiply)'],['difference','差異 (Difference)']])
  ])]},

 {title:'半調圖樣 (Halftone Pattern)',rows:[
  G([
    S('hp','半調圖樣強度',0,100,0,'%',1),
    E('hpTypeSelect','圖樣類型',[['dot','● 圓點'],['circle','◎ 同心圓'],['line','▬ 直線'],['wave','〰 波浪線'],['square','■ 方塊'],['diamond','◆ 菱形'],['hexagon','⬢ 六邊形'],['triangle','▲ 三角形'],['cross','✚ 十字'],['star','★ 星形'],['heart','♥ 愛心'],['char','Ａ 字元點陣']]),
    H('<div class="row" id="hpTextRow" style="display:none"><label>自訂字元</label><input type="text" id="hpCustomText" value="a" placeholder="輸入中英文字或符號"></div>'),
    S('hpSize','圖樣大小 (間距)',2,40,8,'px',1),
    S('hpContrast','階調增益 (反差)',0,100,50,'%',1),
    S('hpAngle','圖樣角度',0,180,45,'°',1),
    S('hpCx','同心圓中心 X',0,100,50,'%',1),S('hpCy','同心圓中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="hpCenterBtn">🎯 中心置中</button><button id="hpPickBtn">📍 畫面點選</button></div>'),
    E('hpColorSelect','上色方式',[['bw','黑點／白底'],['wb','白點／黑底'],['hue','色相點／白底'],['hue2','黑點／色相底'],['color','原色取樣／白底'],['colorK','原色取樣／黑底']]),
    S('hpHue','色相',0,360,200,'°',1)
  ])]},

 {title:'印藝與高級風格化',rows:[
  G([S('risograph','Risograph 印刷',0,100,0,'%',1),S('risoAngle','Risograph 錯位角',0,360,45,'°',1)]),
  S('thermal','熱成像色圖',0,100,0,'%',1),S('solarize','銀鹽金屬曝光',0,100,0,'%',1),
  G([S('contour','明度地形圖',0,100,0,'%',1),S('contourDensity','地形線密度',1,100,30,'',1),S('contourHue','地形線色相',0,360,0,'°',1)]),
  G([S('cmykInvert','CMYK 減色反轉',0,100,0,'%',1),E('cmykChanSelect','反轉通道',[['c','青 Cyan'],['m','品紅 Magenta'],['y','黃 Yellow']])]),
  G([S('gradBand','明度分區色塊',0,100,0,'%',1),S('gradBands','分區階數',2,10,4,'階',1)]),
  G([S('duo','雙色漸層映射',0,100,0,'%',1),S('duoHueA','暗部色相',0,360,230,'°',1),S('duoHueB','亮部色相',0,360,40,'°',1)]),
  S('posterize','色階分離',0,16,0,'',1),S('threshold','閾值黑白',0,100,0,'',1),S('edge','描邊偵測',0,100,0,'',1)]},

 {title:'極座標與拼貼',rows:[
  G([
    S('polar','極座標星球',0,100,0,'%',1),
    S('polarCx','星球中心 X',0,100,50,'%',1),S('polarCy','星球中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="centerPolarBtn">🎯 星球置中</button><button id="polarPickBtn">📍 畫面點選</button></div>')
  ]),
  G([
    S('fish','魚眼收縮',-100,100,0,'',1),
    S('fishCx','魚眼中心 X',0,100,50,'%',1),S('fishCy','魚眼中心 Y',0,100,50,'%',1),
    H('<div class="two"><button id="centerFishBtn">🎯 魚眼置中</button><button id="fishPickBtn">📍 畫面點選</button></div>')
  ]),
  G([S('tile','鏡像拼貼',1,8,1,'',1),E('tileModeSelect','拼貼模式',[['mirror','鏡像翻轉'],['repeat','重複']])])]},

 {title:'氛圍與紋理',rows:[
  S('vignette','暈邊暗角',0,100,0,'%',1),S('scan','CRT 掃描線',0,100,0,'',1),
  S('paper','紙張質感',0,100,0,'%',1),G([S('leak','漏光氛圍',0,100,0,'%',1),S('leakHue','漏光色相',0,360,20,'°',1)])]},

 {title:'✨ 創意風格 Creative FX',rows:[
  G([
    S('fluted','🫧 長虹玻璃折射',0,100,0,'%',1),
    S('flutedFreq','玻璃條紋數',6,80,26,'條',1),
    S('flutedAngle','玻璃角度',0,180,0,'°',1)
  ]),
  G([
    S('oilPaint','🎨 印象派油畫',0,100,0,'%',1),
    S('oilRadius','油畫筆觸粗細',2,10,4,'px',1)
  ]),
  G([
    S('melt','💧 流體液化熔解',0,100,0,'%',1),
    S('meltFreq','流束密度',5,80,24,'',1)
  ]),
  G([
    E('popGridSelect','🎭 普普風網格',[['1','關閉'],['2','2×2 安迪沃荷四格'],['3','3×3 普普九宮格']]),
    S('popSpread','網格色相跨度',20,180,90,'°',1)
  ]),
  S('crystal','水晶晶格化',0,100,0,'',1),
  G([S('stripe','條紋錯位',0,100,0,'',1),S('stripeCount','條紋數量',4,120,30,'',1)]),
  G([S('dither','拜耳抖色 (Dither)',0,100,0,'%',1),S('ditherSize','抖色像素',1,20,4,'px',1),S('ditherLevels','色階數',2,8,3,'階',1)]),
  G([S('neon','霓虹輪廓',0,100,0,'%',1),S('neonHue','霓虹色相',0,360,300,'°',1)]),
  S('emboss','浮雕立體',0,100,0,'%',1),
  G([S('led','LED 子像素螢幕',0,100,0,'%',1),S('ledSize','像素格大小',3,20,6,'px',1)]),
  G([S('tilt','移軸微縮模糊',0,100,0,'%',1),S('tiltPos','對焦位置',0,100,50,'%',1)])]},

 {title:'🆕 光影調色 & 質感 Pro',rows:[
  S('temp','色溫 (冷↔暖)',-100,100,0,'',1),S('tint','色調 (綠↔洋紅)',-100,100,0,'',1),
  S('halation','🎞 底片紅光暈 (Halation)',0,100,0,'%',1),
  S('fade','褪色底片',0,100,0,'%',1),
  G([S('splitAmt','分離色調強度',0,100,0,'%',1),S('splitShHue','陰影色相',0,360,220,'°',1),S('splitHiHue','高光色相',0,360,40,'°',1)]),
  S('sharpen','銳化 (Unsharp)',0,100,0,'%',1),S('gblur','高斯模糊',0,50,0,'',1),
  S('sketch','素描線稿',0,100,0,'',1)]},

 {title:'多重曝光',rows:[
  E('expoSrcSelect','疊加圖片',[['-1','無']]),S('expoMix','疊加強度',0,100,50,'%',1),
  E('expoBlendSelect','疊加模式',[['screen','濾色'],['normal','正常'],['multiply','色彩疊加'],['overlay','覆蓋'],['difference','差異'],['lighten','變亮']])]},

 {title:'📸 畫框排版與高解析匯出',rows:[
  G([
    H('<div class="st">📐 畫布比例、顯示模式與自由定位</div>'),
    E('canvasRatioSelect','畫布比例',[['original','原圖比例 (Original)'],['1:1','1 : 1 (IG 方圖)'],['4:5','4 : 5 (IG 直式貼文)'],['3:4','3 : 4 (IG 新版貼文)'],['9:16','9 : 16 (IG 限動 / Reels)'],['16:9','16 : 9 (寬銀幕)'],['4:3','4 : 3'],['5:4','5 : 4'],['3:2','3 : 2'],['2:3','2 : 3']]),
    E('fitModeSelect','顯示模式',[['contain','適應大小 (完整呈現)'],['cover','填滿 (滿版裁切)']]),
    S('frameImgScale','圖片縮放比例',25,250,100,'%',1),
    H('<div class="row chk-row"><label for="frameSnapCheck">🧲 自動吸附 (中心與四邊邊界)</label><input type="checkbox" id="frameSnapCheck" checked></div>'),
    H('<div class="row chk-row"><label for="frameGuideCheck">📏 常駐顯示對齊參考線</label><input type="checkbox" id="frameGuideCheck"></div>'),
    H('<div class="two"><button id="frameCenterBtn">🎯 一鍵置中</button><button id="frameFreeDragBtn">✋ 全螢幕拖動定位</button></div>'),
    H('<div class="hint">💡 開啟此分頁時，可直接用單指在畫布上自由拖動圖片位置（雙指仍可縮放檢視）；接近中心與四邊邊界時將自動顯示參考線並吸附。</div>')
  ]),
  G([
    H('<div class="st">🖼️ 邊界、圓角與五維立體陰影</div>'),
    S('frameSize','邊界寬度',0,25,0,'%',1),
    S('frameRadius','圓角程度',0,120,0,'px',1),
    S('frameShadow','陰影濃度',0,100,30,'%',1),
    S('shadowBlur','陰影模糊度',0,120,32,'px',1),
    S('shadowDist','陰影距離',0,100,12,'px',1),
    S('shadowAngle','陰影角度',0,360,90,'°',1),
    H('<div class="row"><label for="shadowColorPicker">陰影顏色</label><div class="color-row"><input type="color" id="shadowColorPicker" value="#000000"><span class="color-hex" id="shadowColorHex">#000000</span><button class="mini-btn" id="shadowColorResetBtn" title="重設純黑陰影">重設</button></div></div>')
  ]),
  G([
    H('<div class="st">🎨 畫布背景與自訂模糊背景圖</div>'),
    E('frameColorSelect','背景模式',[['white','純白 (#FFFFFF)'],['black','純黑 (#000000)'],['cream','米色 (#F3EDE1)'],['custom','🎨 自由取色'],['auto','✨ 自動偵測圖片主色'],['blur','🖼 模糊背景圖 (支援上傳背景)']]),
    H('<div class="row" id="bgCustomRow" style="display:none"><label for="bgColorPicker">自由取色</label><div class="color-row"><input type="color" id="bgColorPicker" value="#2a2a35"><span class="color-hex" id="bgColorHex">#2A2A35</span><button class="mini-btn picking-btn" id="bgPickCanvasBtn" title="點擊畫布吸取背景色">📍 吸色</button></div></div>'),
    S('bgBlur','背景模糊度',0,100,40,'%',1),
    H('<div class="two" id="bgUploadRow" style="display:none"><label class="btn" for="bgFileInput">🖼 上傳背景圖片</label><button id="clearBgImgBtn" style="display:none">✖ 改回原圖背景</button></div>'),
    H('<div class="hint" id="bgImgStatus" style="display:none">目前背景圖：使用當前作品自動延伸</div>')
  ]),
  G([
    H('<div class="st">🏷️ 海報色票條與簽名（選填）</div>'),
    E('paletteStripSelect','🎨 博物館色票條',[['off','關閉'],['on','開啟（自動擷取 5 主色）']]),
    H('<div class="row"><label>海報主標</label><input type="text" id="posterTitleInput" value="" placeholder="例：UNTITLED NO.01"></div>'),
    H('<div class="row"><label>副標／簽名</label><input type="text" id="posterSubInput" value="" placeholder="例：2026 · ART-EDITOR V13"></div>')
  ]),
  G([
    H('<div class="st">💾 高解析 IG 最佳化匯出</div>'),
    E('exportSizeSelect','輸出尺寸 preset',[['ig_post_opt','IG 高畫質最佳化 (寬 1440px 超採樣)'],['ig_1080','IG 標準畫質 (寬 1080px)'],['original','原圖基準尺寸 (Original)'],['5mp','5 MP (長邊 ~2560px)'],['10mp','10 MP (長邊 ~3648px)'],['15mp','15 MP (長邊 ~4472px)']],{np:1}),
    E('exportFormatSelect','輸出格式 (sRGB)',[['jpg_hq','JPG 最佳畫質 (IG 推薦 92~95%)'],['png','無損 PNG (適合 Jpegli 轉檔)']],{np:1}),
    S('exportQuality','JPG 壓縮品質',80,100,94,'%',1),
    E('antiBandingSelect','抗斷層微噪點抖動',[['auto','智慧開啟 (IG 模式防漸層色帶)'],['on','強制開啟 (8-bit Dithering)'],['off','關閉']],{np:1}),
    H('<div class="export-meta" id="exportInfoBadge">輸出規格：等待載入圖片 · sRGB</div>'),
    H('<div class="hint">💡 不論選擇何種畫布比例與輸出尺寸，皆完整套用上方設定的「填滿／適應大小」、自由拖曳位置、圓角、五維陰影與背景。</div>'),
    B('downloadBtn','💾 匯出最佳化圖片','pri')
  ])]}
];

/* 動態控制項註冊表（由 ui.js renderControls() 填充） */
export const SLIDERS=[];
export const SELECTS=[];
export const SUF={};
export const GROUP_SLIDERS=[];
export const GROUP_SELECTS=[];
export const SLIDER_DEF={};
