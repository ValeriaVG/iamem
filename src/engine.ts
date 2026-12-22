import { parse } from 'yaml'
import worldSource from './scenarios/world.yaml?raw'
import { fade, feel, freshMind, hurt, pickBehaviour, rand, stageOf } from './minds'
import type { Audience, Beat, Behaviour, Choice, Comment, Conditions, EndingKey, Episode, Happens, Item, Mind, Mood, Need, Scene, Stats, StatKey, SurveyResult, World } from './types'

export const world = parse(worldSource) as World

const episodeSources = import.meta.glob('./scenarios/episodes/*.yaml', { query: '?raw', import: 'default', eager: true })
export const episodes = Object.values(episodeSources)
  .map((src) => parse(src as string) as Episode)
  .sort((a, b) => a.number - b.number)

function getEpisode(id: string): Episode {
  return episodes.find((e) => e.id === id) ?? episodes[0]
}

const START_STATS: Stats = { delivery: 5, boss: 5 }
const MAX_STAT = 10

function clamp(n: number) {
  return Math.max(0, Math.min(MAX_STAT, n))
}

/** Everyone with a score who has joined by this episode is on your team and answers the pulse survey. */
function teamFor(episodeNumber: number) {
  return Object.entries(world.cast)
    .filter(([, p]) => typeof p.score === 'number' && (p.joins ?? 1) <= episodeNumber)
    .map(([id]) => id)
}

interface MeetingLine {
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
  /** Everything that happened, in order. What's true about people follows from it (stateOf). */
  events: string[]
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
  /** How each team member feels underneath their score. See minds.ts. */
  minds: Record<string, Mind>
  /** For the little bits of randomness (who does what between scenes), so a save replays the same way. */
  seed: number
  /** Scenes played this episode; single strikes fade by it. */
  tick: number
  /** People who handed in their notice at the end of this episode. */
  quit: string[]
  /** Who did something on their own last time, so one person doesn't take over. */
  lastActor?: string
  /** The episode each person last thanked you in, so praise comes at most once an episode per person. */
  praised?: Record<string, number>
  /** What the pulses in earlier episodes said, so nobody writes the same thing again. */
  heard?: string[]
  /** The week each side story happened in: once per game, even if whoever it was about has left, and its follow-up waits for a later week. */
  acted?: Record<string, number>
  /** Who is off, and the last week they're off (from a scene's "Week N" time). */
  away?: Record<string, number>
  /** The last thing each person (team or stakeholder) said this episode, for the debrief. */
  said?: Record<string, string>
  /** The last thing each person said to you (meeting, DM) or on their own (a side-story moment). The debrief prefers it. */
  felt?: Record<string, string>
}

export type Action =
  | { type: 'start'; episode: string; seed?: number }
  | { type: 'resume' }
  | { type: 'open'; channel: string }
  | { type: 'join' }
  | { type: 'tick' }
  | { type: 'choose'; index: number }
  | { type: 'next' }
  | { type: 'restart' }
  | { type: 'title' }

export function currentEpisode(state: GameState): Episode {
  return getEpisode(state.episodeId)
}

export function scene(state: GameState): Scene {
  return currentEpisode(state).scenes[state.sceneIndex]
}

// ---------- Conditions ----------

type Facts = Pick<GameState, 'events' | 'scores' | 'surveys' | 'baseline' | 'away'> & { week?: number }

/** What a check compares: the last pulse (enps), the one before it (last_enps), or a person's score. */
function factValue(name: string, facts: Facts): number | undefined {
  const pulses = [facts.baseline.enps, ...facts.surveys.map((r) => r.enps)]
  if (name === 'enps') return pulses[pulses.length - 1]
  if (name === 'last_enps') return pulses[pulses.length - 2]
  return facts.scores[name]
}

/** What each event changes about people, collected from everything that can make one happen. */
const changes = new Map<string, Record<string, string>>()
for (const x of [
  ...(world.behaviours ?? []),
  ...episodes.flatMap((e) => e.scenes).flatMap((s) => [s, ...(s.messages ?? []), ...(s.choices ?? []).flatMap((c) => [c, ...(c.reactions ?? [])])]),
] as Happens[]) if (x.event && x.sets) changes.set(x.event, x.sets)

/** Whether someone is around this week. */
function hereOf(id: string, facts: Pick<Facts, 'events' | 'away' | 'week'>): 'working' | 'away' | 'left' {
  if (gone(facts, id)) return 'left'
  return (facts.away?.[id] ?? -1) >= (facts.week ?? 0) ? 'away' : 'working'
}

