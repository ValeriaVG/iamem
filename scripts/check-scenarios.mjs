// Checks the world file and every episode: valid YAML, known people and channels, valid verdicts and conditions.
// Run with: npm run check
import { readFileSync, readdirSync } from 'node:fs'
import { parse } from 'yaml'
import { buildGraph, wordProblems, gaps, linkProblems, makes, stateCheck } from './story-graph.mjs'

const root = new URL('../src/scenarios/', import.meta.url)
const verdicts = new Set(['great', 'meh', 'oops', 'ouch'])
// trust is added to every team member's eNPS score; the rest are your own stats
const stats = new Set(['trust', 'delivery', 'boss'])
let problems = 0
const notes = []
const fail = (file, msg) => {
  problems++
  console.error(`✗ ${file}: ${msg}`)
}

const read = (url, file) => {
  try {
    return parse(readFileSync(url, 'utf8'))
  } catch (e) {
    fail(file, e.message.split('\n')[0])
    return null
  }
}

const world = read(new URL('world.yaml', root), 'world.yaml') ?? {}
const people = new Set([...Object.keys(world.cast ?? {}), 'you'])
const team = new Set(Object.entries(world.cast ?? {}).filter(([, p]) => typeof p.score === 'number').map(([id]) => id))
const channels = new Set((world.channels ?? []).map((c) => c.id))

// Personality: see the notes at the top of world.yaml.
const needs = new Set(['purpose', 'credit', 'freedom', 'adoption', 'warmth', 'space', 'fear', 'time', 'knowledge'])
const deficits = new Set(['fear', 'time', 'knowledge'])
const stages = new Set(['content', 'subtle', 'frustrated', 'angry', 'furious'])
const touchy = new Set(Object.keys(world.touchy ?? {}))
for (const [id, p] of Object.entries(world.cast ?? {})) {
  if (p.drive && !['goal', 'vision'].includes(p.drive)) fail('world.yaml', `${id}: drive must be goal or vision`)
  if (p.distance && !['close', 'distant'].includes(p.distance)) fail('world.yaml', `${id}: distance must be close or distant`)
  if (p.touchy && !touchy.has(p.touchy)) fail('world.yaml', `${id}: unknown touchy subject "${p.touchy}"`)
}
for (const k of Object.keys(world.survey_hints ?? {})) if (!needs.has(k) && k !== 'touchy') fail('world.yaml', `survey_hints: unknown need "${k}"`)
for (const [k, t] of Object.entries(world.touchy ?? {})) if (!t?.tell) fail('world.yaml', `touchy.${k}: needs a tell`)
const behaviourIds = new Set()
for (const b of world.behaviours ?? []) {
  const w = `behaviour ${b.id ?? '(no id)'}`
  if (!b.id) fail('world.yaml', `${w}: needs an id`)
  if (behaviourIds.has(b.id)) fail('world.yaml', `${w}: id used twice`)
  behaviourIds.add(b.id)
  for (const st of [b.stage].flat()) if (!stages.has(st)) fail('world.yaml', `${w}: unknown stage "${st}"`)
  if (b.need && !needs.has(b.need) && b.need !== 'touchy') fail('world.yaml', `${w}: unknown need "${b.need}"`)
  if (b.who && !team.has(b.who)) fail('world.yaml', `${w}: "${b.who}" isn't on the team`)
  if (b.about && !team.has(b.about)) fail('world.yaml', `${w}: about "${b.about}", who isn't on the team`)
  if (b.stage === 'content' && b.text && !b.who) fail('world.yaml', `${w}: a happy message needs a who, so it always sounds like the same person`)
  if (b.channel !== 'dm' && !channels.has(b.channel)) fail('world.yaml', `${w}: unknown channel "${b.channel}"`)
  if (!b.text && !b.narrate) fail('world.yaml', `${w}: needs text or narrate`)
  if (b.trust && !/^(<=|>=|<|>|=)\s*\d+$/.test(b.trust)) fail('world.yaml', `${w}: trust should look like ">=8"`)
}
const checkDeficits = (file, where, d) => {
  for (const [id, list] of Object.entries(d ?? {})) {
    if (!team.has(id)) fail(file, `${where}: deficits for "${id}", who isn't on the team`)
    for (const n of list ?? []) if (!deficits.has(n)) fail(file, `${where}: "${n}" isn't a deficit (fear, time, knowledge)`)
  }
}

const dir = new URL('episodes/', root)
const files = readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()
const episodes = files.map((f) => [f, read(new URL(f, dir), f)]).filter(([, ep]) => ep)

