import './styles.css'
import { OpenWorldApp, HAS_E2E_ADAPTER } from './game/app'
import { initPwa } from './pwa/register'

/**
 * W35 (revised after user feedback): the legacy site keeps its own HikePage at 4174/#/hike.
 * The openworld homepage only LINKS OUT to the legacy site (new window):
 *   键盘徒步 → http://127.0.0.1:4174/#/hike   ·   回官网 → http://127.0.0.1:4174/
 * openworld's own #/hike remains reachable by direct URL only — never linked from this UI.
 */
const LEGACY_SITE_URL = 'http://127.0.0.1:4174/'
const LEGACY_HIKE_URL = 'http://127.0.0.1:4174/#/hike'

document.getElementById('app')!.innerHTML = `
  <main id="stage" aria-label="数游泰山 · 泰山御道">
    <canvas id="view" tabindex="0" aria-label="泰山御道三维山水"></canvas>

    <section id="load-layer" class="layer">
      <div class="load-card">
        <div class="eyebrow">数游泰山 · 泰山御道</div>
        <h1>岱宗夫如何</h1>
        <p class="load-sub">齐鲁青未了</p>
        <p id="load-phase">正在入山…</p>
        <div class="load-bar"><div id="load-bar-inner"></div></div>
        <div class="load-row"><span id="load-detail"></span><span id="load-percent">0%</span></div>
        <p class="load-foot">一日登顶 · 岱庙 → 日观峰 · 26 站</p>
      </div>
    </section>

    <section id="start-layer" class="layer is-hidden">
      <div class="start-shell">
        <header class="start-brand">
          <span class="brand-seal" aria-hidden="true">数游</span>
          <strong>数游泰山</strong>
          <span class="brand-rule" aria-hidden="true"></span>
          <span class="brand-sub">泰山御道 · 一日登顶</span>
        </header>
        <div class="start-grid">
          <div class="start-card">
            <div class="eyebrow">五岳独尊 · 岱宗</div>
            <h1><span>岱宗夫如何？</span><span class="h1-gold">齐鲁青未了。</span></h1>
            <div id="start-zone-chip" class="start-zone-chip"></div>
            <p class="lead" id="start-lead">自岱庙坊前启程，向北 48 m，便是正阳门。过岱庙，经红门、中天门、十八盘、南天门，直抵玉皇顶与日观峰。26 站，一程山水，一程故事。</p>
            <div class="start-chips" id="start-chips"><span>岱庙 → 日观峰</span><span>26 站</span><span>全程 9.9 km</span><span>海拔 154 → 1534 m</span></div>
            <div class="start-actions">
              <button id="start-btn" class="primary-btn" type="button"><span>启程</span> · 走进正阳门</button>
              <p class="start-note" id="start-load-note">山门已启 · 静候君来</p>
            </div>
            <div class="start-links">
              <a id="quality-switch" class="quiet-link" href="?quality=standard">切换画境</a>
              <a id="merged-preview-link" class="quiet-link" href="?merged=1" title="W46 大静态融合世界预览（全 66 cell merged chunk）">融合世界预览</a>
              <a id="hike-link" class="quiet-link external-entry" href="${LEGACY_HIKE_URL}" target="_blank" rel="noopener noreferrer" title="在新窗口打开旧站原生徒步（4174/#/hike）">键盘徒步 ↗</a>
              <a id="official-site-link" class="quiet-link external-entry" href="${LEGACY_SITE_URL}" target="_blank" rel="noopener noreferrer" title="在新窗口打开数游泰山旧站首页">回官网 ↗</a>
            </div>
            <p class="start-note" id="quality-line">画境 · 标准</p>
            <p class="start-note dim" id="quality-note"></p>
            <p class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 行走　<kbd>Shift</kbd> 疾行　<kbd>Space</kbd> 跃起　<kbd>鼠标</kbd> 环顾　<kbd>V</kbd> 视角　<kbd>U</kbd> 听山　<kbd>M</kbd> 地图　<kbd>P</kbd> 留影　<kbd>Esc</kbd> 暂歇</p>
          </div>
          <aside class="start-aside" aria-label="山行四章">
            <div class="aside-eyebrow">山行四章</div>
            <ol class="chapter-list">
              <li><span class="ch-no">壹</span><div><strong>山麓晨钟</strong><small>岱庙 · 岱宗坊 · 红门</small></div></li>
              <li><span class="ch-no">贰</span><div><strong>红门松石</strong><small>红门宫 · 万仙楼 · 斗母宫</small></div></li>
              <li><span class="ch-no">叁</span><div><strong>云梯天险</strong><small>中天门 · 十八盘 · 南天门</small></div></li>
              <li><span class="ch-no">肆</span><div><strong>岱顶日出</strong><small>玉皇顶 · 日观峰</small></div></li>
            </ol>
            <blockquote class="aside-quote">会当凌绝顶，<br/>一览众山小。</blockquote>
            <cite class="aside-cite">杜甫《望岳》</cite>
          </aside>
        </div>
        <div class="zone-switch" hidden aria-label="御道路线入口"><span>路线</span><a id="zone-link-street" href="?zone=street">红门街</a><a id="zone-link-stairs" href="?zone=stairs">十八盘</a></div>
      </div>
    </section>

    <div id="hud-root" class="is-hidden" aria-live="off">
      <header class="hud-top">
        <div class="brand-pill"><strong>数游泰山</strong><span class="brand-rule" aria-hidden="true"></span><span class="brand-sub">泰山御道 · 一日登顶</span></div>
        <div id="hud-compass" class="compass">北 · 0°</div>
        <div class="top-actions">
          <span id="backend-badge" class="backend-badge">标准画境</span>
          <button id="fullscreen-btn" class="hud-btn">全屏</button>
          <button id="reset-btn" class="hud-btn">回起点</button>
        </div>
      </header>
      <div id="crosshair" aria-hidden="true"></div>
      <div class="hud-bottom">
        <section class="hud-zone">
          <div class="eyebrow" id="hud-eyebrow">数游泰山 · 泰山御道</div>
          <h2 id="hud-zone">岱庙 · 一日登顶</h2>
          <p id="hud-hint">点击「启程」入山</p>
        </section>
        <section class="hud-readout" aria-label="山行仪表">
          <div><span>御道里程</span><b id="hud-s">—</b></div>
          <div><span>步速</span><b id="hud-speed">—</b></div>
          <div><span>距中轴</span><b id="hud-lateral">—</b></div>
          <div><span>步履 · 扶起</span><b><span id="hud-state">—</span> · <span id="hud-respawns">0</span></b></div>
        </section>
      </div>
      <section class="perf-panel" aria-label="山行数据">
        <div class="perf-title">山行数据 <span>F3 开合</span></div>
        <div><span>足下坐标</span><b id="hud-pos">—</b></div>
        <div><span>帧率</span><b id="hud-fps">—</b></div>
        <div><span>画境</span><b id="hud-quality">—</b></div>
        <div><span>山景段</span><b id="hud-cell">—</b></div>
        <div><span>时序</span><b id="hud-tick">—</b></div>
      </section>
      <div id="resume-tip" class="resume-tip is-hidden" role="button" tabindex="0">轻点画面，继续前行 <span>鼠标带你环顾山色</span></div>
    </div>

    <div id="toast" role="status"></div>
    <section id="fatal-layer" class="layer fatal is-hidden">
      <div class="load-card">
        <div class="eyebrow">数游泰山</div>
        <h1>山景未能呈现</h1>
        <p id="fatal-message"></p>
        <p class="load-foot">请使用最新版 Chrome / Edge 桌面浏览器，或刷新页面再试一次。</p>
      </div>
    </section>
  </main>
`

/** CUI-03: show a boot-time crash on the fatal layer instead of a stuck 「正在入山…」. */
function showBootFailure(error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error)
  document.getElementById('load-layer')?.classList.add('is-hidden')
  document.getElementById('fatal-layer')?.classList.remove('is-hidden')
  const message = document.getElementById('fatal-message')
  if (message) message.textContent = '启动失败：' + detail + '。请确认浏览器允许本站使用本地存储，然后刷新页面重试。'
  console.error('[openworld] boot failed', error)
}

let app: OpenWorldApp | null = null
try {
  app = new OpenWorldApp()
} catch (error) {
  showBootFailure(error)
}

if (app) {
  const readyApp = app
  void readyApp.init().catch((error) => console.error('[openworld] boot failed', error))
  // Test adapter only; release builds get no window globals.
  if (HAS_E2E_ADAPTER) (window as unknown as { __openworldApp?: OpenWorldApp }).__openworldApp = readyApp
}

// F PWA (task-85): production-only manifest/SW registration, offline banner, update toast,
// offline chapters. No-op in dev and vite --mode e2e builds (existing e2e matrix untouched).
void initPwa()
