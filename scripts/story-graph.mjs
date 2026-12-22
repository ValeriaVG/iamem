// The story as a graph, built from world.yaml and the episodes: who says what, what happens where, what
// depends on it later, what's true about people, and which lines talk about the same thing (world.yaml `watch_words:`).
// Used by check-scenarios.mjs (to catch lines that jump ahead of the story) and graph.mjs (to look things up).

const list = (v) => (v === undefined ? [] : [v].flat())
export const conditionsOf = (x) => [...list(x.if), ...list(x.if_any), ...list(x.unless)]
/** The event or name a condition is about: "bruno<7" is about bruno. */
const subject = (c) => String(c).match(/^\w+/)[0]
/** "jordan.senior=path|waiting" as { key, person, field, values }, or null for any other condition. */
export const stateCheck = (c) => {
  const m = /^((\w+)\.(\w+))=([\w|]+)$/.exec(String(c))
  return m && { key: m[1], person: m[2], field: m[3], values: m[4].split('|') }
}
/** What a choice, scene, message or side story makes happen. */
export const makes = (x) => [...list(x.event), ...list(x.leaves).map((id) => `${id}_left`)]

export function buildGraph(world, episodes) {
  const names = Object.entries(world.cast ?? {}).filter(([id]) => id !== 'pulse').map(([id, p]) => [id, new RegExp(`\\b${p.name}\\b`, 'i')])
  const watched = Object.entries(world.watch_words ?? {}).map(([id, f]) => ({ id, ...f, pattern: new RegExp(f.words, 'i') }))
  /** Everything anyone can read, in story order. at: "2/jordan-leads" or "side/otto-fine". */
  const lines = []
  /** Where events happen and get asked about: { event, at, how: 'sets' | 'if' | 'if_any' | 'unless', text } */
  const uses = []
  const order = new Map()
  /** Every way a person's state changes: { key, value, event, at, order }. */
  const changes = []
  /** Every place that asks about someone's state: { key, values, at, how, text }. */
  const stateChecks = []
  const all = [...episodes.flatMap((ep) => ep.scenes ?? []).flatMap((s) => [s, ...(s.messages ?? []), ...(s.choices ?? []).flatMap((c) => [c, ...(c.reactions ?? [])])]), ...(world.behaviours ?? [])]
  /** The events behind a condition: itself, or whatever can put someone in that state. */
  const behind = (c) => {
    const st = stateCheck(c)
    if (!st) return /^\w+$/.test(c) ? [c] : []
    if (st.field === 'here') return st.values.includes('left') ? [`${st.person}_left`] : []
    return [...new Set(all.filter((x) => st.values.includes(x.sets?.[st.key])).map((x) => x.event))]
  }
  /** Every event: { id, at: [scenes], week, order, text, because, participants, affected } as sets. */
  const events = new Map()
  const happen = (ids, at, order_, week, text, links) => {
    for (const id of list(ids)) {
      const e = events.get(id) ?? { id, at: new Set(), week, order: order_, text, because: new Set(), participants: new Set(), affected: new Set() }
      e.at.add(at)
      for (const k of ['because', 'participants', 'affected']) for (const x of links[k] ?? []) if (x && x !== id) e[k].add(x)
      events.set(id, e)
    }
  }
  /** What a line can take for granted: its conditions, and the event behind a state when there's only one way to get there. */
  const given = (x) => conditionsOf(x).flatMap((c) => {
    const st = stateCheck(c)
    const from = st && !st.values.includes(world.states?.[st.person]?.[st.field]?.[0]) ? behind(c) : []
    return from.length === 1 && !list(x.unless).includes(c) ? [c, ...from] : [c]
  })
  /** Events a scene or line depends on (not the ones that hide it, and not score checks). */
  const needs = (x) => [...list(x.if), ...list(x.if_any)].flatMap(behind)
  const touched = (x) => [
    ...Object.keys(x.people ?? {}), ...(x.comments ?? []).map((c) => c.by), ...(x.leaves ?? []), ...Object.keys(x.returns ?? {}),
    ...(x.effects?.trust ? ['team'] : []), ...Object.keys(x.sets ?? {}).map((k) => k.split('.')[0]).filter((id) => world.cast[id]),
  ]

  const addLine = (at, order_, week, kind, by, text, scope) => {
    if (!text) return
    lines.push({
      at, order: order_, week, kind, by, text, scope,
      mentions: names.filter(([id, re]) => id !== by && re.test(text)).map(([id]) => id),
      about: watched.filter((f) => f.pattern.test(text)).map((f) => f.id),
    })
  }
  const addChecks = (at, x, text) => {
    for (const how of ['if', 'if_any', 'unless']) for (const c of list(x[how])) {
      const st = stateCheck(c)
      if (!st) uses.push({ event: subject(c), at, how, text })
      else {
        stateChecks.push({ ...st, at, how, text })
        for (const event of behind(c)) uses.push({ event, at, how, text, state: st.key })
      }
    }
  }
  const addSets = (at, order_, x) => {
    for (const [key, value] of Object.entries(x.sets ?? {})) changes.push({ key, value, event: x.event, at, order: order_ })
  }

  let n = 0
  for (const ep of [...episodes].sort((a, b) => a.number - b.number)) {
    for (const s of ep.scenes ?? []) {
      const at = `${ep.number}/${s.id}`
      order.set(at, ++n)
      const week = Number(/Week (\d+)/.exec(s.time ?? '')?.[1] ?? 0)
      const inScene = given(s)
      addChecks(at, s, 'the whole scene')
      const dm = world.channels?.find((c) => c.id === s.channel)?.dm
      const there = [...(s.attendees ?? []), dm, ...(s.messages ?? []).filter((b) => !b.in).map((b) => b.from)]
      const opening = s.messages?.find((b) => b.narrate || b.text)
      addSets(at, n, s)
      happen(makes(s), at, n, week, opening?.narrate ?? opening?.text ?? s.title ?? '', { because: needs(s), participants: there, affected: touched(s) })
      // What happens in a scene follows from the event the scene itself is, or from what the scene depends on.
      const inherit = makes(s).length ? makes(s) : needs(s)
      const beat = (b, scope) => {
        const text = b.text ?? b.narrate
        addLine(at, n, week, b.narrate ? 'narrator' : 'line', b.from, text, [...scope, ...given(b)])
        addChecks(at, b, text ?? b.react)
        addSets(at, n, b)
        happen(makes(b), at, n, week, text, { because: [...needs(b), ...inherit], participants: [b.from, ...there], affected: touched(b) })
        for (const f of makes(b)) uses.push({ event: f, at, how: 'sets', text })
      }
      for (const c of s.comments ?? []) addLine(at, n, week, 'pulse', c.by, c.text, inScene)
      for (const b of s.messages ?? []) beat(b, inScene)
      for (const f of makes(s)) uses.push({ event: f, at, how: 'sets', text: 'the whole scene' })
      for (const c of s.choices ?? []) {
        const made = makes(c)
        addSets(at, n, c)
        happen(made, at, n, week, `You: ${c.text}`, { because: inherit, participants: ['you', ...there], affected: touched(c) })
        const scope = [...inScene, ...made]
        addLine(at, n, week, 'choice', 'you', c.text, scope)
        for (const f of made) uses.push({ event: f, at, how: 'sets', text: c.text })
        for (const cm of c.comments ?? []) addLine(at, n, week, 'pulse', cm.by, cm.text, scope)
        for (const b of c.reactions ?? []) beat(b, scope)
      }
    }
  }
  for (const b of world.behaviours ?? []) {
    const at = `side/${b.id}`
    addLine(at, null, null, b.narrate ? 'narrator' : 'side', b.who, b.text ?? b.narrate, [...given(b), ...(b.after ? [`side/${b.after}`] : [])])
    addChecks(at, b, b.text ?? b.narrate)
    addSets(at, null, b)
    happen(makes(b), at, null, null, b.text ?? b.narrate, { because: needs(b), participants: [b.who] })
    for (const f of makes(b)) uses.push({ event: f, at, how: 'sets', text: b.text ?? b.narrate })
  }
  const story = [...events.values()].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9))
  return { story, changes, stateChecks, lines, uses, watched, order, behaviours: world.behaviours ?? [] }
}