// Everything that can happen, so conditions can be checked for typos.
// Anyone on the team can quit (furious at the end of an episode), so <id>_left exists for all of them.
const happens = new Set([...team].map((id) => `${id}_left`))
for (const [, ep] of episodes)
  for (const s of ep.scenes ?? []) {
    for (const x of [s, ...(s.messages ?? []), ...(s.choices ?? []).flatMap((c) => c.reactions ?? [])]) for (const f of makes(x)) happens.add(f)
    for (const c of s.choices ?? []) for (const f of makes(c)) happens.add(f)
  }
for (const b of world.behaviours ?? []) for (const f of makes(b)) happens.add(f)

const conditionList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v])
const checkConditions = (file, where, item) => {
  if (item.flags) fail(file, `${where}: use event: instead of flags:, one per choice or scene, and sets: for what it changes`)
  for (const id of conditionList(item.with)) if (!team.has(id)) fail(file, `${where}: with "${id}", who isn't on the team`)
  for (const c of [...conditionList(item.if), ...conditionList(item.if_any), ...conditionList(item.unless)]) {
    if (stateCheck(c)) continue // checked with the whole story, below
    if (String(c).includes('.')) fail(file, `${where}: "${c}" should look like jordan.senior=checklist, without spaces`)
    if (/_left$/.test(c)) fail(file, `${where}: "${c}": use with: [${c.slice(0, -5)}], or ${c.slice(0, -5)}.here=left`)
    const score = String(c).match(/^(\w+)\s*(<=|>=|<|>|=)\s*(-?\d+)$/)
    if (score) {
      if (!team.has(score[1]) && !['enps', 'last_enps'].includes(score[1])) fail(file, `${where}: "${score[1]}" in "${c}" has no score`)
    } else if (!happens.has(c)) {
      fail(file, `${where}: condition "${c}" never happens (typo?)`)
    }
  }
}

// Behaviours can use conditions too, and `after:` another behaviour.
for (const b of world.behaviours ?? []) {
  checkConditions('world.yaml', `behaviour ${b.id}`, b)
  if (b.after && !behaviourIds.has(b.after)) fail('world.yaml', `behaviour ${b.id}: after "${b.after}", which doesn't exist`)
}

