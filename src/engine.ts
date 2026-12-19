import { parse } from 'yaml'
import worldSource from './scenarios/world.yaml?raw'
import type { Beat, Comment, Conditions, Episode, Item, Mood, Scene, Stats, StatKey, SurveyResult, World } from './types'

export const world = parse(worldSource) as World

const episodeSources = import.meta.glob('./scenarios/episodes/*.yaml', { query: '?raw', import: 'default', eager: true })
export const episodes = Object.values(episodeSources)
  .map((src) => parse(src as string) as Episode)
  .sort((a, b) => a.number - b.number)

export function getEpisode(id: string): Episode {
  return episodes.find((e) => e.id === id) ?? episodes[0]
}

export const START_STATS: Stats = { delivery: 5, boss: 5, energy: 6 }
export const MAX_STAT = 10

function clamp(n: number) {
  return Math.max(0, Math.min(MAX_STAT, n))
}

/** Everyone with a score who has joined by this episode is on your team and answers the pulse survey. */
export function teamFor(episodeNumber: number) {
  return Object.entries(world.cast)
    .filter(([, p]) => typeof p.score === 'number' && (p.joins ?? 1) <= episodeNumber)
    .map(([id]) => id)
}

export interface MeetingLine {
  from: string
  text: string
  narrate?: boolean
}

export interface GameState {
  screen: 'title' | 'play' | 'debrief'
  episodeId: string
  /** eNPS when the episode started, and what to call that moment in the debrief. */
  baseline: { enps: number; label: string }
  sceneIndex: number
  /** waiting: the scene is announced; reveal: messages arriving; choose: your turn; react: replies arriving; done: continue */
  phase: 'waiting' | 'reveal' | 'choose' | 'react' | 'done'
  stats: Stats
  /** Each team member's 0-10 answer to "would you recommend this team?" */
  scores: Record<string, number>
  /** Anonymous comments waiting for the next survey. */
  pendingComments: Comment[]
  surveys: SurveyResult[]
  flags: string[]
  /** Scene id to the index of the choice you made. */
  picks: Record<string, number>
  channels: Record<string, Item[]>
  unread: Record<string, number>
  active: string
  meeting: { lines: MeetingLine[]; moods: Record<string, Mood> } | null
  typing: string | null
  queue: Beat[]
  /** Channel that the queued beats belong to. */
  target: string
}

export type Action =
  | { type: 'start'; episode: string }
  | { type: 'resume' }
  | { type: 'open'; channel: string }
  | { type: 'join' }
  | { type: 'tick' }
  | { type: 'choose'; index: number }
  | { type: 'next' }
  | { type: 'restart' }

export function currentEpisode(state: GameState): Episode {
  return getEpisode(state.episodeId)
}

export function scene(state: GameState): Scene {
  return currentEpisode(state).scenes[state.sceneIndex]
}

// ---------- Conditions ----------

type Facts = Pick<GameState, 'flags' | 'scores'>

/** A flag name, or a score check like "bruno<7". */
function holds(condition: string, facts: Facts) {
  const m = condition.match(/^(\w+)\s*(<=|>=|<|>|=)\s*(\d+)$/)
  if (!m) return facts.flags.includes(condition)
  const value = facts.scores[m[1]]
  if (value === undefined) return false
  const n = Number(m[3])
  switch (m[2]) {
    case '<':
      return value < n
    case '<=':
      return value <= n
    case '>':
      return value > n
    case '>=':
      return value >= n
    default:
      return value === n
  }
}

const list = (v?: string | string[]) => (v === undefined ? [] : Array.isArray(v) ? v : [v])

export function allowed(c: Conditions, facts: Facts) {
  if (!list(c.if).every((x) => holds(x, facts))) return false
  if (c.if_any && !c.if_any.some((x) => holds(x, facts))) return false
  if (list(c.unless).some((x) => holds(x, facts))) return false
  return true
}

// ---------- eNPS ----------

export function bucket(score: number): 'promoter' | 'passive' | 'detractor' {
  if (score >= 9) return 'promoter'
  if (score >= 7) return 'passive'
  return 'detractor'
}