/** Lines that can't be right: they talk about something before it happened, or to players it never happened to. */
export function wordProblems({ lines, watched, order, behaviours }) {
  const problems = []
  for (const f of watched) {
    const start = f.happens.startsWith('side/') ? behaviours.some((b) => `side/${b.id}` === f.happens) : order.has(f.happens)
    if (!start) problems.push(`event ${f.id}: happens in "${f.happens}", which doesn't exist`)
    const mine = lines.filter((l) => l.about.includes(f.id))
    if (!mine.length) problems.push(`event ${f.id}: no line matches "${f.words}"`)
    for (const l of mine) {
      if (l.at === f.happens) continue
      const quote = `${l.at}: "${l.text.slice(0, 70)}"`
      if (l.order === null) {
        // Side stories can happen in any episode, so they have to wait for something.
        if (!l.scope.length) problems.push(`${quote} is about ${f.id}, but can happen before ${f.happens}: give it an if or after`)
      } else if (f.happens.startsWith('side/')) {
        problems.push(`${quote} is about ${f.id}, which only some players see (${f.happens})`)
      } else if (l.order < order.get(f.happens)) problems.push(`${quote} is about ${f.id} before it happens (${f.happens})`)
      if (f.only_if && !l.scope.includes(f.only_if)) problems.push(`${quote} is about ${f.id}, but doesn't check ${f.only_if}`)
    }
  }
  return problems
}