/** What's true about someone now ("jordan.senior"). Nothing is stored: it follows from what happened, in order. */
export function stateOf(key: string, facts: Facts): string | undefined {
  const [id, field] = key.split('.')
  if (field === 'here') return hereOf(id, facts)
  return facts.events.reduce<string | undefined>((value, event) => changes.get(event)?.[key] ?? value, world.states?.[id]?.[field]?.[0])
}

/** An event, a check like "bruno<7" or "enps<-20", or someone's state: "jordan.senior=checklist|sent_back". */
function holds(condition: string, facts: Facts) {
  const state = condition.match(/^(\w+\.\w+)=([\w|]+)$/)
  if (state) return state[2].split('|').includes(stateOf(state[1], facts) ?? '')
  const m = condition.match(/^(\w+)\s*(<=|>=|<|>|=)\s*(-?\d+)$/)
  if (!m) return facts.events.includes(condition)
  const value = factValue(m[1], facts)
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

function allowed(c: Conditions, facts: Facts) {
  if (!list(c.if).every((x) => holds(x, facts))) return false
  if (c.if_any && !c.if_any.some((x) => holds(x, facts))) return false
  if (list(c.unless).some((x) => holds(x, facts))) return false
  if (c.with?.some((id) => hereOf(id, facts) !== 'working')) return false
  return true
}

// ---------- eNPS ----------

function bucket(score: number): 'promoter' | 'passive' | 'detractor' {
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

/** Comments tagged with how much their author's score just moved, so the survey can keep the biggest reaction. */
function weighed(comments: Comment[] = [], before: Record<string, number>, after: Record<string, number>): Comment[] {
  // Whoever had already left doesn't fill in the survey.
  return comments.filter((c) => c.by in before || typeof world.cast[c.by]?.score !== 'number').map((c) => ({ ...c, weight: Math.abs((after[c.by] ?? 0) - (before[c.by] ?? 0)) }))
}

function hash(text: string) {
  return [...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
}

function runSurvey(state: GameState, s: Scene): SurveyResult {
  const result = enps(state.scores)
  const said = new Set(state.pendingComments.map((c) => c.by))
  // What every earlier pulse said: the same line again makes the survey read like a template.
  const used = new Set<string>([...(state.heard ?? []), ...state.surveys.flatMap((r) => r.comments)])
  // Frustrated or worse, with nothing specific to say: they say what hurts, in their own (anonymous) words.
  const hints: string[] = []
  for (const id of Object.keys(state.scores)) {
    const mind = state.minds[id]
    if (said.has(id) || !mind || ['content', 'subtle'].includes(stageOf(mind))) continue
    const pool = (world.survey_hints?.[hurt(mind)!] ?? []).filter((t) => !hints.includes(t) && !used.has(t))
    if (!pool.length) continue
    hints.push(pool[hash(s.id + id) % pool.length])
    said.add(id)
  }
  // Pick a different filler for each person, so two people never post the exact same comment.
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
  // One comment per person: the one about whatever moved them most (the later one on a tie).
  const strongest = new Map<string, Comment>()
  for (const c of state.pendingComments) {
    const b = strongest.get(c.by)
    if (!b || (c.weight ?? 0) >= (b.weight ?? 0)) strongest.set(c.by, c)
  }
  // Anonymous: who said what is never stored, and the order is mixed up.
  const comments = [...new Set([...[...strongest.values()].map((c) => c.text), ...hints, ...fillers])]
    .filter(Boolean)
    .sort((a, b) => hash(s.id + a) - hash(s.id + b))
  const previous = state.surveys.length ? state.surveys[state.surveys.length - 1].enps : state.baseline.enps
  return { week: s.time, previous, comments, ...result }
}

// ---------- Progress between episodes ----------

const PROGRESS_KEY = 'iamem-progress-v1'

interface Progress {
  events: string[]
  scores: Record<string, number>
  stats: Stats
  minds?: Record<string, Mind>
  seed?: number
  /** The last pulse, which is what the next episode starts from. */
  enps?: number
  /** What people wrote in every pulse so far. */
  comments?: string[]
  acted?: Record<string, number>
}

/** Older saves kept events as flags, and dana_stays meant two things: turning down an offer, and staying after the #519 week. */
function fromFlags(flags: string[] = []): string[] {
  const later = ['made_it_personal', 'pried', 'told_morgan'].some((f) => flags.includes(f)) && !flags.includes('dana_to_offices')
  return flags.map((f) => (f === 'dana_stays' ? (later ? 'dana_stays_for_now' : 'dana_wants_to_lead') : f))
}

export function loadProgress(): Record<string, Progress> {
  try {
    const all: Record<string, Progress & { flags?: string[] }> = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}')
    return Object.fromEntries(Object.entries(all).map(([id, { flags, ...p }]) => [id, { ...p, events: p.events ?? fromFlags(flags) }]))
  } catch {
    return {}
  }
}

function saveProgress(state: GameState) {
  try {
    const all = loadProgress()
    all[state.episodeId] = { events: state.events, scores: state.scores, stats: state.stats, minds: state.minds, seed: state.seed, enps: finalEnps(state), comments: [...(state.heard ?? []), ...state.surveys.flatMap((r) => r.comments)], acted: state.acted }
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all))
  } catch {
    /* storage can be full or disabled; the game still works */
  }
}

