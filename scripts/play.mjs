// The game as text, one choice at a time, for blind playtests (by a person or a model): no verdicts, no scores.
//   npm run play -- /tmp/me.json start 1     start episode 1 (progress carries over between episodes, like in the browser)
//   npm run play -- /tmp/me.json 2           pick reply 2
import { createServer } from 'vite'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [file, command, number] = process.argv.slice(2)
if (!file || !command) {
  console.error('Usage: npm run play -- <save file> start <episode>   or   npm run play -- <save file> <reply number>')
  process.exit(1)
}
const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { storage: {}, state: null }
globalThis.localStorage = { getItem: (k) => saved.storage[k] ?? null, setItem: (k, v) => (saved.storage[k] = v) }

const cacheDir = mkdtempSync(join(tmpdir(), 'iamem-play-'))
const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  cacheDir,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
  logLevel: 'error',
})
try {
  run(await server.ssrLoadModule('/src/engine.ts'))
  writeFileSync(file, JSON.stringify(saved))
} catch (e) {
  console.error(`✗ ${e.message}`)
  process.exitCode = 1
} finally {
  await server.close()
  rmSync(cacheDir, { recursive: true, force: true })
}

function run({ world, episodes, reducer, initialState, scene, choiceOrder, endingFor, finalEnps, stakeholders }) {
  const name = (id) => (id === 'you' ? 'You' : world.cast[id].name)
  const where = (id) => {
    const c = world.channels.find((x) => x.id === id)
    return c.dm ? `DM with ${c.name}` : `#${c.name}`
  }
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`)
  let s = saved.state
  let place = ''
  const say = (at, text) => {
    if (at !== place) console.log(`\n[${at}]`)
    place = at
    console.log(text)
  }

  /** One step of the game, printing whatever it put on screen. */
  function step(action) {
    const before = s
    s = reducer(s, action)
    // The scene's own channel last: what happened elsewhere came first.
    for (const [id, items] of Object.entries(s.channels).sort(([a], [b]) => (a === s.target) - (b === s.target))) {
      const old = before.channels[id] ?? []
      items.forEach((it, i) => {
        const was = old[i]
        if (!was && it.kind === 'time') say(where(id), `--- ${it.text} ---`)
        if (!was && it.kind === 'narrate') say(where(id), `(${it.text})`)
        if (!was && it.kind === 'msg') say(where(id), `${name(it.from)}: ${it.text}`)
        if (!was && it.kind === 'survey') {
          const r = it.result
          say(where(id), `Team eNPS ${signed(r.enps)} (was ${signed(r.previous)}). Anonymous comments:`)
          r.comments.forEach((c) => console.log(`  - "${c}"`))
        }
        if (it.kind === 'msg') {
          const count = (x) => (x?.reactions ?? []).flatMap((r) => r.by.map((by) => `${by} ${r.emoji}`))
          for (const r of count(it).filter((x) => !count(was).includes(x))) {
            const [by, emoji] = r.split(' ')
            say(where(id), `  ${name(by)} reacted ${emoji}`)
          }
        }
      })
    }
    if (s.meeting) {
      const at = `Meeting: ${scene(s).title}`
      if (s.sceneIndex !== before.sceneIndex || !before.meeting) say(at, `--- ${scene(s).time} ---`)
      const from = s.sceneIndex === before.sceneIndex ? (before.meeting?.lines.length ?? 0) : 0
      for (const l of s.meeting.lines.slice(from)) say(at, l.narrate ? `(${l.text})` : `${name(l.from)}: ${l.text}`)
    }
  }

  if (command === 'start') {
    const ep = episodes.find((e) => e.number === Number(number))
    if (!ep) throw new Error(`there's no episode ${number}`)
    console.log(`EPISODE ${ep.number}: ${ep.title}\n${ep.blurb}`)
    s = initialState()
    step({ type: 'start', episode: ep.id, seed: Math.floor(Math.random() * 2147483647) })
  } else {
    if (s?.phase !== 'choose' || s.screen !== 'play') throw new Error('nothing to reply to: start an episode first')
    const order = choiceOrder(scene(s), s.seed)
    if (order[Number(command) - 1] === undefined) throw new Error(`pick a reply from 1 to ${order.length}`)
    step({ type: 'choose', index: order[Number(command) - 1] })
  }
  while (s.screen === 'play' && s.phase !== 'choose') step({ type: s.phase === 'done' ? 'next' : 'tick' })
  saved.state = s

  if (s.screen === 'play') {
    console.log('\nYour reply:')
    choiceOrder(scene(s), s.seed).forEach((c, i) => console.log(`  ${i + 1}. ${scene(s).choices[c].text}`))
    return
  }
  const ep = episodes.find((e) => e.id === s.episodeId)
  const ending = ep.endings[endingFor(s)]
  console.log(`\n=== END OF EPISODE ${ep.number}: ${ending.title} ===\n${ending.text}`)
  console.log(`Team eNPS: ${signed(s.baseline.enps)} -> ${signed(finalEnps(s))}`)
  for (const id of [...Object.keys(s.scores), ...s.quit]) {
    const quote = s.felt?.[id] ?? s.said?.[id]
    console.log(`  ${name(id)}${s.quit.includes(id) ? ' (handed in their notice)' : ''}: ${quote ? `"${quote}"` : "didn't say a word to you this month"}`)
  }
  for (const p of stakeholders(s)) console.log(`  ${name(p.id)}: "${p.quote}"`)
}
