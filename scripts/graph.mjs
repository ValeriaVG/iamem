// Look up how the story hangs together. Everything comes from the YAML files, so it's always up to date.
//   npm run graph                       loose ends: things that happened and never came up again
//   npm run graph -- jordan             a person: everything that happened to them, in order, and what it led to
//   npm run graph -- jordan.senior      one thing that can be true about a person or project: what changes it, and what depends on it
//   npm run graph -- leaked_keys        an event: why it happened, who was there, who it affected, what came of it
//   npm run graph -- 2/jordan-leads     a scene (or side/otto-fine): the events it depends on and makes happen
import { readFileSync, readdirSync } from 'node:fs'
import { parse } from 'yaml'
import { buildGraph } from './story-graph.mjs'

const root = new URL('../src/scenarios/', import.meta.url)
const read = (url) => parse(readFileSync(url, 'utf8'))
const world = read(new URL('world.yaml', root))
const dir = new URL('episodes/', root)
const episodes = readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => read(new URL(f, dir)))
const g = buildGraph(world, episodes)
const byId = new Map(g.story.map((e) => [e.id, e]))

const query = process.argv[2]
const short = (t = '', n = 90) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)
const when = (e) => (e.week ? `week ${e.week}` : 'any time').padEnd(9)
const people = (set) => [...set].join(', ')
const ledTo = (id) => g.story.filter((e) => e.because.has(id))
/** Everything that checks this event: scenes and single lines. */
const usedBy = (id) => g.uses.filter((f) => f.event === id && f.how !== 'sets')
const hides = { if: '', if_any: '', unless: ' (hidden by it)' }

/** What can be true about someone: each value, the events that lead to it and the scenes that ask about it. */
function showState(key) {
  const [person, field] = key.split('.')
  console.log(key)
  for (const [i, value] of world.states[person][field].entries()) {
    const from = new Set([...(i ? [] : ['at the start']), ...g.changes.filter((c) => c.key === key && c.value === value).map((c) => `${c.event} (${c.at})`)])
    const asked = new Set(g.stateChecks.filter((c) => c.key === key && c.how !== 'unless' && c.values.includes(value)).map((c) => c.at))
    console.log(`  ${value.padEnd(15)} ${[...from].join(', ')}${asked.size ? `\n${' '.repeat(18)}→ ${[...asked].join(', ')}` : ''}`)
  }
}

function tree(id, indent = '', seen = new Set()) {
  for (const e of ledTo(id)) {
    console.log(`${indent}└ ${when(e)} ${e.id}${e.affected.size ? `  affects ${people(e.affected)}` : ''}`)
    if (!seen.has(e.id)) tree(e.id, `${indent}  `, new Set([...seen, e.id]))
  }
}
const uses = (id) => {
  const rows = [...new Set(usedBy(id).map((f) => `  ${f.at.padEnd(24)} ${short(f.text, 80)}${hides[f.how]}`))]
  if (rows.length) console.log(`\nComes up in:\n${rows.join('\n')}`)
  else if (!ledTo(id).length) console.log('\nNothing ever comes of it: a loose end you could pick up.')
}

if (!query) {
  console.log('Loose ends (they happened, and nothing later depends on them):')
  for (const e of g.story) if (!usedBy(e.id).length && !ledTo(e.id).length) console.log(`  ${when(e)} ${e.id.padEnd(24)} ${short(e.text, 80)}`)
} else if (world.cast[query]) {
  const p = world.cast[query]
  console.log(`${p.name}, ${p.role}\n`)
  for (const field of Object.keys(world.states?.[query] ?? {})) {
    showState(`${query}.${field}`)
    console.log('')
  }
  for (const e of g.story) {
    const roles = [e.participants.has(query) && 'was there', e.affected.has(query) && 'affected', !e.affected.has(query) && e.affected.has('team') && 'affected with the team'].filter(Boolean)
    if (!roles.length) continue
    const next = [...new Set([...ledTo(e.id).map((x) => x.id), ...usedBy(e.id).filter((f) => f.how !== 'unless').map((f) => f.at)])]
    console.log(`${when(e)} ${e.id}  (${roles.join(', ')})\n          ${short(e.text)}\n          ${next.length ? `→ ${next.join(', ')}` : '→ nothing yet'}`)
  }
} else if (world.states?.[query.split('.')[0]]?.[query.split('.')[1]]) {
  showState(query)
} else if (byId.has(query)) {
  const e = byId.get(query)
  console.log(`${e.id}: ${when(e).trim()}, ${[...e.at].join(' or ')}\n  ${short(e.text, 200)}`)
  if (e.because.size) console.log(`  because of:  ${people(e.because)}`)
  if (e.participants.size) console.log(`  was there:   ${people(e.participants)}`)
  if (e.affected.size) console.log(`  affected:    ${people(e.affected)}`)
  if (ledTo(query).length) console.log('\nLed to:')
  tree(query, '  ')
  uses(query)
} else if (g.order.has(query) || g.lines.some((l) => l.at === query)) {
  const here = g.uses.filter((f) => f.at === query)
  console.log(query)
  for (const id of new Set(here.filter((f) => f.how !== 'sets').map((f) => f.event))) console.log(`  depends on  ${id.padEnd(24)} ${short(byId.get(id)?.text, 70)}`)
  for (const id of new Set(here.filter((f) => f.how === 'sets').map((f) => f.event))) console.log(`  makes happen  ${id.padEnd(22)} ${short(byId.get(id)?.text, 70)}`)
} else if (world.states?.[query]) {
  for (const field of Object.keys(world.states[query])) showState(`${query}.${field}`)
} else {
  console.error(`Nothing called "${query}". Try a person (dana), a state (jordan.senior), an event (leaked_keys) or a scene (2/jordan-leads).`)
  process.exitCode = 1
}
