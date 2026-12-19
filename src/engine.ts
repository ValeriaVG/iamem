import { parse } from 'yaml'
import episodeSource from './scenarios/first-month.yaml?raw'
import type { Beat, Comment, Episode, Item, Mood, Scene, Stats, StatKey, SurveyResult } from './types'

export const episode = parse(episodeSource) as Episode

export const START_STATS: Stats = { delivery: 5, boss: 5, energy: 6 }
export const MAX_STAT = 10

/** Everyone with a score is on your team and answers the pulse survey. */
export const team = Object.entries(episode.cast)
  .filter(([, p]) => typeof p.score === 'number')
  .map(([id]) => id)

export interface MeetingLine {
  from: string
  text: string
  narrate?: boolean
}

export interface GameState {
  screen: 'title' | 'play' | 'debrief'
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
  | { type: 'start' }
  | { type: 'open'; channel: string }
  | { type: 'join' }
  | { type: 'tick' }
  | { type: 'choose'; index: number }
  | { type: 'next' }
  | { type: 'restart' }

export function scene(state: GameState): Scene {
  return episode.scenes[state.sceneIndex]
}

function visible(beat: Beat, flags: string[]) {
  if (beat.if && !flags.includes(beat.if)) return false
  if (beat.unless && flags.includes(beat.unless)) return false
  return true
}

function emptyChannels(): Record<string, Item[]> {
  return Object.fromEntries(episode.channels.map((c) => [c.id, []]))
}

function startScores(): Record<string, number> {
  return Object.fromEntries(team.map((id) => [id, episode.cast[id].score!]))
}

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

export const baselineEnps = enps(startScores()).enps

function hash(text: string) {
  return [...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
}

function runSurvey(state: GameState, s: Scene): SurveyResult {
  const result = enps(state.scores)
  const said = new Set(state.pendingComments.map((c) => c.by))
  // Pick a different filler for each person, so two people never post the exact same comment.
  const used = new Set<string>()
  const fillers = team
    .filter((id) => !said.has(id))
    .map((id) => {
      const pool = episode.survey_fillers?.[bucket(state.scores[id])] ?? []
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
  const previous = state.surveys.length ? state.surveys[state.surveys.length - 1].enps : baselineEnps
  return { week: s.time, previous, comments, ...result }
}

export function initialState(): GameState {
  return {
    screen: 'title',
    sceneIndex: 0,
    phase: 'waiting',
    stats: { ...START_STATS },
    scores: startScores(),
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

/** Announce a scene: put a time divider in its channel and mark it unread. */
function enterScene(state: GameState, index: number): GameState {
  const s = episode.scenes[index]
  let beats = s.messages.filter((b) => visible(b, state.flags))
  let next: GameState = { ...state, sceneIndex: index, phase: 'waiting', typing: null, meeting: null }

  if (s.type === 'survey') {
    const result = runSurvey(state, s)
    next = { ...next, surveys: [...state.surveys, result], pendingComments: [] }
    beats = [...beats, { survey: true }]
  }
  next.queue = beats

  if ((s.type === 'chat' || s.type === 'survey') && s.channel) {
    next.target = s.channel
    next.channels = { ...state.channels, [s.channel]: [...state.channels[s.channel], { kind: 'time', text: s.time }] }
    next.unread = { ...state.unread, [s.channel]: beats.filter((b) => b.from || b.narrate || b.survey).length }
    if (state.active === s.channel) return { ...next, unread: { ...next.unread, [s.channel]: 0 }, phase: 'reveal' }
  }
  return next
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

function clamp(n: number) {
  return Math.max(0, Math.min(MAX_STAT, n))
}

/** Open the new scene's channel or join its meeting, so the player doesn't have to click twice. */
function goTo(state: GameState): GameState {
  const s = scene(state)
  if (s.type === 'meeting') return reducer(state, { type: 'join' })
  if (s.channel && state.phase === 'waiting') return reducer(state, { type: 'open', channel: s.channel })
  return state
}

export function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'start':
      return goTo(enterScene({ ...initialState(), screen: 'play' }, 0))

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

      const scores = { ...state.scores }
      for (const id of team) scores[id] = clamp(scores[id] + (effects.trust ?? 0) + (choice.people?.[id] ?? 0))

      const flags = [...new Set([...state.flags, ...(choice.flags ?? [])])]
      const target = (choice.post && choice.post.channel) || state.target
      const reactions = (choice.reactions ?? []).filter((b) => visible(b, flags))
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

    case 'next': {
      if (state.phase !== 'done') return state
      const index = state.sceneIndex + 1
      if (index >= episode.scenes.length) return { ...state, screen: 'debrief', meeting: null }
      return goTo(enterScene(state, index))
    }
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

export const SAVE_KEY = 'iamem-save-v3'

export function load(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) {
      const s = JSON.parse(raw) as GameState
      if (s.sceneIndex < episode.scenes.length) return s
    }
  } catch {
    /* a broken save just means a fresh start */
  }
  return initialState()
}

export function save(state: GameState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state))
  } catch {
    /* storage can be full or disabled; the game still works */
  }
}
