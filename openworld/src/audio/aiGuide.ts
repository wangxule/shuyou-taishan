/**
 * aiGuide — Taishan guide knowledge + offline QA + optional AI chat endpoint (task-111).
 *
 * Two layers:
 *   1. OFFLINE (always available): lightweight Chinese bigram retrieval over the
 *      26 station narrations / anecdotes / 55 station Q&A / 12 global FAQ
 *      (public/audio/guide.json, source world-src/audio/taishan-guide.json).
 *      No network needed; returns an answer + matched source + confidence.
 *   2. AI (opt-in): an OpenAI-compatible chat-completions endpoint configured
 *      by the visitor (endpoint / model / apiKey, persisted in localStorage
 *      under 'shuyou-ts.ai-guide.v1'). The prompt is grounded on the same guide
 *      content. If the endpoint is missing, disabled, times out or fails, the
 *      offline answer is returned (with 'error' set) — never a dead end.
 *
 * Pure except for localStorage + fetch; unit-testable with injected storage/fetch.
 * Note: the API key is kept in this browser's localStorage and sent directly to
 * the endpoint configured by the user; there is no project-run proxy in this
 * build. Documented in docs/plans/PANORAMA-AUDIO.md §6.
 */

import type { AudioStorage } from './audioBus.ts'

// ---------------------------------------------------------------------------
// guide data types (public/audio/guide.json)
// ---------------------------------------------------------------------------

export interface GuideCue {
  startMs: number
  endMs: number
  text: string
}

export interface GuideQaPair {
  q: string
  a: string
  keywords?: string[]
}

export interface GuideStation {
  id: string
  name: string
  title: string
  s: number
  narration: string
  anecdotes: string[]
  qa: GuideQaPair[]
  keywords: string[]
  sourceRefs?: string[]
  audio?: string
  durationSec?: number
  cues?: GuideCue[]
  /** Audio-v2 auto-guide: world x/z anchor from route-stations.json (station point). */
  x?: number
  z?: number
  /** Audio-v2 auto-guide: enter radius in metres (default 30). */
  triggerRadiusM?: number
  /** Audio-v4: poems linked to this station (ids into guide.poems). */
  poemIds?: string[]
}

/** Audio-v2: a named stele / building / tree / view inside a station (auto-guide POI). */
export interface GuidePoi {
  id: string
  name: string
  /** 建筑 | 碑刻 | 古树 | 泉瀑 | 山石 | 门坊 | 观景 */
  kind: string
  title: string
  stationId?: string
  /** World x/z trigger centre (design-level: legacyViews lookAt). */
  x: number
  z: number
  radiusM?: number
  narration: string
  keywords?: string[]
  sourceRefs?: string[]
  audio?: string
  durationSec?: number
  cues?: GuideCue[]
}

/** Audio-v4: a site-linked poem / classic quote displayed in the 听山 panel. */
export interface GuidePoem {
  id: string
  stationId: string
  title: string
  author: string
  dynasty: string
  text: string
  note?: string
  sourceRefs?: string[]
}

/** Audio-v4: one chapter of the 帝王封禅 history series (playable narration). */
export interface GuideHistory {
  id: string
  order: number
  name: string
  title: string
  era: string
  text: string
  sourceRefs?: string[]
  audio?: string
  durationSec?: number
  cues?: GuideCue[]
}

/** Audio-v2 auto-guide tuning stored in guide.json (all fields optional). */
export interface AutoGuideDataSettings {
  stationRadiusM?: number
  hysteresisM?: number
  queueMax?: number
  cooldownMs?: number
}

export interface TaishanGuide {
  schemaVersion: string
  title?: string
  voice?: string
  designLevel?: boolean
  stations: GuideStation[]
  pois?: GuidePoi[]
  poems?: GuidePoem[]
  history?: GuideHistory[]
  autoGuide?: AutoGuideDataSettings
  faq: GuideQaPair[]
  sources?: Record<string, { title: string; url: string }>
}

// ---------------------------------------------------------------------------
// AI config (localStorage: shuyou-ts.ai-guide.v1)
// ---------------------------------------------------------------------------

export const AI_GUIDE_STORAGE_KEY = 'shuyou-ts.ai-guide.v1'

export interface AiGuideConfig {
  schemaVersion: 1
  enabled: boolean
  /** OpenAI-compatible base URL or full .../chat/completions URL. '' = offline only. */
  endpoint: string
  model: string
  apiKey: string
  timeoutMs: number
  temperature: number
}

