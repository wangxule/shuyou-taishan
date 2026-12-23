import './styles.css'
import { OpenWorldApp, HAS_E2E_ADAPTER } from './game/app'

document.getElementById('app')!.innerHTML = `
  <main id="stage" aria-label="数游泰山 Web-first 开放世界验证场">
    <canvas id="view" tabindex="0" aria-label="第一人称泰山古街三维场景"></canvas>

    <section id="load-layer" class="layer">
      <div class="load-card">
        <div class="eyebrow">SHUYOU TAISHAN · WEB-FIRST P0</div>
        <h1>走进泰山</h1>
        <p id="load-phase">初始化…</p>
        <div class="load-bar"><div id="load-bar-inner"></div></div>
        <div class="load-row"><span id="load-detail"></span><span id="load-percent">0%</span></div>
        <p class="load-foot">独立验证场景 · 红门街 244.9 m · Babylon.js 9 + Havok</p>
      </div>
    </section>

    <section id="start-layer" class="layer is-hidden">
      <div class="start-card">
        <div class="eyebrow">SHUYOU TAISHAN · WEB-FIRST P0</div>
        <h1>泰山，<span>走进去。</span></h1>
        <p class="lead" id="start-lead">关帝庙 → 红门宫古街 · 第一人称 · 固定 60 Hz 物理<br/>这是新 Web 内核的可走验证场：先证明手感、碰撞与加载，再长成一座世界。</p>
        <div class="start-chips"><span id="start-zone-chip">红门街 · 244.9 m</span><span>WASD / Shift / Space</span><span>鼠标锁定环视</span><span>自动质量</span></div>
        <div class="zone-switch" aria-label="切换 P0 验证区"><span>验证区</span><a id="zone-link-street" href="?zone=street">红门街</a><a id="zone-link-stairs" href="?zone=stairs">十八盘</a></div>
        <button id="start-btn" class="primary-btn"><span>▶</span> 开始行走</button>
        <p class="start-note" id="quality-line">检测渲染能力…</p>
        <p class="start-note dim" id="quality-note"></p>
        <p class="start-note" id="start-load-note"></p>
        <a id="quality-switch" class="quiet-link" href="?quality=standard">切到 WebGL2 标准档</a>
        <p class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 走　<kbd>Shift</kbd> 跑　<kbd>Space</kbd> 跳　<kbd>鼠标</kbd> 看　<kbd>F</kbd> 全屏　<kbd>R</kbd> 回起点　<kbd>Tab</kbd> 隐藏 HUD</p>
      </div>
    </section>

    <div id="hud-root" class="is-hidden" aria-live="off">
      <header class="hud-top">
        <div class="brand-pill"><strong>数游泰山</strong><span>WEB-FIRST P0</span></div>
        <div id="hud-compass" class="compass">北 · 0°</div>
        <div class="top-actions">
          <span id="backend-badge" class="backend-badge">WEBGL2</span>
          <button id="fullscreen-btn" class="hud-btn">全屏 F</button>
          <button id="reset-btn" class="hud-btn">回起点 R</button>
        </div>
      </header>
      <div id="crosshair" aria-hidden="true"></div>
      <div class="hud-bottom">
        <section class="hud-zone">
          <div class="eyebrow" id="hud-eyebrow">RED GATE STREET · 1654 → 1897</div>
          <h2 id="hud-zone">关帝庙—红门宫古街</h2>
          <p id="hud-hint">点击「开始行走」进入</p>
        </section>
        <section class="hud-readout" aria-label="状态">
          <div><span>里程 s</span><b id="hud-s">—</b></div>
          <div><span>速度</span><b id="hud-speed">—</b></div>
          <div><span>横向偏移</span><b id="hud-lateral">—</b></div>
          <div><span>着地 / 重生</span><b><span id="hud-state">—</span> · <span id="hud-respawns">0</span></b></div>
        </section>
      </div>
      <section class="perf-panel" aria-label="P0 调试数据">
        <div class="perf-title">P0 · 可走性验证</div>
        <div><span>坐标 x,y,z</span><b id="hud-pos">—</b></div>
        <div><span>帧率</span><b id="hud-fps">—</b></div>
        <div><span>渲染档</span><b id="hud-quality">—</b></div>
        <div><span>流式 cell</span><b id="hud-cell">—</b></div>
        <div><span>固定 tick</span><b id="hud-tick">—</b></div>
      </section>
      <div id="resume-tip" class="resume-tip is-hidden" role="button" tabindex="0">点击画面继续行走 <span>鼠标环视需要 Pointer Lock</span></div>
    </div>

    <div id="toast" role="status"></div>
    <section id="fatal-layer" class="layer fatal is-hidden">
      <div class="load-card">
        <div class="eyebrow">P0 · BOOT ERROR</div>
        <h1>场景未能启动</h1>
        <p id="fatal-message"></p>
        <p class="load-foot">请打开开发者工具查看 console；或使用最新版 Chrome / Edge 桌面浏览器。</p>
      </div>
    </section>
  </main>
`

const app = new OpenWorldApp()
void app.init().catch((error) => console.error('[openworld] boot failed', error))

// Test adapter only; release builds get no window globals.
if (HAS_E2E_ADAPTER) (window as unknown as { __openworldApp?: OpenWorldApp }).__openworldApp = app
