// Checks the world file and every episode: valid YAML, known people and channels, valid verdicts and conditions.
// Run with: npm run check
import { readFileSync, readdirSync } from 'node:fs'
import { parse } from 'yaml'

const root = new URL('../src/scenarios/', import.meta.url)
const verdicts = new Set(['great', 'meh', 'oops', 'ouch'])
// trust is added to every team member's eNPS score; the rest are your own stats
const stats = new Set(['trust', 'delivery', 'boss', 'energy'])
let problems = 0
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

const dir = new URL('episodes/', root)
const files = readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()
const episodes = files.map((f) => [f, read(new URL(f, dir), f)]).filter(([, ep]) => ep)

// Flags set anywhere, so conditions can be checked for typos. Later episodes can use earlier flags.
const setFlags = new Set()
for (const [, ep] of episodes)
  for (const s of ep.scenes ?? [])
    for (const c of s.choices ?? []) {
      for (const f of c.flags ?? []) setFlags.add(f)
      for (const id of c.leaves ?? []) setFlags.add(`${id}_left`)
    }

const conditionList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v])
const checkConditions = (file, where, item) => {
  for (const c of [...conditionList(item.if), ...conditionList(item.if_any), ...conditionList(item.unless)]) {
    const score = String(c).match(/^(\w+)\s*(<=|>=|<|>|=)\s*(\d+)$/)
    if (score) {
      if (!team.has(score[1])) fail(file, `${where}: "${score[1]}" in "${c}" has no score`)
    } else if (!setFlags.has(c)) {
      fail(file, `${where}: condition "${c}" is never set by any choice (typo?)`)
    }
  }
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
    if (s.choices?.length && !s.lesson) fail(file, `${where}: has choices but no lesson`)
    for (const k of Object.keys(s.effects ?? {})) if (!stats.has(k)) fail(file, `${where}: unknown effect "${k}"`)
    for (const id of Object.keys(s.people ?? {})) if (!team.has(id)) fail(file, `${where}: "${id}" isn't on the team`)
    s.messages?.forEach((b) => checkBeat(where, b))
    s.choices?.forEach((c, i) => {
      const w = `${where}, choice ${i + 1}`
      if (!verdicts.has(c.verdict)) fail(file, `${w}: verdict must be great, meh, oops or ouch`)
      if (!c.why) fail(file, `${w}: missing why`)
      for (const k of Object.keys(c.effects ?? {})) if (!stats.has(k)) fail(file, `${w}: unknown effect "${k}"`)
      for (const id of Object.keys(c.people ?? {})) if (!team.has(id)) fail(file, `${w}: "${id}" has no score, so isn't on the team`)
      for (const id of c.leaves ?? []) if (!team.has(id)) fail(file, `${w}: "${id}" can't leave, they're not on the team`)
      for (const cm of c.comments ?? []) if (!people.has(cm.by)) fail(file, `${w}: unknown comment author "${cm.by}"`)
      if (c.post?.channel && !channels.has(c.post.channel)) fail(file, `${w}: unknown channel "${c.post.channel}"`)
      c.reactions?.forEach((b) => checkBeat(w, b))
    })
  }
  if (problems === before) console.log(`✓ ${file}: episode ${ep.number}, ${ep.scenes.length} scenes`)
}
process.exit(problems ? 1 : 0)