export const DEFAULT_AI_GUIDE_CONFIG: Readonly<AiGuideConfig> = Object.freeze({
  schemaVersion: 1,
  enabled: true,
  endpoint: '',
  model: 'gpt-4o-mini',
  apiKey: '',
  timeoutMs: 15000,
  temperature: 0.6,
})

export function sanitizeAiGuideConfig(input: unknown): AiGuideConfig {
  const raw = input !== null && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const endpointRaw = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : ''
  const endpoint = /^https?:\/\//i.test(endpointRaw) ? endpointRaw.slice(0, 500) : ''
  const modelRaw = typeof raw.model === 'string' ? raw.model.trim() : ''
  const model = modelRaw ? modelRaw.slice(0, 120) : DEFAULT_AI_GUIDE_CONFIG.model
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 500) : ''
  const timeoutRaw = typeof raw.timeoutMs === 'number' && Number.isFinite(raw.timeoutMs) ? raw.timeoutMs : DEFAULT_AI_GUIDE_CONFIG.timeoutMs
  const temperatureRaw = typeof raw.temperature === 'number' && Number.isFinite(raw.temperature) ? raw.temperature : DEFAULT_AI_GUIDE_CONFIG.temperature
  return {
    schemaVersion: 1,
    enabled: raw.enabled !== false,
    endpoint,
    model,
    apiKey,
    timeoutMs: Math.max(2000, Math.min(60000, Math.round(timeoutRaw))),
    temperature: Math.max(0, Math.min(1.5, temperatureRaw)),
  }
}

export function loadAiGuideConfig(storage: AudioStorage | null | undefined): AiGuideConfig {
  if (!storage) return { ...DEFAULT_AI_GUIDE_CONFIG }
  try {
    const raw = storage.getItem(AI_GUIDE_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_AI_GUIDE_CONFIG }
    return sanitizeAiGuideConfig(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_AI_GUIDE_CONFIG }
  }
}

export function saveAiGuideConfig(
  storage: AudioStorage | null | undefined,
  config: AiGuideConfig,
): AiGuideConfig {
  const clean = sanitizeAiGuideConfig(config)
  if (storage) {
    try { storage.setItem(AI_GUIDE_STORAGE_KEY, JSON.stringify(clean)) } catch { /* quota / private mode */ }
  }
  return clean
}

export function isAiGuideConfigured(config: AiGuideConfig | null | undefined): boolean {
  return !!config && config.enabled && /^https?:\/\//i.test(config.endpoint)
}

export function chatCompletionsUrl(endpoint: string): string {
  const trimmed = endpoint.trim().replace(/\/+$/, '')
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed
  return trimmed + '/chat/completions'
}

// ---------------------------------------------------------------------------
// offline retrieval
// ---------------------------------------------------------------------------

export interface OfflineGuideAnswer {
  ok: boolean
  mode: 'offline'
  kind: 'qa' | 'faq' | 'station' | 'fallback'
  text: string
  stationId: string | null
  stationName: string | null
  matchedQuestion: string | null
  confidence: number
  suggestions: string[]
  citations: string[]
}

export interface OfflineAnswerOptions {
  /** Current station context (the station the visitor is standing at). */
  stationId?: string | null
  /** How many suggestions to return. */
  suggestions?: number
}