const numbers = new Set()
for (const [file, ep] of episodes) {
  if (!ep.id || typeof ep.number !== 'number') fail(file, 'needs an id and a number')
  if (numbers.has(ep.number)) fail(file, `episode number ${ep.number} is used twice`)
  numbers.add(ep.number)
  for (const id of Object.keys(ep.start_scores ?? {})) if (!team.has(id)) fail(file, `start_scores: "${id}" isn't on the team`)
  for (const k of ['perfect', 'good', 'mixed', 'bad']) if (!ep.endings?.[k]?.title) fail(file, `missing endings.${k}`)

  const checkBeat = (where, b) => {
    for (const k of ['from', 'by', 'typing']) if (b[k] && !people.has(b[k])) fail(file, `${where}: unknown person "${b[k]}"`)
    if (b.in && !channels.has(b.in)) fail(file, `${where}: unknown channel "${b.in}"`)
    checkConditions(file, where, b)
  }
  const before = problems
  for (const s of ep.scenes ?? []) {
    const where = `scene ${s.id}`
    checkConditions(file, where, s)
    if (s.type === 'meeting') {
      for (const a of s.attendees ?? []) if (!people.has(a)) fail(file, `${where}: unknown attendee "${a}"`)
    } else if (!channels.has(s.channel)) {
      fail(file, `${where}: unknown channel "${s.channel}"`)
    }
    for (const k of Object.keys(s.effects ?? {})) if (!stats.has(k)) fail(file, `${where}: unknown effect "${k}"`)
    for (const id of s.away ?? []) if (!team.has(id)) fail(file, `${where}: "${id}" can't be away, they're not on the team`)
    for (const id of Object.keys(s.returns ?? {})) if (!team.has(id)) fail(file, `${where}: "${id}" can't come back, they were never on the team`)
    for (const cm of s.comments ?? []) if (!people.has(cm.by)) fail(file, `${where}: unknown comment author "${cm.by}"`)
    for (const id of Object.keys(s.people ?? {})) if (!team.has(id)) fail(file, `${where}: "${id}" isn't on the team`)
    checkDeficits(file, where, s.deficits)
    s.messages?.forEach((b) => checkBeat(where, b))
    s.choices?.forEach((c, i) => {
      const w = `${where}, choice ${i + 1}`
      if (!verdicts.has(c.verdict)) fail(file, `${w}: verdict must be great, meh, oops or ouch`)
      for (const k of Object.keys(c.effects ?? {})) if (!stats.has(k)) fail(file, `${w}: unknown effect "${k}"`)
      for (const id of Object.keys(c.people ?? {})) if (!team.has(id)) fail(file, `${w}: "${id}" has no score, so isn't on the team`)
      for (const id of c.leaves ?? []) if (!team.has(id)) fail(file, `${w}: "${id}" can't leave, they're not on the team`)
      for (const id of c.away ?? []) if (!team.has(id)) fail(file, `${w}: "${id}" can't be away, they're not on the team`)
      for (const cm of c.comments ?? []) if (!people.has(cm.by)) fail(file, `${w}: unknown comment author "${cm.by}"`)
      if (c.post?.channel && !channels.has(c.post.channel)) fail(file, `${w}: unknown channel "${c.post.channel}"`)
      for (const [k, v] of Object.entries(c.needs ?? {})) {
        if (!needs.has(k)) fail(file, `${w}: unknown need "${k}"`)
        if (typeof v !== 'number') fail(file, `${w}: needs.${k} should be a number like 1 or -1`)
      }
      for (const t of c.says ?? []) if (!touchy.has(t)) fail(file, `${w}: unknown touchy subject "${t}"`)
      if (c.to !== undefined && c.to !== 'team') for (const id of [c.to].flat()) if (!team.has(id)) fail(file, `${w}: to: "${id}" isn't on the team`)
      checkDeficits(file, w, c.deficits)
      if (c.flags) fail(file, `${w}: use event: instead of flags:, and sets: for what it changes`)
      c.reactions?.forEach((b) => checkBeat(w, b))
    })
  }
  // Comments only show up in a pulse survey, so after the last one of the episode nobody reads them.
  const scenes = ep.scenes ?? []
  const lastPulse = scenes.findLastIndex((s) => s.type === 'survey')
  if (lastPulse < 0) fail(file, 'has no survey scene, so the debrief has no eNPS')
  for (const s of scenes.slice(lastPulse + 1))
    if (s.comments?.length || s.choices?.some((c) => c.comments?.length)) fail(file, `scene ${s.id}: comments after the last pulse are never shown`)
  const ids = scenes.map((s) => s.id)
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) fail(file, `scene id "${id}" is used twice`)
  // The top bar, and who's off this week, are read from the time.
  for (const s of scenes) {
    if (!/^Week \d+, (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d+:\d+(am|pm)$/.test(s.time ?? '')) fail(file, `scene ${s.id}: time should look like "Week 3, Friday 5:00pm"`)
  }
  if (problems === before) console.log(`✓ ${file}: episode ${ep.number}, ${ep.scenes.length} scenes`)
}

// Lines that talk about an event too early, or to players it never happened to (world.yaml watch_words).
const graph = buildGraph(world, episodes.map(([, ep]) => ep))
for (const p of wordProblems(graph)) fail('story', p)
for (const p of linkProblems(graph, world)) fail('story', p)
// A side story that names a teammate shouldn't happen while that teammate is away.
for (const l of graph.lines.filter((x) => x.at.startsWith('side/'))) {
  const b = graph.behaviours.find((x) => `side/${x.id}` === l.at)
  for (const id of l.mentions.filter((x) => team.has(x) && x !== b.who && x !== b.about)) fail('world.yaml', `behaviour ${b.id}: mentions ${id}, so it needs about: ${id}`)
}

// The weeks count from the player's first day, and that can be any day of the year. Only the time dividers show them.
const calendar = /\bweek \d+|\bmonth (one|two|three|four|five|six|seven|eight|nine|\d+)\b|\b(one|two|three|four|five|six|\d+)[- ]months?[- ](in|pulse)\b|\bQ[1-4]\b|\b(january|february|march|april|june|july|august|september|october|november|december|christmas)\b/i
for (const l of graph.lines) {
  const m = calendar.exec(l.text)
  if (m) fail('story', `${l.at}: "${m[0]}" - nobody at Snackbox counts from the player's first day, and the player can start any time of year`)
}

// Not wrong, but worth a look: scenes with lines for most of someone's situations, and things that never come up again.
const used = new Set([...graph.uses.filter((f) => f.how !== 'sets').map((f) => f.event), ...graph.story.flatMap((e) => [...e.because])])
notes.push(...gaps(graph, world))
const loose = graph.story.filter((e) => !used.has(e.id)).length
if (loose) notes.push(`${loose} things happen and never come up again: see them with npm run graph`)
for (const n of notes) console.log(`· ${n}`)

process.exit(problems ? 1 : 0)
