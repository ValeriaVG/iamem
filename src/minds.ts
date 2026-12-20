// How team members feel, and what they do about it. A small "utility AI": every person has needs (from their drive,
// their preferred distance and any deficits), mistakes against a need pile up as strikes, and between scenes
// each person scores the behaviours written for them in world.yaml and the most fitting one happens.
// Nothing here judges management: verdicts and lessons stay in the episode files.
import type { Behaviour, Mind, Need, Person, Stage, World } from './types'

export const STAGES: Stage[] = ['content', 'subtle', 'frustrated', 'angry', 'furious']
const DRIVE_NEEDS: Record<string, Need[]> = { goal: ['purpose', 'credit'], vision: ['freedom', 'adoption'] }
const DISTANCE_NEED: Record<string, Need> = { close: 'warmth', distant: 'space' }
export const DEFICITS: Need[] = ['fear', 'time', 'knowledge']
/** A single strike fades after this many scenes without another one. */
const FADE_AFTER = 2

// ---------- Randomness you can replay ----------

/** mulberry32: returns a number in [0, 1) and the next seed. */
export function rand(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) >>> 0
  let t = next
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next]
}

// ---------- Needs and stages ----------

export function needsOf(p: Person, mind: Mind): Need[] {
  return [...(DRIVE_NEEDS[p.drive ?? 'goal'] ?? []), DISTANCE_NEED[p.distance ?? 'close'], ...mind.deficits]
}

/** What hurts most right now, if anything. */
export function hurt(mind: Mind): Need | 'touchy' | null {
  let best: Need | 'touchy' | null = null
  for (const [k, v] of Object.entries(mind.strikes) as [Need | 'touchy', number][]) {
    if (v > 0 && (best === null || v > (mind.strikes[best] ?? 0))) best = k
  }
  return best
}

function total(mind: Mind) {
  return Object.values(mind.strikes).reduce((a: number, v) => a + (v ?? 0), 0)
}

/** Repeated mistakes with the same person add up, whichever need they hit. */
export function stageOf(mind: Mind): Stage {
  return STAGES[Math.min(total(mind), STAGES.length - 1)]
}

export function freshMind(id: string, p: Person, world: World, seed: number): [Mind, number] {
  const pool = Object.keys(world.touchy ?? {})
  const [r, next] = rand(seed + id.length * 7919)
  const touchy = p.touchy ?? pool[Math.floor(r * pool.length)] ?? ''
  return [{ strikes: {}, hurtAt: {}, deficits: [], touchy, known: [], done: [] }, next]
}

/**
 * A choice lands on people. Each need it feeds or hurts counts only for people who have that need.
 * Returns score changes per person: +1 for a need met, -1 for a need hurt, doubled while someone has a deficit.
 */
export function feel(
  cast: Record<string, Person>,
  minds: Record<string, Mind>,
  who: string[],
  needs: Partial<Record<Need, number>> = {},
  says: string[] = [],
  tick: number,
  /** True when the choice was aimed at these people, not the whole team. */
  direct = false,
): { minds: Record<string, Mind>; delta: Record<string, number> } {
  const next = { ...minds }
  const delta: Record<string, number> = {}
  for (const id of who) {
    const before = minds[id]
    if (!before) continue
    const m: Mind = { ...before, strikes: { ...before.strikes }, hurtAt: { ...before.hurtAt }, deficits: [...before.deficits] }
    const has = needsOf(cast[id], m)
    const pressured = m.deficits.length > 0
    let d = 0
    const strike = (k: Need | 'touchy') => {
      m.strikes[k] = (m.strikes[k] ?? 0) + 1
      m.hurtAt[k] = tick
      d -= pressured ? 2 : 1
    }
    for (const [need, v] of Object.entries(needs) as [Need, number][]) {
      if (!v || !has.includes(need)) continue
      if (v > 0) {
        // Making up for a mistake takes one strike away: from this need if it was hurt, otherwise from what hurts most.
        const from = m.strikes[need] ? need : hurt(m)
        if (from) m.strikes[from] = m.strikes[from]! - 1
        if (DEFICITS.includes(need)) m.deficits = m.deficits.filter((x) => x !== need)
        if (direct) m.met = (m.met ?? 0) + 1
        d += 1
      } else strike(need)
    }
    if (m.touchy && says.includes(m.touchy)) strike('touchy')
    next[id] = m
    if (d) delta[id] = d
  }
  return { minds: next, delta }
}

/** A single mistake that isn't repeated fades: you notice right away, but it only sticks if it happens again. */
export function fade(minds: Record<string, Mind>, tick: number): Record<string, Mind> {
  const next: Record<string, Mind> = {}
  for (const [id, m] of Object.entries(minds)) {
    const k = hurt(m)
    next[id] = k && total(m) === 1 && tick - (m.hurtAt[k] ?? 0) >= FADE_AFTER ? { ...m, strikes: {} } : m
  }
  return next
}

// ---------- Behaviours ----------

function scoreCheck(check: string | undefined, score: number) {
  if (!check) return true
  const m = check.match(/^(<=|>=|<|>|=)\s*(\d+)$/)
  if (!m) return true
  const n = Number(m[2])
  return { '<': score < n, '<=': score <= n, '>': score > n, '>=': score >= n, '=': score === n }[m[1]] ?? true
}

export function fits(b: Behaviour, id: string, p: Person, mind: Mind, score: number) {
  const stages = Array.isArray(b.stage) ? b.stage : [b.stage]
  if (!stages.includes(stageOf(mind))) return false
  if (b.who && b.who !== id) return false
  if (b.drive && b.drive !== (p.drive ?? 'goal')) return false
  if (b.distance && b.distance !== (p.distance ?? 'close')) return false
  if (b.need && b.need !== hurt(mind)) return false
  if (b.reveals && mind.known.includes(hurt(mind) ?? '')) return false
  if (!scoreCheck(b.trust, score)) return false
  // Nothing going wrong isn't the same as happy: good-mood behaviours need them to like you more than when they started.
  // And they need a reason to like *you*: at least one time you met their needs one-to-one.
  if (stageOf(mind) === 'content' && (score <= (p.score ?? 0) || !mind.met)) return false
  return !mind.done.includes(b.id)
}

/**
 * Between scenes: everyone weighs what they could do, and the most fitting thing happens (or nothing).
 * The worse someone feels, the more likely they act. Content people only sometimes post something nice.
 */
export function pickBehaviour(
  world: World,
  minds: Record<string, Mind>,
  scores: Record<string, number>,
  seed: number,
  /** Whether this behaviour can happen for this person right now (e.g. a DM needs a DM channel). */
  can: (id: string, b: Behaviour) => boolean = () => true,
): { id: string; b: Behaviour; seed: number } | null {
  let best: { id: string; b: Behaviour; u: number } | null = null
  let s = seed
  for (const id of Object.keys(scores)) {
    const p = world.cast[id]
    const mind = minds[id]
    if (!p || !mind) continue
    for (const b of world.behaviours ?? []) {
      if (!fits(b, id, p, mind, scores[id]) || !can(id, b)) continue
      const [r, n] = rand(s)
      s = n
      const u = (b.weight ?? 1) + STAGES.indexOf(stageOf(mind)) * 0.6 + (b.who ? 0.4 : 0) + r
      if (!best || u > best.u) best = { id, b, u }
    }
  }
  // Below this, it's a quiet moment and nobody does anything.
  if (!best || best.u < 1.5) return null
  return { id: best.id, b: best.b, seed: s }
}