// ---------- State ----------

function emptyChannels(): Record<string, Item[]> {
  return Object.fromEntries(world.channels.map((c) => [c.id, []]))
}

/** Minds for everyone on the team: carried over if we have them, fresh (with a random touchy subject) if not. */
function mindsFor(scores: Record<string, number>, carried: Record<string, Mind> = {}, seed: number): [Record<string, Mind>, number] {
  const minds: Record<string, Mind> = {}
  let s = seed
  for (const id of Object.keys(scores)) {
    if (carried[id]) {
      // A new month: fear, crunch and ramp-up wear off. Strikes (and what they've told you) don't.
      minds[id] = { ...carried[id], deficits: [] }
      continue
    }
    const [m, n] = freshMind(id, world.cast[id], world, s)
    minds[id] = m
    s = n
  }
  return [minds, s]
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
    events: [],
    picks: {},
    channels: emptyChannels(),
    unread: {},
    active: 'general',
    meeting: null,
    typing: null,
    queue: [],
    target: 'general',
    minds: {},
    seed: 1,
    tick: 0,
    quit: [],
  }
}

/** A fresh state for an episode, carrying the team over from the previous episode if it was finished. */
function stateFor(episodeId: string, seed: number): GameState {
  const ep = getEpisode(episodeId)
  const fresh = startScores(ep.number)
  const base = { ...initialState(), screen: 'play' as const, episodeId: ep.id, scores: fresh }
  const previous = episodes.find((e) => e.number === ep.number - 1)
  const carried = previous && loadProgress()[previous.id]
  if (!carried) {
    const scores = { ...fresh, ...ep.start_scores }
    const [minds, s] = mindsFor(scores, {}, seed)
    return { ...base, scores, minds, seed: s, baseline: { ...base.baseline, enps: enps(scores).enps } }
  }
  // Newcomers start fresh, everyone else carries on, and whoever left stays gone.
  const scores = Object.fromEntries(
    Object.entries({ ...fresh, ...carried.scores }).filter(([id]) => !carried.events.includes(`${id}_left`)),
  )
  const [minds, s] = mindsFor(scores, carried.minds, carried.seed ?? seed)
  return {
    ...base,
    events: carried.events,
    scores,
    minds,
    seed: s,
    stats: carried.stats,
    heard: carried.comments,
    acted: carried.acted,
    // Compare against the team as it was at the end of last month: newcomers haven't answered a survey yet.
    baseline: {
      enps: carried.enps ?? enps(Object.fromEntries(Object.entries(scores).filter(([id]) => id in carried.scores))).enps,
      label: `End of ep. ${previous.number}`,
    },
  }
}

/** Someone who left comes back: a fresh start with whatever score they come back with. */
function rehire(state: GameState, returns: Record<string, number>): GameState {
  let { seed } = state
  const minds = { ...state.minds }
  for (const id of Object.keys(returns)) {
    const [m, n] = freshMind(id, world.cast[id], world, seed)
    minds[id] = m
    seed = n
  }
  const back = (id: string) => id in returns
  return {
    ...state,
    seed,
    minds,
    scores: { ...state.scores, ...returns },
    events: state.events.filter((f) => !(f.endsWith('_left') && back(f.slice(0, -'_left'.length)))),
    quit: state.quit.filter((id) => !back(id)),
  }
}

