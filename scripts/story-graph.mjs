// The story as a graph, built from world.yaml and the episodes: who says what, which choice sets which flag, what
// checks it later, who gets mentioned, and which lines talk about the same event (world.yaml `watch_words:`).
// Used by check-scenarios.mjs (to catch lines that jump ahead of the story) and graph.mjs (to look things up).

const list = (v) => (v === undefined ? [] : [v].flat())
export const conditionsOf = (x) => [...list(x.if), ...list(x.if_any), ...list(x.unless)]
/** The flag or name a condition is about: "bruno<7" is about bruno. */
const subject = (c) => String(c).match(/^\w+/)[0]

export function buildGraph(world, episodes) {
  const names = Object.entries(world.cast ?? {}).filter(([id]) => id !== 'pulse').map(([id, p]) => [id, new RegExp(`\\b${p.name}\\b`, 'i')])
  const events = Object.entries(world.watch_words ?? {}).map(([id, f]) => ({ id, ...f, pattern: new RegExp(f.words, 'i') }))
  /** Everything anyone can read, in story order. at: "2/jordan-leads" or "side/otto-fine". */
  const lines = []
  /** { flag, at, how: 'sets' | 'if' | 'if_any' | 'unless', text } */
  const flags = []
  const order = new Map()
  /** Every flag as an event: { id, at: [scenes], week, order, text, because, participants, affected } as sets. */
  const events_ = new Map()
  const happen = (ids, at, order_, week, text, links) => {
    for (const id of list(ids)) {
      const e = events_.get(id) ?? { id, at: new Set(), week, order: order_, text, because: new Set(), participants: new Set(), affected: new Set() }
      e.at.add(at)
      for (const k of ['because', 'participants', 'affected']) for (const x of links[k] ?? []) if (x && x !== id) e[k].add(x)
      events_.set(id, e)
    }
  }
  /** Flags a scene or line depends on (not the ones that hide it, and not score checks). */
  const needs = (x) => [...list(x.if), ...list(x.if_any)].filter((c) => /^\w+$/.test(c))
  const touched = (x) => [
    ...Object.keys(x.people ?? {}), ...(x.comments ?? []).map((c) => c.by), ...(x.leaves ?? []), ...Object.keys(x.returns ?? {}),
    ...(x.effects?.trust ? ['team'] : []),
  ]

  const addLine = (at, order_, week, kind, by, text, scope) => {
    if (!text) return
    lines.push({
      at, order: order_, week, kind, by, text, scope,
      mentions: names.filter(([id, re]) => id !== by && re.test(text)).map(([id]) => id),
      events: events.filter((f) => f.pattern.test(text)).map((f) => f.id),
    })
  }
  const addChecks = (at, x, text) => {
    for (const how of ['if', 'if_any', 'unless']) for (const c of list(x[how])) flags.push({ flag: subject(c), at, how, text })
  }

  let n = 0
  for (const ep of [...episodes].sort((a, b) => a.number - b.number)) {
    for (const s of ep.scenes ?? []) {
      const at = `${ep.number}/${s.id}`
      order.set(at, ++n)
      const week = Number(/Week (\d+)/.exec(s.time ?? '')?.[1] ?? 0)
      const inScene = conditionsOf(s)
      addChecks(at, s, 'the whole scene')
      const dm = world.channels?.find((c) => c.id === s.channel)?.dm
      const there = [...(s.attendees ?? []), dm, ...(s.messages ?? []).filter((b) => !b.in).map((b) => b.from)]
      const opening = s.messages?.find((b) => b.narrate || b.text)
      happen(s.flags, at, n, week, opening?.narrate ?? opening?.text ?? s.title ?? '', { because: needs(s), participants: there, affected: touched(s) })
      const beat = (b, scope) => {
        const text = b.text ?? b.narrate
        addLine(at, n, week, b.narrate ? 'narrator' : 'line', b.from, text, [...scope, ...conditionsOf(b)])
        addChecks(at, b, text ?? b.react)
        happen(b.flags, at, n, week, text, { because: [...needs(b), ...(s.flags ?? needs(s))], participants: [b.from, ...there] })
        for (const f of list(b.flags)) flags.push({ flag: f, at, how: 'sets', text })
      }
      for (const c of s.comments ?? []) addLine(at, n, week, 'pulse', c.by, c.text, inScene)
      for (const b of s.messages ?? []) beat(b, inScene)
      for (const f of list(s.flags)) flags.push({ flag: f, at, how: 'sets', text: 'the whole scene' })
      for (const c of s.choices ?? []) {
        const made = [...(c.flags ?? []), ...(c.leaves ?? []).map((id) => `${id}_left`)]
        happen(made, at, n, week, `You: ${c.text}`, { because: s.flags ?? needs(s), participants: ['you', ...there], affected: touched(c) })
        const scope = [...inScene, ...(c.flags ?? [])]
        addLine(at, n, week, 'choice', 'you', c.text, scope)
        for (const f of made) flags.push({ flag: f, at, how: 'sets', text: c.text })
        for (const cm of c.comments ?? []) addLine(at, n, week, 'pulse', cm.by, cm.text, scope)
        for (const b of c.reactions ?? []) beat(b, scope)
      }
    }
  }
  for (const b of world.behaviours ?? []) {
    const at = `side/${b.id}`
    addLine(at, null, null, b.narrate ? 'narrator' : 'side', b.who, b.text ?? b.narrate, [...conditionsOf(b), ...(b.after ? [`side/${b.after}`] : [])])
    addChecks(at, b, b.text ?? b.narrate)
    happen(b.flags, at, null, null, b.text ?? b.narrate, { because: needs(b), participants: [b.who] })
    for (const f of list(b.flags)) flags.push({ flag: f, at, how: 'sets', text: b.text ?? b.narrate })
  }
  for (const [id, extra] of Object.entries(world.events ?? {})) {
    const e = events_.get(id)
    if (e) for (const k of ['because', 'participants', 'affected']) for (const x of extra[k] ?? []) e[k].add(x)
  }
  const story = [...events_.values()].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9))
  return { story, lines, flags, events, order, behaviours: world.behaviours ?? [] }
}