/** Lowercase, drop whitespace + punctuation; keep letters/numbers (incl. CJK). */
export function normalizeForSearch(text: string): string {
  return String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

function bigrams(normalized: string): string[] {
  if (!normalized) return []
  if (normalized.length === 1) return [normalized]
  const out: string[] = []
  for (let i = 0; i < normalized.length - 1; i++) out.push(normalized.slice(i, i + 2))
  return out
}

/** Question filler phrases removed before content-bigram scoring (longest first). */
const QUESTION_FILLERS = [
  '请问一下', '介绍一下', '有什么', '是什么', '有哪些', '在哪里', '在哪儿', '怎么样',
  '为什么', '有多少', '是不是', '能不能', '请问', '介绍', '一下', '可以', '是否',
  '哪些', '哪个', '哪里', '哪儿', '多少', '什么', '怎么', '我们', '你们',
  '的吗', '吗', '呢', '啊', '吧', '的', '了',
].sort((a, b) => b.length - a.length)

/** Content bigrams of a question: question filler words are stripped first. */
function contentBigrams(questionNorm: string): string[] {
  let s = questionNorm
  for (const filler of QUESTION_FILLERS) s = s.split(filler).join('')
  return bigrams(s)
}

function scoreCandidate(
  questionNorm: string,
  questionBigrams: string[],
  candidate: string,
  keywords: string[],
  idf: (b: string) => number,
): number {
  const candNorm = normalizeForSearch(candidate + ' ' + keywords.join(' '))
  if (!candNorm || questionBigrams.length === 0) return 0
  const bag = new Set(bigrams(candNorm))
  let hit = 0
  let total = 0
  for (const b of questionBigrams) {
    const weight = idf(b)
    total += weight
    if (bag.has(b)) hit += weight
  }
  let score = total > 0 ? hit / total : 0
  for (const kw of keywords) {
    const k = normalizeForSearch(kw)
    if (k.length >= 2 && questionNorm.includes(k)) score += 0.18
  }
  return score
}

function uniqueStrings(items: string[]): string[] {
  return [...new Set(items.filter(Boolean))]
}

/** Find the station name mentioned in the question (longest name wins). */
export function stationMentionedIn(guide: TaishanGuide, question: string): GuideStation | null {
  const q = normalizeForSearch(question)
  if (!q) return null
  let best: GuideStation | null = null
  let bestLen = 0
  for (const station of guide.stations) {
    const names = [station.name, station.title.split('·')[0]?.trim() ?? '']
    for (const name of names) {
      const n = normalizeForSearch(name)
      if (n.length >= 2 && q.includes(n) && n.length > bestLen) {
        best = station
        bestLen = n.length
      }
    }
  }
  return best
}

interface Candidate {
  q: string
  a: string
  keywords: string[]
  stationId: string | null
  kind: 'qa' | 'faq' | 'station'
}

function buildCandidates(guide: TaishanGuide): Candidate[] {
  const out: Candidate[] = []
  for (const faq of guide.faq ?? []) out.push({ q: faq.q, a: faq.a, keywords: faq.keywords ?? [], stationId: null, kind: 'faq' })
  for (const station of guide.stations) {
    for (const pair of station.qa ?? []) {
      out.push({ q: pair.q, a: pair.a, keywords: [...(pair.keywords ?? []), ...station.keywords], stationId: station.id, kind: 'qa' })
    }
    out.push({ q: `介绍一下${station.name}`, a: station.narration, keywords: station.keywords, stationId: station.id, kind: 'station' })
    if (station.anecdotes.length > 0) {
      out.push({ q: `${station.name}有什么典故`, a: station.anecdotes.join(' '), keywords: ['典故', '故事', ...station.keywords], stationId: station.id, kind: 'station' })
    }
  }
  return out
}

function suggestionsFor(guide: TaishanGuide, station: GuideStation | null, limit: number): string[] {
  const out: string[] = []
  if (station) {
    for (const pair of station.qa ?? []) out.push(pair.q)
    out.push(`${station.name}有什么典故？`)
  }
  for (const faq of guide.faq ?? []) out.push(faq.q)
  return uniqueStrings(out).slice(0, Math.max(1, limit))
}

/**
 * Offline answer: bigram overlap over all Q&A / FAQ / station intros, with a
 * bonus for the current station and unnamed station mentions. Falls back to
 * a gentle "not found" answer with suggested questions. Deterministic.
 */
export function answerGuideOffline(
  guide: TaishanGuide,
  question: string,
  options: OfflineAnswerOptions = {},
): OfflineGuideAnswer {
  const limit = Math.max(1, Math.min(8, options.suggestions ?? 4))
  const text = String(question ?? '').trim()
  const questionNorm = normalizeForSearch(text)
  const qb = contentBigrams(questionNorm)
  const mentioned = stationMentionedIn(guide, text)
  const current = options.stationId
    ? guide.stations.find((s) => s.id === options.stationId) ?? null
    : null
  const contextStation = mentioned ?? current

  if (!questionNorm) {
    return {
      ok: false, mode: 'offline', kind: 'fallback',
      text: '想问点什么？可以直接问我「十八盘有多少级台阶？」「五大夫松是五棵松吗？」或者「岱庙有什么好看的？」',
      stationId: contextStation?.id ?? null,
      stationName: contextStation?.name ?? null,
      matchedQuestion: null, confidence: 0,
      suggestions: suggestionsFor(guide, contextStation, limit),
      citations: [],
    }
  }

  const candidates = buildCandidates(guide)
  // Inverse document frequency over the guide corpus: generic question bigrams
  // (什么/怎么/介绍 ...) are common and carry little weight; distinctive ones
  // (十八盘/五大夫/经石峪 ...) dominate. This prevents "泰山有什么小吃" from
  // matching "对松山有什么特别" on "有什么" alone.
  const df = new Map<string, number>()
  for (const c of candidates) {
    const bag = new Set(bigrams(normalizeForSearch(c.q + ' ' + c.a + ' ' + c.keywords.join(' '))))
    for (const b of bag) df.set(b, (df.get(b) ?? 0) + 1)
  }
  const N = candidates.length
  const idf = (b: string): number => Math.log(1 + N / (1 + (df.get(b) ?? 0)))

  let best: { c: Candidate; score: number } | null = null
  for (const c of candidates) {
    let score = scoreCandidate(questionNorm, qb, c.q + ' ' + c.a, c.keywords, idf)
    // small context bonus for the station the visitor is at / explicitly named
    if (c.stationId && contextStation && c.stationId === contextStation.id) score += 0.12
    if (c.kind === 'faq' && !mentioned && !current) score += 0.02
    if (!best || score > best.score) best = { c, score }
  }

  // A station name mention alone should always resolve to that station intro.
  if (mentioned && (!best || best.score < 0.34)) {
    const c = candidates.find((x) => x.stationId === mentioned.id && x.kind === 'station' && !x.q.includes('典故'))
    if (c) best = { c, score: 0.36 }
  }

  if (best && best.score >= 0.34) {
    const c = best.c
    const station = c.stationId ? guide.stations.find((s) => s.id === c.stationId) ?? null : null
    return {
      ok: true,
      mode: 'offline',
      kind: c.kind,
      text: c.a,
      stationId: c.stationId,
      stationName: station?.name ?? null,
      matchedQuestion: c.q,
      confidence: Math.max(0, Math.min(1, best.score)),
      suggestions: suggestionsFor(guide, station ?? contextStation, limit),
      citations: station ? [station.title || station.name] : ['泰山通识 FAQ'],
    }
  }

  // Nothing matched: if a station context exists, offer its intro instead of a cold miss.
  if (contextStation) {
    return {
      ok: true,
      mode: 'offline',
      kind: 'station',
      text: `关于${contextStation.name}：${contextStation.narration}`,
      stationId: contextStation.id,
      stationName: contextStation.name,
      matchedQuestion: null,
      confidence: 0.3,
      suggestions: suggestionsFor(guide, contextStation, limit),
      citations: [contextStation.title || contextStation.name],
    }
  }

  return {
    ok: false,
    mode: 'offline',
    kind: 'fallback',
    text: '离线知识库里暂时没有找到直接答案。可以换个说法，或点击推荐问题；配置 AI 导游接口后，我也能回答更开放的问题。',
    stationId: null,
    stationName: null,
    matchedQuestion: null,
    confidence: 0,
    suggestions: suggestionsFor(guide, null, limit),
    citations: [],
  }
}

// ---------------------------------------------------------------------------
// prompt building
// ---------------------------------------------------------------------------

export interface GuidePrompt {
  system: string
  user: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
}

export interface BuildPromptOptions {
  stationId?: string | null
  /** Recent conversation turns, appended after the grounded user prompt. */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
}

const GUIDE_SYSTEM_PROMPT = [
  '你是「泰山御道」的中文 AI 导游，陪游客从岱庙走到日观峰。',
  '请严格依据下面提供的【资料】回答：',
  '1. 先给结论，再补 1–2 个要点；80–220 字，口语化、友善，不说空话套话。',
  '2. 资料里没有明确记载的，要直说「资料里没有明确记载」，可以补充常识但须标明是常识。',
  '3. 年代、数字、传说要区分：传说写「相传」，不能当作信史；不确定的数字说「约」。',
  '4. 不要编造门票、开放时间、电话、天气等实时信息。',
  '5. 回答最后可用「—— 参考：站名」标出来源。',
].join('\n')

export function buildGuidePrompt(
  guide: TaishanGuide,
  question: string,
  options: BuildPromptOptions = {},
): GuidePrompt {
  const station = options.stationId
    ? guide.stations.find((s) => s.id === options.stationId) ?? null
    : stationMentionedIn(guide, question)
  const blocks: string[] = []
  if (station) {
    blocks.push(`【当前景点】${station.name}（${station.title}）`)
    blocks.push(`【解说说】${station.narration}`)
    if (station.anecdotes.length) blocks.push('【典故】' + station.anecdotes.join(' '))
    if (station.qa.length) blocks.push('【本讲问答】' + station.qa.map((x) => `Q: ${x.q} A: ${x.a}`).join(' '))
  }
  const faq = (guide.faq ?? []).slice(0, 14)
  if (faq.length) blocks.push('【泰山通识】' + faq.map((x) => `Q: ${x.q} A: ${x.a}`).join(' '))
  blocks.push(`【游客问题】${question.trim()}`)
  const user = blocks.join('\n')
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [{ role: 'system', content: GUIDE_SYSTEM_PROMPT }]
  for (const turn of options.history ?? []) {
    if (turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string' && turn.content.trim()) {
      messages.push({ role: turn.role, content: turn.content.slice(0, 2000) })
    }
  }
  messages.push({ role: 'user', content: user })
  return { system: GUIDE_SYSTEM_PROMPT, user, messages }
}

// ---------------------------------------------------------------------------
// ask: AI with offline fallback
// ---------------------------------------------------------------------------

export interface GuideAnswer extends Omit<OfflineGuideAnswer, 'mode'> {
  mode: 'offline' | 'ai'
  /** Set when an AI request was attempted and failed; offline answer is still valid. */
  error?: string
}

export type AiFetchLike = (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export interface AskAiGuideOptions {
  guide: TaishanGuide
  question: string
  stationId?: string | null
  config: AiGuideConfig
  fetchImpl?: AiFetchLike
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function extractAiText(data: unknown): string | null {
  const root = data as { choices?: Array<{ message?: { content?: unknown }; text?: unknown }>; output_text?: unknown } | null
  if (!root) return null
  const choice = root.choices?.[0]
  const content = choice?.message?.content ?? choice?.text ?? root.output_text
  if (typeof content === 'string') return content.trim() || null
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part === 'string' ? part : typeof (part as { text?: unknown })?.text === 'string' ? (part as { text: string }).text : ''))
      .join('')
      .trim()
    return joined || null
  }
  return null
}