/** Someone who was on the team and isn't any more (left by a choice, or quit). */
function gone(state: Pick<GameState, 'events'>, id?: string) {
  return !!id && state.events.includes(`${id}_left`)
}

/** Lines from people who left don't show up, even if the episode didn't plan for them leaving. */
function present(state: Pick<GameState, 'events'>, b: Beat) {
  return !gone(state, b.from) && !gone(state, b.by) && !gone(state, b.typing)
}

/** Who's in a meeting: everyone invited who still works here. */
function attending(state: GameState, s: Scene) {
  return (s.attendees ?? []).filter((id) => !gone(state, id))
}

/** Scenes with someone who left (a 1:1, their DM) are skipped. Bigger meetings go ahead without them. */
function playable(state: GameState, s: Scene) {
  const facts = { ...state, week: weekOf(s) }
  if (!allowed(s, facts)) return false
  if (s.type === 'meeting' && attending(state, s).length < Math.min(2, s.attendees?.length ?? 0)) return false
  const dm = world.channels.find((c) => c.id === s.channel)?.dm
  if (gone(state, dm)) return false
  // Everyone who had a line here has left: there's nothing to show.
  return s.type === 'survey' || !!s.returns || !!s.choices?.length || s.messages.some((b) => allowed(b, facts) && present(state, b))
}

/** The next scene whose conditions hold, starting at `from`. */
function findScene(state: GameState, from: number): number {
  const scenes = currentEpisode(state).scenes
  let i = from
  while (i < scenes.length && !playable(state, scenes[i])) i++
  return i
}

/** The scene that will play after the current one, if any (skipping scenes whose conditions don't hold). */
export function upcoming(state: GameState): Scene | null {
  const scenes = currentEpisode(state).scenes
  return scenes[findScene(state, state.sceneIndex + 1)] ?? null
}

