// Checks every scenario file: valid YAML, known cast members, known channels, valid verdicts.
// Run with: npm run check
import { readFileSync, readdirSync } from 'node:fs'
import { parse } from 'yaml'

const dir = new URL('../src/scenarios/', import.meta.url)
const verdicts = new Set(['great', 'meh', 'oops', 'ouch'])
const stats = new Set(['trust', 'delivery', 'boss', 'energy'])
// trust is added to every team member's eNPS score; the rest are your own stats
let problems = 0
const fail = (file, msg) => {
  problems++
  console.error(`✗ ${file}: ${msg}`)
}

for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml'))) {
  let ep
  try {
    ep = parse(readFileSync(new URL(file, dir), 'utf8'))
  } catch (e) {
    fail(file, e.message.split('\n')[0])
    continue
  }
  const people = new Set([...Object.keys(ep.cast ?? {}), 'you'])
  const channels = new Set((ep.channels ?? []).map((c) => c.id))
  const checkBeat = (where, b) => {
    for (const k of ['from', 'by', 'typing']) if (b[k] && !people.has(b[k])) fail(file, `${where}: unknown person "${b[k]}"`)
  }
  for (const s of ep.scenes ?? []) {
    const where = `scene ${s.id}`
    if (s.type === 'chat' && !channels.has(s.channel)) fail(file, `${where}: unknown channel "${s.channel}"`)
    if (s.type === 'meeting') for (const a of s.attendees ?? []) if (!people.has(a)) fail(file, `${where}: unknown attendee "${a}"`)
    if (s.type === 'survey') {
      if (!channels.has(s.channel)) fail(file, `${where}: unknown channel "${s.channel}"`)
    } else {
      if (!s.lesson) fail(file, `${where}: missing lesson`)
      if (!s.choices?.length) fail(file, `${where}: needs at least one choice`)
    }
    s.messages?.forEach((b) => checkBeat(where, b))
    s.choices?.forEach((c, i) => {
      const w = `${where}, choice ${i + 1}`
      if (!verdicts.has(c.verdict)) fail(file, `${w}: verdict must be great, meh, oops or ouch`)
      if (!c.why) fail(file, `${w}: missing why`)
      for (const k of Object.keys(c.effects ?? {})) if (!stats.has(k)) fail(file, `${w}: unknown effect "${k}"`)
      if (c.post?.channel && !channels.has(c.post.channel)) fail(file, `${w}: unknown channel "${c.post.channel}"`)
      c.reactions?.forEach((b) => checkBeat(w, b))
      for (const id of Object.keys(c.people ?? {})) if (!(ep.cast[id]?.score >= 0)) fail(file, `${w}: "${id}" has no score, so isn't on the team`)
      for (const cm of c.comments ?? []) if (!people.has(cm.by)) fail(file, `${w}: unknown comment author "${cm.by}"`)
    })
  }
  if (!problems) console.log(`✓ ${file}: ${ep.scenes.length} scenes`)
}
process.exit(problems ? 1 : 0)