/**
 * Ask the guide. Uses the configured OpenAI-compatible endpoint when ready;
 * otherwise (or on any failure) returns the offline retrieval answer and sets
 * `error` so the UI can show a small "offline fallback" note.
 */
export async function askAiGuide(options: AskAiGuideOptions): Promise<GuideAnswer> {
  const offline = answerGuideOffline(options.guide, options.question, { stationId: options.stationId ?? null })
  const config = sanitizeAiGuideConfig(options.config)
  if (!isAiGuideConfigured(config)) return offline

  const fetchImpl: AiFetchLike | undefined = options.fetchImpl ?? (typeof fetch === 'function' ? (url, init) => globalThis.fetch(url, init) : undefined)
  if (!fetchImpl) return { ...offline, error: 'fetch unavailable' }

  const prompt = buildGuidePrompt(options.guide, options.question, {
    stationId: options.stationId ?? null,
    history: options.history,
  })
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), config.timeoutMs) : null
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`
    const response = await fetchImpl(chatCompletionsUrl(config.endpoint), {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: config.model, messages: prompt.messages, temperature: config.temperature, stream: false }),
      signal: controller?.signal,
    })
    if (!response || !response.ok) {
      const status = response?.status ?? 'no response'
      throw new Error(`AI endpoint HTTP ${status}`)
    }
    const data = await response.json()
    const text = extractAiText(data)
    if (!text) throw new Error('AI endpoint returned no text')
    return {
      ...offline,
      ok: true,
      mode: 'ai',
      kind: 'qa',
      text: text.slice(0, 4000),
      confidence: 1,
      matchedQuestion: null,
      citations: offline.stationName ? [offline.stationName] : ['AI 导游'],
      error: undefined,
    }
  } catch (error) {
    return { ...offline, error: messageOf(error) }
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer as unknown as number)
  }
}

/** The suggested questions shown in the guide panel: station QA + global FAQ. */
export function suggestedQuestions(guide: TaishanGuide, stationId?: string | null, limit = 6): string[] {
  const station = stationId ? guide.stations.find((s) => s.id === stationId) ?? null : null
  return suggestionsFor(guide, station, limit)
}