export function enps(scores: Record<string, number>) {
  const values = Object.values(scores)
  const promoters = values.filter((v) => bucket(v) === 'promoter').length
  const detractors = values.filter((v) => bucket(v) === 'detractor').length
  return {
    enps: Math.round(((promoters - detractors) / values.length) * 100),
    promoters,
    detractors,
    passives: values.length - promoters - detractors,
    total: values.length,
  }
}

function startScores(episodeNumber = 1): Record<string, number> {
  return Object.fromEntries(teamFor(episodeNumber).map((id) => [id, world.cast[id].score!]))
}

/** Scores after a choice or scene: team-wide trust, individual changes, and anyone who left. */
function applyPeople(scores: Record<string, number>, trust = 0, people: Record<string, number> = {}, leaves: string[] = []) {
  const next: Record<string, number> = {}
  for (const [id, v] of Object.entries(scores)) {
    if (leaves.includes(id)) continue
    next[id] = clamp(v + trust + (people[id] ?? 0))
  }
  return next
}

function hash(text: string) {
  return [...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
}

function runSurvey(state: GameState, s: Scene): SurveyResult {
  const result = enps(state.scores)
  const said = new Set(state.pendingComments.map((c) => c.by))
  // Pick a different filler for each person, so two people never post the exact same comment.
  const used = new Set<string>()
  const fillers = Object.keys(state.scores)
    .filter((id) => !said.has(id))
    .map((id) => {
      const pool = world.survey_fillers?.[bucket(state.scores[id])] ?? []
      const start = hash(s.id + id)
      for (let k = 0; k < pool.length; k++) {
        const text = pool[(start + k) % pool.length]
        if (text && used.has(text)) continue
        used.add(text)
        return text
      }
      return ''
    })
  // Anonymous: who said what is never stored, and the order is mixed up.
  const comments = [...state.pendingComments.map((c) => c.text), ...fillers]
    .filter(Boolean)
    .sort((a, b) => hash(s.id + a) - hash(s.id + b))
  const previous = state.surveys.length ? state.surveys[state.surveys.length - 1].enps : state.baseline.enps
  return { week: s.time, previous, comments, ...result }
}

// ---------- Progress between episodes ----------

const PROGRESS_KEY = 'iamem-progress-v1'

interface Progress {
  flags: string[]
  scores: Record<string, number>
  stats: Stats
}

export function loadProgress(): Record<string, Progress> {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function saveProgress(state: GameState) {
  try {
    const all = loadProgress()
    all[state.episodeId] = { flags: state.flags, scores: state.scores, stats: state.stats }
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all))
  } catch {
    /* storage can be full or disabled; the game still works */
  }
}

// ---------- State ----------

function emptyChannels(): Record<string, Item[]> {
  return Object.fromEntries(world.channels.map((c) => [c.id, []]))
}

export function initialState(): GameState {
  const scores = startScores()
  return {
    screen: 'title',
    episodeId: episodes[0].id,
    baseline: { enps: enps(scores).enps, label: 'Before you' },
    sceneIndex: 0,
    phase: 'waiting',
    stats: { ...START_STATS },
    scores,
    pendingComments: [],
    surveys: [],
    flags: [],
    picks: {},
    channels: emptyChannels(),
    unread: {},
    active: 'general',
    meeting: null,
    typing: null,
    queue: [],
    target: 'general',
  }
}

/** A fresh state for an episode, carrying the team over from the previous episode if it was finished. */
function stateFor(episodeId: string): GameState {
  const ep = getEpisode(episodeId)
  const fresh = startScores(ep.number)
  const base = { ...initialState(), screen: 'play' as const, episodeId: ep.id, scores: fresh }
  const previous = episodes.find((e) => e.number === ep.number - 1)
  const carried = previous && loadProgress()[previous.id]
  if (!carried) {
    const scores = { ...fresh, ...ep.start_scores }
    return { ...base, scores, baseline: { ...base.baseline, enps: enps(scores).enps } }
  }
  // Newcomers start fresh, everyone else carries on, and whoever left stays gone.
  const scores = Object.fromEntries(
    Object.entries({ ...fresh, ...carried.scores }).filter(([id]) => !carried.flags.includes(`${id}_left`)),
  )
  return {
    ...base,
    flags: carried.flags,
    scores,
    // A new month: your energy recovers, your reputation doesn't.
    stats: { ...carried.stats, energy: START_STATS.energy },
    baseline: { enps: enps(scores).enps, label: `End of ep. ${previous.number}` },
  }
}

