import { ArrowUpRight, Boxes, Camera, CheckCircle2, Database, FileJson2, Film, GitBranch, Layers3, Scan, Sparkles, Triangle } from 'lucide-react'
import { asset } from '../lib/asset'
import { SOURCE_LINKS } from '../lib/constants'
import { fmt } from '../lib/format'
import { navigate } from '../lib/hash'
import type { MediaData, ModelMeta, Stop } from '../types'

interface MakingPageProps {
  stops: Stop[]
  media: MediaData | null
  modelMeta: ModelMeta | null
}

const PIPELINE = [
  { step: '01', title: '收资料', tool: 'ingest', text: '把官方导览图、卫星底图与实景照片放进同一证据库：视频抽帧、高清图细节裁切、内容去重，全部登记来源。' },
  { step: '02', title: '立证据', tool: 'plan', text: '先把「已知」和「推测」分开：尺度基准、每一处胜迹的位置与做法、看得见的证据与估算，写进可校验的 plan.json。' },
  { step: '03', title: '造山河', tool: 'build', text: '在空场景里用 Blender Python 从零建模：512×512 真实 DEM 抬升为地形，1536×1536 卫星影像贴回山体；26 站建筑由参数化构件逐一搭起。' },
  { step: '04', title: '对参考', tool: 'review', text: '把渲染结果与参考图并排对照，检查轮廓、层级和可读性；发现问题就回到 build.py 迭代，而不是只改一张封面。' },
  { step: '05', title: '变应用', tool: 'export', text: '导出 GLB、manifest 与报告，接入 Three.js 场景：点击标记、自动巡游、海拔剖面与景点志共用同一份数据。' },
]

const IMPROVEMENTS = [
  { tag: 'renderEngine', title: 'EEVEE 纹理预览', text: 'Workbench 看不见贴图与灯光；新增 renderEngine 配置与 run 的 engine 参数，让山体卫星影像、金属屋顶与阴影都能进入预览。' },
  { tag: 'max_video_frames', title: '长视频按需抽帧', text: '六分钟的参考视频默认 12 帧容易漏掉细节；ingest 现在支持单次覆盖 1–60 帧，长视频也能抽到关键节点。' },
  { tag: 'lossless-json', title: '修掉 −0.0 的序列化陷阱', text: '地形视图的相机旋转值出现 −0.0，被 DSH 的 lossless JSON 校验拒绝；在取整路径中统一归一为 0.0，并加了回归测试。' },
  { tag: 'videoBackend', title: 'ffmpeg 优先的视频解码', text: '0.2.1 为视频摄取加入 ffmpeg 优先、OpenCV 回退与 ffprobe 元数据；对长参考视频的抽帧更稳、更快，也保留旧环境兼容。' },
  { tag: 'case-study', title: '从一次真实大型项目反哺插件', text: '泰山项目暴露出的纹理预览、长视频抽样与负零序列化等需求，都已回到 dsh-blender-anything 的工具、测试与文档里。' },
]

