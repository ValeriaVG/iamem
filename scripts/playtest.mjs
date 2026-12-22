// Plays the real engine without a browser, thousands of times, and reports what players would run into.
//   npm run playtest                 every episode, in order, by different kinds of player
//   npm run playtest -- 5            each scene of episode 5: how often it plays and in how many versions
//   npm run playtest -- 5 release    every version of one scene, with what led to it
// Read the versions of a scene like a player would: two events that contradict each other show up right there.
import { createServer } from 'vite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [epArg, sceneArg] = process.argv.slice(2)

// The engine keeps progress between episodes in localStorage.
const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }

// Its own cache, so it never gets in the way of a running `npm run dev`.
const cacheDir = mkdtempSync(join(tmpdir(), 'iamem-playtest-'))
const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  cacheDir,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
  logLevel: 'error',
})
try {
  await main(await server.ssrLoadModule('/src/engine.ts'))
} catch (e) {
  console.error(`✗ ${e.message}`)
  process.exitCode = 1
} finally {
  await server.close()
  rmSync(cacheDir, { recursive: true, force: true })
}

async function main({ world, episodes, reducer, initialState, scene, endingFor, finalEnps, stateOf }) {
  // Same dice on every run, so a change in the report comes from a change in the game.
  let seed = 42
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const any = (choices) => Math.floor(rnd() * choices.length)
  const prefer = (...order) => (choices) => {
    for (const v of order) {
      const i = choices.findIndex((c) => c.verdict === v)
      if (i >= 0) return i
    }
    return 0
  }
  const great = prefer('great', 'meh')
  const players = {
    great: { runs: 40, pick: great },
    decent: { runs: 300, pick: (c) => (rnd() < 0.65 ? great(c) : any(c)) },
    meh: { runs: 40, pick: prefer('meh', 'oops', 'ouch') },
    worst: { runs: 40, pick: prefer('ouch', 'oops', 'meh') },
    random: { runs: 600, pick: any },
    'jumps in': { runs: 200, pick: any, fresh: true },
  }

  const target = epArg && episodes.find((e) => e.number === Number(epArg))
  if (epArg && !target) throw new Error(`there's no episode ${epArg}`)
  if (sceneArg && !target.scenes.some((s) => s.id === sceneArg)) {
    throw new Error(`episode ${epArg} has no scene "${sceneArg}". It has: ${target.scenes.map((s) => s.id).join(', ')}`)
  }

  const team = Object.keys(world.cast).filter((id) => typeof world.cast[id].score === 'number')
  const seenScenes = new Map() // scene object -> times played
  const seenLines = new Set() // line objects that were shown to someone
  const absent = new Set() // lines that name someone who has left
  const oddities = new Set() // things that shouldn't happen to any player
  const versions = new Map() // scene object -> Map(what it says -> { lines, count, why: Map })

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  /** When a scene happens, in minutes, so time never runs backwards. */
  const minutes = (sc) => {
    const [, week, day, h, m, half] = /^Week (\d+), (\w+) (\d+):(\d+)(am|pm)$/.exec(sc.time)
    return ((week * 7 + days.indexOf(day)) * 24 + (h % 12) + (half === 'pm' ? 12 : 0)) * 60 + Number(m)
  }

  /** Plays one episode from start to debrief. */
  function play(ep, pick) {
    let s = reducer(initialState(), { type: 'start', episode: ep.id, seed: Math.floor(rnd() * 2 ** 31) })
    let entered = -1
    let before = null
    let awayBefore = undefined
    for (let steps = 0; s.screen === 'play'; steps++) {
      const sc = scene(s)
      if (steps > 5000) throw new Error(`episode ${ep.number} never ends: stuck at "${sc.id}"`)
      if (s.sceneIndex !== entered) {
        // Just arrived: the queue holds everything this scene says before you choose.
        entered = s.sceneIndex
        seenScenes.set(sc, (seenScenes.get(sc) ?? 0) + 1)
        s.queue.forEach((b) => seenLines.add(b))
        if (!s.queue.length && !sc.choices?.length) oddities.add(`episode ${ep.number}, ${sc.id}: can play with nothing in it`)
        if (before && minutes(sc) < minutes(before)) oddities.add(`episode ${ep.number}, ${sc.id} (${sc.time}): plays after ${before.id} (${before.time})`)
        if (before?.choices && sc.choices && minutes(sc) === minutes(before)) oddities.add(`episode ${ep.number}, ${sc.id}: plays right after ${before.id}, at the same time. If it's one or the other, check the first one's event`)
        before = sc
        const facts = { ...s, away: awayBefore, week: Math.floor(minutes(sc) / 60 / 24 / 7) }
        for (const b of s.queue) if (b.from in s.scores && stateOf(`${b.from}.here`, facts) === 'away') oddities.add(`episode ${ep.number}, ${sc.id}: ${b.from} is off this week, but says "${(b.text ?? '').slice(0, 50)}"`)
        naming(ep, sc, s, [...s.queue, ...(sc.choices ?? [])])
        if (ep === target) note(sc, s)
      }
      awayBefore = s.away
      if (s.phase === 'choose') {
        const was = s
        s = reducer(s, { type: 'choose', index: pick(sc.choices) })
        s.queue.forEach((b) => seenLines.add(b))
        naming(ep, sc, was, s.queue)
      } else s = reducer(s, { type: s.phase === 'done' ? 'next' : 'tick' })
    }
    return s
  }

  /** Lines that name a teammate who's gone. Sometimes that's the point, so read them. */
  function naming(ep, sc, s, lines) {
    for (const id of team) {
      if (id in s.scores || (world.cast[id].joins ?? 1) > ep.number) continue
      for (const b of lines) {
        const text = b.narrate ?? b.text ?? ''
        if (new RegExp(`\\b${world.cast[id].name}\\b`, 'i').test(text)) absent.add(`episode ${ep.number}, ${sc.id}: ${id} has left, but "${text.slice(0, 90)}"`)
      }
    }
  }

  function note(sc, s) {
    const asked = [...new Set([sc, ...sc.messages].flatMap((x) => [x.if, x.if_any, x.unless].flat()))].filter(Boolean)
    // The events the scene asks about, and what's true about the people it asks about.
    const states = [...new Set(asked.map((c) => /^(\w+\.\w+)=/.exec(c)?.[1]).filter(Boolean))]
    const facts = { ...s, week: Math.floor(minutes(sc) / 60 / 24 / 7) }
    const facts_ = [...s.events.filter((f) => asked.includes(f)), ...states.map((k) => `${k}=${stateOf(k, facts)}`)].sort()
    const lines = s.queue.filter((b) => !b.survey).map((b) => b.narrate ?? (b.react ? `[${b.by} ${b.react}]` : b.typing ? '' : `${b.from}: ${b.text}`)).filter(Boolean)
    const key = lines.join('\n')
    if (!versions.has(sc)) versions.set(sc, new Map())
    const all = versions.get(sc)
    if (!all.has(key)) all.set(key, { lines, count: 0, why: new Map() })
    const v = all.get(key)
    v.count++
    // Only what the scene asks about tells versions apart; the rest is noise.
    const relevant = facts_.join(' + ') || '(nothing it checks)'
    v.why.set(relevant, (v.why.get(relevant) ?? 0) + 1)
  }

  const report = new Map()
  for (const [who, { runs, pick, fresh }] of Object.entries(players)) {
    for (let i = 0; i < runs; i++) {
      store.clear()
      for (const ep of episodes) {
        if (target && ep.number > target.number) break
        if (fresh) store.clear()
        const s = play(ep, pick)
        const key = `${ep.number}|${who}`
        const r = report.get(key) ?? { n: 0, from: 0, to: 0, quit: 0, endings: {} }
        const ending = endingFor(s)
        r.n++
        r.from += s.baseline.enps
        r.to += finalEnps(s)
        r.quit += s.quit.length
        r.endings[ending] = (r.endings[ending] ?? 0) + 1
        report.set(key, r)
      }
    }
  }

  if (sceneArg) {
    const sc = target.scenes.find((s) => s.id === sceneArg)
    const all = [...(versions.get(sc)?.values() ?? [])].sort((a, b) => b.count - a.count)
    console.log(`Episode ${target.number}, ${sc.id} (${sc.time}): ${all.length} version(s)\n`)
    all.forEach((v, i) => {
      console.log(`── ${i + 1}, seen ${v.count}×`)
      for (const [f, n] of [...v.why].sort((a, b) => b[1] - a[1])) console.log(`   when ${f} (${n}×)`)
      v.lines.forEach((l) => console.log(`     ${l}`))
      console.log('')
    })
    return
  }

  if (target) {
    console.log(`Episode ${target.number}: ${target.title}\n`)
    for (const sc of target.scenes) {
      const n = seenScenes.get(sc) ?? 0
      const kinds = versions.get(sc)?.size ?? 0
      console.log(`  ${sc.id.padEnd(22)} ${String(n).padStart(5)}×  ${kinds} version${kinds === 1 ? '' : 's'}`)
    }
  } else {
    const signed = (n) => (n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`)
    for (const ep of episodes) {
      console.log(`\nEpisode ${ep.number}: ${ep.title}`)
      for (const who of Object.keys(players)) {
        const r = report.get(`${ep.number}|${who}`)
        const ends = ['perfect', 'good', 'mixed', 'bad'].filter((k) => r.endings[k]).map((k) => `${k} ${Math.round((r.endings[k] / r.n) * 100)}%`)
        console.log(`  ${who.padEnd(9)} eNPS ${signed(r.from / r.n).padStart(4)} → ${signed(r.to / r.n).padEnd(4)}  quit ${(r.quit / r.n).toFixed(1)}  ${ends.join(', ')}`)
      }
    }
  }

  if (oddities.size) console.log(`\nLooks wrong:\n${[...oddities].map((o) => `  ! ${o}`).join('\n')}`)

  if (absent.size && target) console.log(`\nNames someone who has left (fine if that's the point):\n${[...absent].filter((a) => a.startsWith(`episode ${target.number},`)).map((a) => `  ? ${a}`).join('\n')}`)

  // Written but never shown to anyone: usually conditions that can't be true together, or a line in a scene that never plays.
  const unseen = []
  for (const ep of target ? [target] : episodes)
    for (const sc of ep.scenes) {
      if (!seenScenes.has(sc)) {
        unseen.push(`episode ${ep.number}, ${sc.id}: the scene never played`)
        continue
      }
      for (const b of [...sc.messages, ...(sc.choices ?? []).flatMap((c) => c.reactions ?? [])]) {
        if (!seenLines.has(b)) unseen.push(`episode ${ep.number}, ${sc.id}: nobody saw "${(b.text ?? b.narrate ?? b.react ?? '').slice(0, 60)}"`)
      }
    }
  console.log(unseen.length ? `\nNever shown (very rare, or impossible):\n${unseen.map((u) => `  ? ${u}`).join('\n')}` : '\nEvery scene and every line was shown to someone.')
}