/** The next scene whose conditions hold, starting at `from`. */
function findScene(state: GameState, from: number): number {
  const scenes = currentEpisode(state).scenes
  let i = from
  while (i < scenes.length && !allowed(scenes[i], state)) i++
  return i
}

/** The scene that will play after the current one, if any (skipping scenes whose conditions don't hold). */
export function upcoming(state: GameState): Scene | null {
  const scenes = currentEpisode(state).scenes
  return scenes[findScene(state, state.sceneIndex + 1)] ?? null
}

/** Announce a scene: put a time divider in its channel and mark it unread. */
function enterScene(state: GameState, index: number): GameState {
  const s = currentEpisode(state).scenes[index]
  let beats = s.messages.filter((b) => allowed(b, state))
  let next: GameState = { ...state, sceneIndex: index, phase: 'waiting', typing: null, meeting: null }
  if (s.effects || s.people) {
    const stats = { ...state.stats }
    for (const k of Object.keys(stats) as StatKey[]) stats[k] = clamp(stats[k] + (s.effects?.[k] ?? 0))
    next = { ...next, stats, scores: applyPeople(state.scores, s.effects?.trust, s.people) }
  }

  if (s.type === 'survey') {
    const result = runSurvey(next, s)
    next = { ...next, surveys: [...state.surveys, result], pendingComments: [] }
    beats = [...beats, { survey: true }]
  }
  next.queue = beats

  if (s.type !== 'meeting' && s.channel) {
    next.target = s.channel
    next.channels = { ...state.channels, [s.channel]: [...state.channels[s.channel], { kind: 'time', text: s.time }] }
    next.unread = { ...state.unread, [s.channel]: beats.filter((b) => b.from || b.narrate || b.survey).length }
    if (state.active === s.channel) return { ...next, unread: { ...next.unread, [s.channel]: 0 }, phase: 'reveal' }
  }
  return next
}

/** Go to the next scene that applies and open it straight away, or finish the episode. */
function advance(state: GameState, from: number): GameState {
  const index = findScene(state, from)
  if (index >= currentEpisode(state).scenes.length) {
    saveProgress(state)
    return { ...state, screen: 'debrief', meeting: null }
  }
  const entered = enterScene(state, index)
  const s = scene(entered)
  if (s.type === 'meeting') return reducer(entered, { type: 'join' })
  if (s.channel && entered.phase === 'waiting') return reducer(entered, { type: 'open', channel: s.channel })
  return entered
}

function applyBeat(state: GameState, beat: Beat): GameState {
  const channel = state.target
  if (state.meeting) {
    const m = state.meeting
    if (beat.narrate) return { ...state, meeting: { ...m, lines: [...m.lines, { from: '', text: beat.narrate, narrate: true }] } }
    if (beat.from && beat.text) {
      return {
        ...state,
        meeting: {
          lines: [...m.lines, { from: beat.from, text: beat.text }],
          moods: beat.mood ? { ...m.moods, [beat.from]: beat.mood } : m.moods,
        },
      }
    }
    return state
  }

  const items = [...state.channels[channel]]
  if (beat.typing) return { ...state, typing: beat.typing }
  if (beat.survey) {
    items.push({ kind: 'survey', result: state.surveys[state.surveys.length - 1] })
  } else if (beat.react && beat.by) {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (it.kind !== 'msg') continue
      const reactions = it.reactions.map((r) => ({ ...r, by: [...r.by] }))
      const existing = reactions.find((r) => r.emoji === beat.react)
      if (existing) existing.by.push(beat.by)
      else reactions.push({ emoji: beat.react, by: [beat.by] })
      items[i] = { ...it, reactions }
      break
    }
  } else if (beat.narrate) {
    items.push({ kind: 'narrate', text: beat.narrate })
  } else if (beat.from && beat.text) {
    items.push({ kind: 'msg', from: beat.from, text: beat.text, reactions: [] })
  }
  const typing = beat.from && beat.from === state.typing ? null : state.typing
  return { ...state, typing, channels: { ...state.channels, [channel]: items } }
}