/** Lines that can't be right: they talk about something before it happened, or to players it never happened to. */
export function eventProblems({ lines, events, order, behaviours }) {
  const problems = []
  for (const f of events) {
    const start = f.happens.startsWith('side/') ? behaviours.some((b) => `side/${b.id}` === f.happens) : order.has(f.happens)
    if (!start) problems.push(`event ${f.id}: happens in "${f.happens}", which doesn't exist`)
    const mine = lines.filter((l) => l.events.includes(f.id))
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

/** Links that can't work: to events that don't exist, or that only happen after they're needed. */
export function linkProblems({ story, flags, order }, world) {
  const problems = []
  const byId = new Map(story.map((e) => [e.id, e]))
  for (const [id, extra] of Object.entries(world.events ?? {})) {
    if (!byId.has(id)) problems.push(`event ${id}: nothing makes it happen`)
    for (const b of extra.because ?? []) if (!byId.has(b)) problems.push(`event ${id}: because "${b}", which never happens`)
    for (const k of ['participants', 'affected']) for (const p of extra[k] ?? []) if (!world.cast[p] && !['you', 'team'].includes(p)) problems.push(`event ${id}: unknown person "${p}"`)
  }
  for (const f of flags) {
    const e = byId.get(f.flag)
    // Anyone can quit at the end of an episode, so <person>_left can come from anywhere.
    if (!e || f.how === 'sets' || f.how === 'unless' || f.flag.endsWith('_left') || e.order === null || !order.has(f.at)) continue
    if (order.get(f.at) < e.order) problems.push(`${f.at}: checks ${f.flag}, which only happens later (${[...e.at][0]})`)
  }
  return problems
}