export function MakingPage({ stops, media, modelMeta }: MakingPageProps) {
  const models = modelMeta?.models || []
  const totals = models.reduce((sum, model) => ({
    triangles: sum.triangles + (model.triangles || 0),
    vertices: sum.vertices + (model.vertices || 0),
    objects: sum.objects + (model.objects || 0),
    materials: sum.materials + (model.materials || 0),
    bytes: sum.bytes + (model.bytes || 0),
    iterations: sum.iterations + (model.iterations || 0),
    evidence: sum.evidence + (model.evidence || 0),
    planParts: sum.planParts + (model.planParts || 0),
  }), { triangles: 0, vertices: 0, objects: 0, materials: 0, bytes: 0, iterations: 0, evidence: 0, planParts: 0 })
  const heroImage = media?.images?.find((image) => image.stopId === 'yuhuangding')?.file || media?.images?.[0]?.file || null

  return (
    <main className="making-page subpage">
      <header className="subpage-hero making-hero">
        {heroImage && <div className="making-hero__bg" style={{ backgroundImage: `url(${asset(heroImage)})` }} aria-hidden="true" />}
        <div className="subpage-hero__inner">
          <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />MAKING OF A DIGITAL MOUNTAIN</p>
          <h1>模型档案<span>· 从高程到山河</span></h1>
          <p className="subpage-hero__lede">不是把一张照片贴进网页，而是从真实高程、卫星影像和史料出发，在 Blender 里把泰山重新搭一遍。这里记录它如何被造出来，也记录 dsh-blender-anything 在实战里长出的新能力。</p>
          <div className="atlas-hero__meta"><span><Boxes size={14} /> {models.length || 2} 组 GLB 模型</span><span><Triangle size={14} /> 约 {fmt(Math.round(totals.triangles / 1000))}k 三角面</span><span><Database size={14} /> 真实 DEM + 卫星影像</span></div>
        </div>
      </header>

      <section className="making-numbers" aria-label="模型关键数据">
        <div className="making-numbers__grid">
          <div><span>三角面</span><strong>{fmt(totals.triangles)}</strong><small>TRIANGLES</small></div>
          <div><span>顶点</span><strong>{fmt(totals.vertices)}</strong><small>VERTICES</small></div>
          <div><span>模型对象</span><strong>{fmt(totals.objects)}</strong><small>OBJECTS</small></div>
          <div><span>依据与推断</span><strong>{fmt(totals.evidence)}</strong><small>EVIDENCE ITEMS</small></div>
          <div><span>模型体量</span><strong>{totals.bytes ? (totals.bytes / 1024 / 1024).toFixed(1) : '—'}<em> MB</em></strong><small>GLB · TEXTURE INCLUDED</small></div>
          <div><span>规划部件</span><strong>{fmt(totals.planParts)}</strong><small>PLAN PARTS</small></div>
        </div>
      </section>

      <section className="making-pipeline">
        <div className="making-section-head"><p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />THE WORKFLOW</p><h2>一条从证据到山河的流水线</h2><p>每一步都有可检查的中间产物：reference.json → plan.json → scene.blend → renders/ → deliverables/。</p></div>
        <ol className="pipeline">
          {PIPELINE.map((item) => (
            <li key={item.step} className="pipeline__step">
              <span className="pipeline__step-no">{item.step}</span>
              <span className="pipeline__tool">blender_anything_{item.tool}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="making-models">
        <div className="making-section-head"><p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />THE MODELS</p><h2>两组模型，一座数字泰山</h2></div>
        <div className="model-cards">
          {models.map((model, index) => (
            <article key={model.id} className="model-card">
              <div className="model-card__visual">
                <img src={asset(index === 0 ? 'models/panorama-review.jpg' : 'models/route-review.jpg')} alt={model.title} loading="lazy" onError={(event) => { (event.target as HTMLImageElement).style.display = 'none' }} />
                <span className="model-card__tag">{index === 0 ? 'PANORAMA' : 'ROUTE DIORAMA'}</span>
              </div>
              <div className="model-card__body">
                <p className="eyebrow eyebrow--gold">{model.id}</p>
                <h3>{model.title}</h3>
                <p>{model.description}</p>
                <div className="model-card__stats">
                  <span><Triangle size={13} /> {fmt(model.triangles || 0)} 面</span>
                  <span><Layers3 size={13} /> {fmt(model.objects || 0)} 对象</span>
                  <span><FileJson2 size={13} /> {(model.bytes || 0) / 1024 / 1024 > 0 ? ((model.bytes || 0) / 1024 / 1024).toFixed(1) + ' MB' : '—'}</span>
                  {model.iterations ? <span><Scan size={13} /> {model.iterations} 轮迭代</span> : null}
                </div>
                <div className="model-card__actions">
                  <button className="btn btn--ink" onClick={() => navigate(index === 0 ? '/home' : '/route')}>{index === 0 ? '看全景' : '走御道'} <ArrowUpRight size={15} /></button>
                  <a className="btn btn--ghost" href={asset(model.file)} download>下载 GLB <Boxes size={14} /></a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="making-craft">
        <div className="making-craft__text">
          <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />HOW IT IS BUILT</p>
          <h2>山是真的，<br />建筑是「读」出来的。</h2>
          <p>全景地形使用 SRTM 高程（约 46 m 栅格）与 Esri World Imagery 卫星影像（约 15 m 像素），按经纬度与海拔一一对应。玉皇顶一带的 DEM 最高点约 1521 m，与通行海拔 1532.7 m 的差异来自 30 m 级 DEM 的平滑效应——我们在展示中保留了资料海拔，而不假装 DEM 是测绘图。</p>
          <p>红门御道的 26 站建筑没有测绘级图纸可依。我们用公开照片、官方导览图、地方志记载与类型学常识，把每座牌坊、殿宇、桥亭、石刻做成可辨识的数字沙盘意象：位置与海拔取自可查坐标，建筑尺度为可读性放大。它适合认识泰山，不可用于施工、导航或测量。</p>
          <div className="making-craft__chips"><span>512 × 512 DEM 栅格</span><span>1536 × 1536 卫星贴图</span><span>26 站 · 4 章</span><span>{stops.length} 条景点档案</span><span>{media?.images?.length || 39} 张实景图</span></div>
        </div>
        <div className="making-craft__visual">
          <div className="making-craft__frame"><img src={asset('models/panorama-review.jpg')} alt="泰山全景 DEM 模型预览" loading="lazy" onError={(event) => { (event.target as HTMLImageElement).style.display = 'none' }} /><span>全景 · 卫星影像贴图的 DEM 山体</span></div>
          <div className="making-craft__frame"><img src={asset('models/route-review.jpg')} alt="红门御道三维沙盘预览" loading="lazy" onError={(event) => { (event.target as HTMLImageElement).style.display = 'none' }} /><span>御道 · 二十六站数字长卷沙盘</span></div>
        </div>
      </section>

      <section className="making-plugin">
        <div className="making-section-head"><p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />PLUGIN GROWTH</p><h2>插件在实战里长出了什么</h2><p>真正的改进来自制作现场的卡点。以下能力已回写到 <a href={SOURCE_LINKS.pluginRepo} target="_blank" rel="noreferrer">dsh-blender-anything</a>，并补充了测试与文档。</p></div>
        <div className="improvement-grid">
          {IMPROVEMENTS.map((item) => (
            <article key={item.tag} className="improvement-card">
              <span className="improvement-card__tag">{item.tag}</span><h3>{item.title}</h3><p>{item.text}</p>
            </article>
          ))}
        </div>
        <div className="making-plugin__foot"><GitBranch size={17} /><span>dsh-blender-anything · v0.2.1 · MIT License</span><a href={SOURCE_LINKS.pluginRepo} target="_blank" rel="noreferrer">查看源码与发布 <ArrowUpRight size={14} /></a><a href={`${SOURCE_LINKS.pluginRepo}/blob/main/CHANGELOG.md`} target="_blank" rel="noreferrer">CHANGELOG <ArrowUpRight size={14} /></a></div>
      </section>

      <section className="making-verify">
        <div className="making-section-head"><p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />VERIFY &amp; SOURCES</p><h2>把话说小一点，把证据留多一点</h2></div>
        <div className="making-verify__grid">
          <div><CheckCircle2 size={20} /><h3>可复现的构建</h3><p>两组模型的 build.py、plan.json、渲染报告与 GLB 都保存在仓库 <code>models/projects/</code>，可从空场景重跑。</p></div>
          <div><CheckCircle2 size={20} /><h3>可追溯的图文</h3><p>景点介绍、照片、视频逐项标注来源；资料冲突在 <a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/SOURCES.md`} target="_blank" rel="noreferrer">SOURCES.md</a> 中说明。</p></div>
          <div><CheckCircle2 size={20} /><h3>明确的边界</h3><p>非官方应用；非测绘、非导航产品；第三方影像版权归原作者所有。完整说明见 <a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/CREDITS.md`} target="_blank" rel="noreferrer">CREDITS.md</a>。</p></div>
        </div>
      </section>

      <section className="making-cta">
        <Film size={28} strokeWidth={1.3} /><div><h2>看过模型，再去山里走一走。</h2><p>从岱庙出发，沿红门御道，一站一站走到玉皇顶。</p></div><button className="btn btn--gold" onClick={() => navigate('/route?stop=daimiao')}>开始登山 <ArrowUpRight size={17} /></button>
      </section>
    </main>
  )
}