export function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'start':
      return advance(stateFor(action.episode), 0)

    case 'resume':
      return { ...state, screen: 'play' }

    case 'restart':
      return initialState()

    case 'open': {
      const s = scene(state)
      const next = { ...state, active: action.channel, unread: { ...state.unread, [action.channel]: 0 } }
      if (state.phase === 'waiting' && s.type !== 'meeting' && s.channel === action.channel) return { ...next, phase: 'reveal' }
      return next
    }

    case 'join': {
      const s = scene(state)
      if (s.type !== 'meeting') return state
      const moods = Object.fromEntries((s.attendees ?? []).map((a) => [a, 'neutral' as Mood]))
      return { ...state, phase: 'reveal', meeting: { lines: [], moods } }
    }

    case 'tick': {
      if (state.phase !== 'reveal' && state.phase !== 'react') return state
      if (state.queue.length === 0) {
        const hasChoices = (scene(state).choices ?? []).length > 0
        return { ...state, phase: state.phase === 'reveal' && hasChoices ? 'choose' : 'done' }
      }
      const [beat, ...rest] = state.queue
      return applyBeat({ ...state, queue: rest }, beat)
    }

    case 'choose': {
      if (state.phase !== 'choose') return state
      const s = scene(state)
      const choice = s.choices![action.index]
      const effects = choice.effects ?? {}

      const stats = { ...state.stats }
      for (const k of Object.keys(stats) as StatKey[]) stats[k] = clamp(stats[k] + (effects[k] ?? 0))

      const scores = applyPeople(state.scores, effects.trust, choice.people, choice.leaves)
      const left = (choice.leaves ?? []).map((id) => `${id}_left`)
      const flags = [...new Set([...state.flags, ...(choice.flags ?? []), ...left])]
      const target = (choice.post && choice.post.channel) || state.target
      const reactions = (choice.reactions ?? []).filter((b) => allowed(b, { flags, scores }))
      const mine: Beat[] = choice.post === false ? [] : [{ from: 'you', text: (choice.post && choice.post.text) || choice.text }]
      const next: GameState = {
        ...state,
        stats,
        scores,
        pendingComments: [...state.pendingComments, ...(choice.comments ?? [])],
        flags,
        picks: { ...state.picks, [s.id]: action.index },
        phase: 'react',
        target,
        active: state.meeting ? state.active : target,
        unread: { ...state.unread, [target]: 0 },
        queue: reactions,
      }
      // Whoever was typing posts after you, unless you said nothing (then it's in the reactions already).
      const settled = next.typing && choice.post !== false ? { ...next, typing: null } : next
      // Your own message goes out right away; only the replies wait.
      return mine.reduce(applyBeat, settled)
    }

    case 'next':
      if (state.phase !== 'done') return state
      return advance(state, state.sceneIndex + 1)
  }
}

/** Shuffle choices the same way every time, so the good answer isn't always first. */
export function choiceOrder(s: Scene): number[] {
  let seed = hash(s.id)
  const order = (s.choices ?? []).map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) >>> 0
    const j = seed % (i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export const SAVE_KEY = 'iamem-save-v6'

/** Loads a game in progress. You always land on the title screen, with the option to continue. */
export function load(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) {
      const s = JSON.parse(raw) as GameState
      // A finished episode isn't something to continue; its result is already in the progress store.
      if (s.screen !== 'debrief' && episodes.some((e) => e.id === s.episodeId)) return { ...s, screen: 'title' }
    }
  } catch {
    /* a broken save just means a fresh start */
  }
  return initialState()
}

/** True when there's a game in progress to pick up from the title screen. */
export function canResume(state: GameState) {
  return state.sceneIndex > 0 || Object.keys(state.picks).length > 0 || state.phase !== 'waiting'
}

export function save(state: GameState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state))
  } catch {
    /* storage can be full or disabled; the game still works */
  }
}