/** Links that can't work: events with two meanings, states nobody can be in, and checks for something that only happens later. */
export function linkProblems({ story, changes, stateChecks, uses, order }, world) {
  const problems = []
  const byId = new Map(story.map((e) => [e.id, e]))
  for (const { id, at: scenes } of story) {
    const at = [...scenes]
    if (at.length > 1 && !id.endsWith('_left')) problems.push(`event ${id}: happens in ${at.join(' and ')}. One event is one thing that happened: give each its own name, and share what's true afterwards with sets:`)
  }
  const fields = Object.entries(world.states ?? {}).flatMap(([p, fs]) => Object.entries(fs).map(([f, values]) => [`${p}.${f}`, values]))
  const values = new Map(fields)
  for (const [key, all] of fields) {
    const field = key.split('.')[1]
    if (field === 'here') problems.push(`states: ${key} is kept by the engine, so it can't be listed`)
    for (const v of all.slice(1)) if (!changes.some((c) => c.key === key && c.value === v)) problems.push(`states: nothing ever sets ${key} to "${v}"`)
  }
  for (const c of changes) {
    if (!c.event) problems.push(`${c.at}: sets ${c.key} without an event: say what happened`)
    if (!values.get(c.key)?.includes(c.value)) problems.push(`${c.at}: sets ${c.key} to "${c.value}", which isn't in world.yaml states`)
  }
  for (const c of stateChecks) {
    const known = c.field === 'here' && world.cast[c.person] ? ['working', 'away', 'left'] : values.get(c.key)
    if (!known) problems.push(`${c.at}: checks ${c.key}, which isn't in world.yaml states`)
    for (const v of known ? c.values : []) {
      if (!known.includes(v)) problems.push(`${c.at}: ${c.key} is never "${v}". It can be: ${known.join(', ')}`)
      else if (c.how !== 'unless' && c.field !== 'here' && !possible(c.key, c.at, { changes, order }, world).has(v)) problems.push(`${c.at}: ${c.key} can't be "${v}" yet`)
    }
  }
  for (const f of uses) {
    const e = byId.get(f.event)
    // Anyone can quit at the end of an episode, so <person>_left can come from anywhere.
    if (!e || f.state || f.how === 'sets' || f.how === 'unless' || f.event.endsWith('_left') || e.order === null || !order.has(f.at)) continue
    if (order.get(f.at) < e.order) problems.push(`${f.at}: checks ${f.event}, which only happens later (${[...e.at][0]})`)
  }
  return problems
}

/** The values someone's state can have when a scene starts. Side stories can happen any time. */
function possible(key, at, { changes, order }, world) {
  const [person, field] = key.split('.')
  const now = order.get(at)
  return new Set([
    world.states?.[person]?.[field]?.[0],
    ...changes.filter((c) => c.key === key && (now === undefined || c.order === null || c.order < now)).map((c) => c.value),
  ])
}

/** Scenes that have lines for most of the situations someone can be in, but not all of them. */
export function gaps(graph, world) {
  const found = []
  const checks = graph.stateChecks.filter((c) => c.field !== 'here')
  for (const at of graph.order.keys())
    for (const key of new Set(checks.filter((c) => c.at === at).map((c) => c.key))) {
      const here = checks.filter((c) => c.at === at && c.key === key)
      const scene = here.filter((c) => c.text === 'the whole scene')
      const lines = here.filter((c) => c.text !== 'the whole scene')
      let can = [...possible(key, at, graph, world)]
      for (const c of scene) if (c.how !== 'if_any') can = can.filter((v) => c.values.includes(v) === (c.how === 'if'))
      const covered = new Set(lines.flatMap((c) => (c.how === 'unless' ? can.filter((v) => !c.values.includes(v)) : c.values)))
      const missing = can.filter((v) => !covered.has(v))
      if (covered.size >= 3 && missing.length && missing.length < covered.size) found.push(`${at}: has lines for ${key} = ${can.filter((v) => covered.has(v)).join(', ')}, but not ${missing.join(', ')}`)
    }
  return found
}