/** Announce a scene: put a time divider in its channel and mark it unread. */
function enterScene(before: GameState, index: number): GameState {
  const s = currentEpisode(before).scenes[index]
  // Whoever comes back is on the team before the scene plays, so their own lines show up.
  const state = s.returns ? rehire(before, s.returns) : before
  let beats = s.messages.filter((b) => allowed(b, { ...state, week: weekOf(s) }) && present(state, b))
  let next: GameState = { ...state, sceneIndex: index, phase: 'waiting', typing: null, meeting: null }
  if (s.effects || s.people) {
    const stats = { ...state.stats }
    for (const k of Object.keys(stats) as StatKey[]) stats[k] = clamp(stats[k] + (s.effects?.[k] ?? 0))
    next = { ...next, stats, scores: applyPeople(state.scores, s.effects?.trust, s.people) }
  }
  next = happen(next, s)
  if (s.deficits) next = { ...next, minds: addDeficits(next.minds, s.deficits) }
  if (s.comments) next = { ...next, pendingComments: [...next.pendingComments, ...weighed(s.comments, state.scores, next.scores)] }
  if (s.away) next = { ...next, away: { ...next.away, ...Object.fromEntries(s.away.map((id) => [id, weekOf(s)])) } }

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
function advance(prev: GameState, from: number): GameState {
  const tick = prev.tick + 1
  let state: GameState = { ...prev, tick, minds: fade(prev.minds, tick) }
  const index = findScene(state, from)
  if (index >= currentEpisode(state).scenes.length) {
    // Furious at the end of the month: they hand in their notice.
    const quit = Object.keys(state.scores).filter((id) => state.minds[id] && stageOf(state.minds[id]) === 'furious')
    const scores = Object.fromEntries(Object.entries(state.scores).filter(([id]) => !quit.includes(id)))
    const events = [...new Set([...state.events, ...quit.map((id) => `${id}_left`)])]
    const done = { ...state, scores, events, quit, screen: 'debrief' as const, meeting: null }
    saveProgress(done)
    return done
  }
  // Nobody acts before the first scene: the player hasn't done anything yet.
  if (from > 0) state = between(state, currentEpisode(state).scenes[prev.sceneIndex], currentEpisode(state).scenes[index])
  return arrive(state, index)
}

/** Announce a scene and open it straight away: nobody should have to click twice to reach it. */
function arrive(state: GameState, index: number): GameState {
  const entered = enterScene(state, index)
  const s = scene(entered)
  if (s.type === 'meeting') return reducer(entered, { type: 'join' })
  if (s.channel && entered.phase === 'waiting') return reducer(entered, { type: 'open', channel: s.channel })
  return entered
}

function addDeficits(minds: Record<string, Mind>, add: Record<string, Need[]>): Record<string, Mind> {
  const next = { ...minds }
  for (const [id, list] of Object.entries(add)) {
    if (next[id]) next[id] = { ...next[id], deficits: [...new Set([...next[id].deficits, ...list])] }
  }
  return next
}

// ---------- Stakeholders ----------

type Level = 'high' | 'mid' | 'low'

/** How a stakeholder feels about you, from the stat(s) they watch. */
function stakeholderLevel(state: GameState, id: string): Level {
  const w = world.cast[id].watches
  // Someone who watches both is only as happy as the weaker of the two.
  const v = w === 'boss' ? state.stats.boss : w === 'delivery' ? state.stats.delivery : Math.min(state.stats.boss, state.stats.delivery)
  return v >= 7 ? 'high' : v >= 4 ? 'mid' : 'low'
}

/** Stakeholders who talked to you this episode: how they feel, and the last thing they actually said. */
export function stakeholders(state: GameState): { id: string; level: Level; quote: string }[] {
  const said = state.said ?? {}
  return Object.entries(world.cast)
    .filter(([id, p]) => p.watches && said[id])
    .map(([id]) => ({ id, level: stakeholderLevel(state, id), quote: said[id] }))
}

/** Remember what people say, so the debrief only quotes real lines. `toYou`: said in a meeting with you or in your DMs,
 *  or on their own (a side-story moment), not chatter aimed at someone else. */
function remember(state: GameState, from: string, text: string, toYou = false): GameState {
  if (!world.cast[from]?.watches && !(from in state.scores)) return state
  const said = { ...state.said, [from]: text }
  return toYou ? { ...state, said, felt: { ...state.felt, [from]: text } } : { ...state, said }
}

/** The week a scene happens in, from its time ("Week 3, Friday 5:00pm"). */
function weekOf(s: Scene): number {
  return Number(/Week (\d+)/.exec(s.time ?? '')?.[1] ?? 0)
}

/** Between scenes, someone on the team may do something on their own, depending on how they feel. */
function between(state: GameState, lastScene: Scene, upcomingScene: Scene): GameState {
  const episode = currentEpisode(state).number
  const channelFor = (id: string, b: Behaviour) =>
    b.channel === 'dm' ? world.channels.find((c) => c.dm === id && (c.joins ?? 1) <= episode)?.id : b.channel
  // Not into the channel you just left or the one the next scene uses: it would read like part of that scene.
  // It shows up under the last scene's date, so whoever was off then still is.
  const off = (id: string) => (state.away?.[id] ?? -1) >= weekOf(lastScene) || !!upcomingScene.away?.includes(id)
  const can = (id: string, b: Behaviour) => {
    const c = channelFor(id, b)
    const shown = (x: string) => x in (state.acted ?? {}) || Object.values(state.minds).some((m) => m.done.includes(x))
    if (shown(b.id) || (b.after && !shown(b.after)) || !allowed(b, { ...state, week: weekOf(upcomingScene) })) return false
    if (b.after && state.acted?.[b.after] === weekOf(upcomingScene)) return false
    if (off(id) || (b.about && (off(b.about) || gone(state, b.about)))) return false
    if (b.stage === 'content' && (lastScene.serious || upcomingScene.serious)) return false
    if (b.praise && state.praised?.[id] === episode) return false
    return id !== state.lastActor && !!c && !!state.channels[c] && c !== lastScene.channel && c !== upcomingScene.channel
  }
  const pick = pickBehaviour(world, state.minds, state.scores, state.seed, can)
  if (!pick) return { ...state, seed: rand(state.seed)[1], lastActor: undefined }
  const { id, b } = pick
  const mind = state.minds[id]
  const channel = channelFor(id, b)!
  const minds = {
    ...state.minds,
    [id]: { ...mind, done: [...mind.done, b.id], known: [...new Set([...mind.known, b.reveals ? (hurt(mind) ?? '') : ''])].filter(Boolean) },
  }
  const name = world.cast[id].name
  const fill = (t: string) => t.replaceAll('{name}', name).replaceAll('{tell}', world.touchy?.[mind.touchy]?.tell ?? '')
  const item: Item = b.narrate
    ? { kind: 'narrate', text: fill(b.narrate) }
    : { kind: 'msg', from: id, text: fill(b.text ?? ''), reactions: [] }
  return {
    ...happen(item.kind === 'msg' ? remember(state, id, item.text, true) : state, b),
    minds,
    seed: pick.seed,
    lastActor: id,
    acted: { ...state.acted, [b.id]: weekOf(upcomingScene) },
    ...(b.praise ? { praised: { ...state.praised, [id]: episode } } : {}),
    channels: { ...state.channels, [channel]: [...state.channels[channel], item] },
    unread: { ...state.unread, [channel]: (state.unread[channel] ?? 0) + 1 },
  }
}

/** Who a choice lands on: who it says, or else whoever is in the scene. */
function audience(state: GameState, s: Scene, to?: Audience): { who: string[]; direct: boolean } {
  const team = Object.keys(state.scores)
  if (to === 'team') return { who: team, direct: false }
  if (to) return { who: to.filter((id) => team.includes(id)), direct: true }
  if (s.type === 'meeting') return { who: (s.attendees ?? []).filter((id) => team.includes(id)), direct: true }
  const dm = world.channels.find((c) => c.id === s.channel)?.dm
  if (dm) return { who: team.includes(dm) ? [dm] : [], direct: true }
  return { who: team, direct: false }
}

/** A choice's needs and touchy subjects land on people, on top of the scores the episode sets. */
function applyFeelings(state: GameState, s: Scene, choice: Choice, scores: Record<string, number>) {
  let minds = choice.deficits ? addDeficits(state.minds, choice.deficits) : state.minds
  const { who, direct } = audience(state, s, choice.to)
  const felt = feel(world.cast, minds, who, choice.needs, choice.says, state.tick, direct)
  minds = felt.minds
  return { minds, scores: applyPeople(scores, 0, felt.delta) }
}

/** Something happened: remember it, so later scenes, messages and side stories can depend on it. */
function happen(state: GameState, x: Happens): GameState {
  return x.event ? { ...state, events: [...new Set([...state.events, x.event])] } : state
}

function applyBeat(state: GameState, beat: Beat): GameState {
  return happen(showBeat(state, beat), beat)
}

function showBeat(state: GameState, beat: Beat): GameState {
  // A line for another channel: it lands there (with an unread badge), and the scene carries on where it was.
  if (beat.in && (beat.in !== state.target || state.meeting)) {
    const posted = applyBeat({ ...state, meeting: null, target: beat.in }, { ...beat, in: undefined })
    const unread = state.active === beat.in && !state.meeting ? state.unread : { ...state.unread, [beat.in]: (state.unread[beat.in] ?? 0) + (beat.react ? 0 : 1) }
    return { ...posted, meeting: state.meeting, target: state.target, typing: state.typing, unread }
  }
  const channel = state.target
  if (state.meeting) {
    const m = state.meeting
    if (beat.narrate) return { ...state, meeting: { ...m, lines: [...m.lines, { from: '', text: beat.narrate, narrate: true }] } }
    // Nobody can click an emoji on a spoken line, so in a call it's something you see them do.
    if (beat.react && beat.by) {
      const text = `${world.cast[beat.by]?.name ?? 'You'}: ${beat.react}`
      return { ...state, meeting: { ...m, lines: [...m.lines, { from: '', text, narrate: true }] } }
    }
    if (beat.from && beat.text) {
      return {
        ...remember(state, beat.from, beat.text, true),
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
  const dm = world.channels.find((c) => c.id === channel)?.dm
  const next = beat.from && beat.text ? remember(state, beat.from, beat.text, dm === beat.from) : state
  return { ...next, typing, channels: { ...state.channels, [channel]: items } }
}

/** How someone looks when you walk into a meeting, before anyone says anything. */
function moodOf(state: GameState, id: string): Mood {
  const mind = state.minds[id]
  if (!mind) return 'neutral'
  const stage = stageOf(mind)
  if (stage === 'angry' || stage === 'furious') return 'angry'
  if (stage === 'frustrated') return 'meh'
  if (stage === 'content' && (state.scores[id] ?? 0) >= 9) return 'happy'
  return 'neutral'
}

export function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'start':
      return advance(stateFor(action.episode, action.seed ?? Date.now() % 2147483647), 0)

    case 'resume':
      return { ...state, screen: 'play' }

    case 'restart':
      return initialState()

    // Back to the episode list. The episode stays where it is, ready to continue.
    case 'title':
      return { ...state, screen: 'title' }

    case 'open': {
      // You can't read other channels in the middle of a meeting. Once it's over, opening one leaves the call.
      if (state.meeting && state.phase !== 'done') return state
      const s = scene(state)
      const next = { ...state, meeting: null, active: action.channel, unread: { ...state.unread, [action.channel]: 0 } }
      if (state.phase === 'waiting' && s.type !== 'meeting' && s.channel === action.channel) return { ...next, phase: 'reveal' }
      return next
    }

    case 'join': {
      const s = scene(state)
      if (s.type !== 'meeting') return state
      const moods = Object.fromEntries(attending(state, s).map((a) => [a, moodOf(state, a)]))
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

      const felt = applyFeelings(state, s, choice, applyPeople(state.scores, effects.trust, choice.people, choice.leaves))
      const scores = felt.scores
      const left = (choice.leaves ?? []).map((id) => `${id}_left`)
      const events = [...new Set([...happen(state, choice).events, ...left])]
      const away = { ...state.away, ...Object.fromEntries((choice.away ?? []).map((id) => [id, weekOf(s)])) }
      const target = (choice.post && choice.post.channel) || state.target
      // Whoever leaves because of this choice still gets their last line, so check who was here before it.
      const reactions = (choice.reactions ?? []).filter((b) => allowed(b, { ...state, events, scores, week: weekOf(s) }) && present(state, b))
      const mine: Beat[] = choice.post === false ? [] : [{ from: 'you', text: (choice.post && choice.post.text) || choice.text }]
      const next: GameState = {
        ...state,
        stats,
        scores,
        minds: felt.minds,
        pendingComments: [...state.pendingComments, ...weighed(choice.comments, state.scores, scores)],
        events,
        away,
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

const ENDINGS: EndingKey[] = ['bad', 'mixed', 'good', 'perfect']
/** What each verdict is worth. Well-meant but not quite right still counts for something. */
const CREDIT: Record<Choice['verdict'], number> = { great: 1, meh: 0.5, oops: 0, ouch: 0 }

/** The team's eNPS at the last pulse of the episode. */
export function finalEnps(state: GameState) {
  return state.surveys.length ? state.surveys[state.surveys.length - 1].enps : state.baseline.enps
}

/**
 * Which ending you get: how well you chose (as a share, because episodes and paths differ in length), kept honest by the
 * team's eNPS. An unhappy team takes one step off a happy ending, a miserable one rules it out, and a happy team never gets the bad one.
 */
export function endingFor(state: GameState): EndingKey {
  const verdicts = currentEpisode(state)
    .scenes.filter((s) => s.choices?.length && s.id in state.picks)
    .map((s) => s.choices![state.picks[s.id]].verdict)
  const share = verdicts.reduce((sum, v) => sum + CREDIT[v], 0) / Math.max(verdicts.length, 1)
  const chose = verdicts.every((v) => v === 'great') ? 3 : share >= 0.6 ? 2 : share >= 0.35 ? 1 : 0
  const team = finalEnps(state)
  if (team <= -50) return ENDINGS[Math.min(chose, 1)]
  if (team < 0 && chose >= 2) return ENDINGS[chose - 1]
  if (team >= 50 && chose === 0) return 'mixed'
  return ENDINGS[chose]
}

/** Shuffle choices differently in every game, so the good answer has no usual spot. The game's seed keeps the order
 *  steady within a scene (and across a reload). */
export function choiceOrder(s: Scene, gameSeed: number): number[] {
  let seed = hash(s.id + gameSeed)
  const order = (s.choices ?? []).map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const [r, next] = rand(seed)
    seed = next
    const j = Math.floor(r * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

/**
 * For writing scenes (dev server only): /?scene=5/release&events=pried,dana_heard opens that scene with those events set,
 * and again after every reload. It opens even if the scene's own conditions don't hold; its lines still check theirs.
 */
export function jumpTo(search: string): GameState | null {
  const params = new URLSearchParams(search)
  const [number, id] = (params.get('scene') ?? '').split('/')
  const ep = episodes.find((e) => e.number === Number(number))
  const index = ep?.scenes.findIndex((s) => s.id === id) ?? -1
  if (!ep || index < 0) return null
  const start = stateFor(ep.id, 1)
  const events = [...new Set([...start.events, ...(params.get('events') ?? '').split(',').filter(Boolean)])]
  return arrive({ ...start, events }, index)
}

export const SAVE_KEY = 'iamem-save-v9'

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
