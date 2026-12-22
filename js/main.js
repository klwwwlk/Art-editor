import { renderControls, initUI, loadUI } from './ui.js?v=13.0.0';
import { initPipeline } from './pipeline.js?v=13.0.0';
import { initViewport } from './viewport.js?v=13.0.0';
import { initMasking } from './masking.js?v=13.0.0';
import { initStorage, refreshPresetSelect, syncEmptyUI } from './storage.js?v=13.0.0';
import { initExport } from './export.js?v=13.0.0';

/* ========== 應用程式入口 (Art-editor v13)：依嚴格順序完成初始化 ========== */
// 1. 先動態渲染 GROUPS → #controls 並填充 SLIDERS/SELECTS/SUF/GROUP_*/SLIDER_DEF
renderControls();

// 2. 綁定各模組事件監聽器
initUI();
initPipeline();
initViewport();
initMasking();
initStorage();
initExport();

// 3. 載入已儲存預設、同步初始 UI 與空狀態引導
refreshPresetSelect();
syncEmptyUI();
loadUI();
