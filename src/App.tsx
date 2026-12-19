import { useEffect, useReducer, useRef } from 'react'
import { Blob } from './components/Blob'
import {
  canResume,
  choiceOrder,
  currentEpisode,
  episodes,
  load,
  loadProgress,
  MAX_STAT,
  reducer,
  save,
  scene,
  upcoming,
  world,
  type Action,
  type GameState,
} from './engine'
import type { EndingKey, Item, Mood, Person, StatKey, SurveyResult, Verdict } from './types'

const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const YOU: Person = { name: 'You', role: 'Engineering manager', hue: 200, face: 'round' }

function person(id: string): Person {
  return id === 'you' ? YOU : world.cast[id]
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, load)

  useEffect(() => {
    save(state)
  }, [state])

  // The title and debrief are long pages: open each one at the top, not wherever the last screen was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [state.screen])

  // Messages arrive one at a time, like someone is typing.
  useEffect(() => {
    if (state.phase !== 'reveal' && state.phase !== 'react') return
    const next = state.queue[0]
    const len = next?.text?.length ?? next?.narrate?.length ?? 0
    const delay = reducedMotion ? 120 : next ? (next.react || next.typing ? 450 : 500 + Math.min(len * 18, 1300)) : 300
    const t = setTimeout(() => dispatch({ type: 'tick' }), delay)
    return () => clearTimeout(t)
  }, [state.phase, state.queue])

  if (state.screen === 'title') return <Title state={state} dispatch={dispatch} />
  if (state.screen === 'debrief') return <Debrief state={state} dispatch={dispatch} />
  return <Workspace state={state} dispatch={dispatch} />
}

function Title({ state, dispatch }: { state: GameState; dispatch: React.Dispatch<Action> }) {
  const moods: Mood[] = ['happy', 'neutral', 'surprised', 'meh', 'happy', 'angry', 'neutral']
  const finished = loadProgress()
  const resumable = canResume(state)
  const inProgress = resumable ? currentEpisode(state) : null
  const firstUnplayed = episodes.find((e) => !finished[e.id]) ?? episodes[0]
  return (
    <main className="title-screen">
      <div className="cast-line" aria-hidden="true">
        {Object.values(world.cast)
          .filter((p) => p.name !== 'Pulse')
          .map((p, i) => (
            <div className="cast-member" key={p.name} style={{ animationDelay: `${i * 90}ms` }}>
              <Blob hue={p.hue} face={p.face} accessory={p.accessory} mood={moods[i % moods.length]} size={84} />
            </div>
          ))}
      </div>
      <h1 className="logo">I am EM</h1>
      <p className="tagline">A management simulator. Your team is cute. Your inbox is not.</p>
      <div className="promise">
        <p className="promise-head">Made-up startup. Real answers.</p>
        <p>
          Every choice is judged by what actually works with real teams.
        </p>
      </div>

      {inProgress && (
        <button className="btn btn-big" onClick={() => dispatch({ type: 'resume' })}>
          Continue episode {inProgress.number}
        </button>
      )}

      <ol className="episodes" aria-label="Episodes">
        {episodes.map((ep) => {
          const done = !!finished[ep.id]
          const previous = episodes.find((e) => e.number === ep.number - 1)
          const note = done
            ? 'Played ✓'
            : previous && !finished[previous.id]
              ? `Plays best after episode ${previous.number}`
              : ep.number === 1
                ? 'Start here'
                : `Continues from episode ${previous?.number}`
          const primary = !inProgress && ep.id === firstUnplayed.id
          return (
            <li key={ep.id} className="episode-card">
              <p className="episode-number">Episode {ep.number}</p>
              <h2>{ep.title}</h2>
              <p className="episode-blurb">{ep.blurb}</p>
              <p className="episode-note">{note}</p>
              <button
                className={primary ? 'btn' : 'btn btn-quiet'}
                onClick={() => dispatch({ type: 'start', episode: ep.id })}
              >
                {done ? 'Play again' : ep.number === 1 ? 'Start your first day' : 'Start'}
              </button>
            </li>
          )
        })}
      </ol>
      <Footer />
    </main>
  )
}

function Workspace({ state, dispatch }: { state: GameState; dispatch: React.Dispatch<Action> }) {
  const s = scene(state)
  const inMeeting = s.type === 'meeting'
  const sceneChannel = s.channel
  const channel = world.channels.find((c) => c.id === state.active)!

  return (
    <div className="app">
      <header className="topbar">
        <span className="workspace">{world.company}</span>
        <span className="clock">{s.time}</span>
      </header>

      <nav className="sidebar" aria-label="Channels">
        <h2 className="side-heading">Channels</h2>
        <ul>
          {world.channels
            .filter((c) => !c.dm && (c.joins ?? 1) <= currentEpisode(state).number)
            .map((c) => (
              <ChannelLink key={c.id} id={c.id} label={`# ${c.name}`} state={state} dispatch={dispatch} />
            ))}
        </ul>
        <h2 className="side-heading">Direct messages</h2>
        <ul>
          {world.channels
            .filter((c) => c.dm && (c.joins ?? 1) <= currentEpisode(state).number)
            .map((c) => {
              const p = person(c.dm!)
              return (
                <ChannelLink
                  key={c.id}
                  id={c.id}
                  label={c.name}
                  icon={<Blob hue={p.hue} face={p.face} accessory={p.accessory} size={22} />}
                  state={state}
                  dispatch={dispatch}
                />
              )
            })}
        </ul>
      </nav>

      <main className="main">
        {inMeeting && state.meeting ? (
          <Meeting state={state} />
        ) : inMeeting && state.phase === 'waiting' ? (
          <div className="meeting-invite">
            <div className="invite-faces">
              {(s.attendees ?? []).map((a) => {
                const p = person(a)
                return <Blob key={a} hue={p.hue} face={p.face} accessory={p.accessory} size={96} title={p.name} />
              })}
            </div>
            <h2>{s.title}</h2>
            <p>{s.time}</p>
            <button className="btn" onClick={() => dispatch({ type: 'join' })} autoFocus>
              Join the meeting
            </button>
          </div>
        ) : (
          <Chat state={state} channelId={channel.id} />
        )}

        <Composer state={state} dispatch={dispatch} sceneChannel={sceneChannel} viewing={state.active} />
      </main>
    </div>
  )
}

function ChannelLink({
  id,
  label,
  icon,
  state,
  dispatch,
}: {
  id: string
  label: string
  icon?: React.ReactNode
  state: GameState
  dispatch: React.Dispatch<Action>
}) {
  const unread = state.unread[id] ?? 0
  const current = state.active === id && scene(state).type !== 'meeting'
  return (
    <li>
      <button
        className={`channel-link${current ? ' current' : ''}${unread ? ' unread' : ''}`}
        aria-current={current ? 'page' : undefined}
        onClick={() => dispatch({ type: 'open', channel: id })}
        disabled={!!state.meeting}
      >
        {icon}
        <span>{label}</span>
        {unread > 0 && (
          <span className="badge" aria-label={`${unread} unread`}>
            {unread}
          </span>
        )}
      </button>
    </li>
  )
}

function Chat({ state, channelId }: { state: GameState; channelId: string }) {
  const items = state.channels[channelId]
  const list = useRef<HTMLDivElement>(null)
  const shown = useRef(channelId)
  const c = world.channels.find((x) => x.id === channelId)!
  const dm = c.dm ? person(c.dm) : null
  const upcoming = state.target === channelId ? state.queue[0] : undefined
  const typer =
    (state.target === channelId && state.typing) ||
    (upcoming?.from && upcoming.from !== 'you' && upcoming.text && (state.phase === 'reveal' || state.phase === 'react') ? upcoming.from : null)

  // Keep the newest message in view. Scroll only the message list: scrollIntoView would drag the page along on phones.
  // Opening another channel jumps straight to its bottom; new messages in the same one glide in.
  useEffect(() => {
    const el = list.current
    if (!el) return
    const switched = shown.current !== channelId
    shown.current = channelId
    el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion || switched ? 'auto' : 'smooth' })
  }, [channelId, items.length, typer, state.phase])

  return (
    <section className="chat" aria-label={dm ? `Messages with ${dm.name}` : `#${c.name}`}>
      <header className="chat-header">
        {dm ? (
          <>
            <Blob hue={dm.hue} face={dm.face} accessory={dm.accessory} size={30} />
            <h2>{dm.name}</h2>
            <span className="role">{dm.role}</span>
          </>
        ) : (
          <h2># {c.name}</h2>
        )}
      </header>
      <div className="messages" ref={list} role="log" aria-live="polite">
        {items.length === 0 && <p className="empty">Nothing here yet. It's quiet. Too quiet.</p>}
        {items.map((it, i) => (
          <ChatItem key={i} item={it} prev={items[i - 1]} />
        ))}
        {typer && (
          <p className="typing" aria-hidden="true">
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
            {person(typer).name} is typing
          </p>
        )}
      </div>
    </section>
  )
}

function ChatItem({ item, prev }: { item: Item; prev?: Item }) {
  if (item.kind === 'time') return <p className="time-divider">{item.text}</p>
  if (item.kind === 'narrate') return <p className="narration">{item.text}</p>
  if (item.kind === 'survey') return <SurveyCard result={item.result} />
  const p = person(item.from)
  const grouped = prev?.kind === 'msg' && prev.from === item.from
  return (
    <div className={`msg${grouped ? ' grouped' : ''}${item.from === 'you' ? ' mine' : ''}`}>
      <div className="msg-avatar">{!grouped && <Blob hue={p.hue} face={p.face} accessory={p.accessory} size={38} />}</div>
      <div className="msg-body">
        {!grouped && (
          <p className="msg-meta">
            <strong>{p.name}</strong> <span className="role">{p.role}</span>
          </p>
        )}
        <p className="msg-text">{item.text}</p>
        {item.reactions.length > 0 && (
          <ul className="reactions">
            {item.reactions.map((r) => (
              <li key={r.emoji} title={r.by.map((b) => person(b).name).join(', ')}>
                <span aria-hidden="true">{r.emoji}</span> {r.by.length}
                <span className="sr-only"> reaction from {r.by.map((b) => person(b).name).join(', ')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function signed(n: number) {
  return n > 0 ? `+${n}` : `${n}`
}

function SurveyCard({ result }: { result: SurveyResult }) {
  const change = result.enps - result.previous
  const pct = (n: number) => `${(n / result.total) * 100}%`
  return (
    <article className="survey" aria-label={`Pulse survey, ${result.week}`}>
      <div className="survey-score">
        <span className="enps-number">{signed(result.enps)}</span>
        <span className="enps-label">
          eNPS
          <span className={`enps-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>
            {change === 0 ? 'no change' : `${signed(change)} since last survey`}
          </span>
        </span>
      </div>
      <div className="split" aria-hidden="true">
        {result.detractors > 0 && <span className="detractors" style={{ width: pct(result.detractors) }} />}
        {result.passives > 0 && <span className="passives" style={{ width: pct(result.passives) }} />}
        {result.promoters > 0 && <span className="promoters" style={{ width: pct(result.promoters) }} />}
      </div>
      <ul className="split-legend">
        <li>
          <i className="detractors" /> {result.detractors} detractors (0-6)
        </li>
        <li>
          <i className="passives" /> {result.passives} passives (7-8)
        </li>
        <li>
          <i className="promoters" /> {result.promoters} promoters (9-10)
        </li>
      </ul>
      <h3>Anonymous comments</h3>
      {result.comments.length === 0 ? (
        <p className="no-comments">Nobody left a comment this week. Make of that what you will.</p>
      ) : (
        <ul className="comments">
          {result.comments.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      )}
    </article>
  )
}

function Meeting({ state }: { state: GameState }) {
  const s = scene(state)
  const m = state.meeting!
  const lines = m.lines
  const last = lines[lines.length - 1]
  const log = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLElement>(null)
  // Keep the latest line in view, also when the choices appear and squeeze the transcript.
  // On desktop the transcript scrolls; on phones the whole meeting does.
  useEffect(() => {
    for (const el of [log.current, box.current]) if (el) el.scrollTop = el.scrollHeight
  }, [lines.length, state.phase])

  return (
    <section ref={box} className={`meeting${state.phase === 'choose' ? ' choosing' : ''}`} aria-label={s.title}>
      <header className="chat-header">
        <span className="live-dot" aria-hidden="true" />
        <h2>{s.title}</h2>
      </header>
      <div className={`stage${(s.attendees ?? []).length >= 3 ? ' crowded' : ''}`}>
        {[...(s.attendees ?? []), 'you'].map((id) => {
          const p = person(id)
          const speaking = last && !last.narrate && last.from === id
          const mood = id === 'you' ? 'happy' : m.moods[id]
          return (
            <figure key={id} className={`tile${speaking ? ' speaking' : ''}`}>
              {speaking && <blockquote className="bubble">{last.text}</blockquote>}
              <Blob hue={p.hue} face={p.face} accessory={p.accessory} mood={mood} size={150} />
              <figcaption>{p.name}</figcaption>
            </figure>
          )
        })}
      </div>
      <div className="transcript" ref={log} role="log" aria-live="polite" aria-label="Transcript">
        {lines.map((l, i) =>
          l.narrate ? (
            <p key={i} className="narration">
              {l.text}
            </p>
          ) : (
            <p key={i} className="line">
              <strong>{person(l.from).name}:</strong> {l.text}
            </p>
          ),
        )}
      </div>
    </section>
  )
}

function Composer({
  state,
  dispatch,
  sceneChannel,
  viewing,
}: {
  state: GameState
  dispatch: React.Dispatch<Action>
  sceneChannel?: string
  viewing: string
}) {
  const s = scene(state)
  const order = choiceOrder(s)
  const choices = s.choices ?? []
  const here = !!state.meeting || viewing === sceneChannel || viewing === state.target
  const nextScene = upcoming(state)
  const isLast = !nextScene

  useEffect(() => {
    if (state.phase !== 'choose' || !here) return
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key)
      if (n >= 1 && n <= order.length) dispatch({ type: 'choose', index: order[n - 1] })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state.phase, here, order, dispatch])

  // Wandered off to another channel mid-scene: offer a way back.
  if (!state.meeting && s.type !== 'meeting' && state.phase !== 'done' && viewing !== state.target) {
    const c = world.channels.find((x) => x.id === state.target)!
    const label = c.dm ? c.name : `#${c.name}`
    return (
      <div className="composer nudge">
        <span>{state.phase === 'waiting' ? `New message in ${label}` : `${label} is waiting for you`}</span>
        <button className="btn" onClick={() => dispatch({ type: 'open', channel: c.id })} autoFocus>
          Back to {label}
        </button>
      </div>
    )
  }

  if (state.phase === 'choose' && here) {
    return (
      <div className="composer choices" role="group" aria-label="Choose what you do">
        {order.map((ci, n) => (
          <button key={ci} className="choice" onClick={() => dispatch({ type: 'choose', index: ci })} autoFocus={n === 0}>
            <kbd aria-hidden="true">{n + 1}</kbd>
            <span>{choices[ci].text}</span>
          </button>
        ))}
      </div>
    )
  }

  if (state.phase === 'done') {
    return (
      <div className="composer nudge">
        <span>{isLast ? `That's the end of episode ${currentEpisode(state).number}.` : `Next: ${nextScene.time}`}</span>
        <button className="btn" onClick={() => dispatch({ type: 'next' })} autoFocus>
          {isLast ? 'See how you did' : 'Continue'}
        </button>
      </div>
    )
  }

  if (state.meeting) return <div className="composer idle">Listening…</div>
  return <div className="composer idle">{s.type === 'chat' ? 'Waiting for your turn…' : ' '}</div>
}

const verdictLabel: Record<Verdict, string> = { great: 'Nailed it', meh: 'Meh', oops: 'Oops', ouch: 'Ouch' }
// Energy is still tracked (choices in the YAML can change it) but isn't shown until it affects the story.
const statLabel: Partial<Record<StatKey, string>> = {
  delivery: 'Delivery',
  boss: "Your boss's confidence",
}

const endingMood: Record<EndingKey, Mood> = { perfect: 'happy', good: 'happy', mixed: 'surprised', bad: 'meh' }

function Debrief({ state, dispatch }: { state: GameState; dispatch: React.Dispatch<Action> }) {
  const ep = currentEpisode(state)
  const nextEp = episodes.find((e) => e.number === ep.number + 1)
  const played = ep.scenes.filter((s) => s.choices?.length && s.id in state.picks)
  const greats = played.filter((s) => s.choices![state.picks[s.id]].verdict === 'great').length
  const total = played.length
  const finalEnps = state.surveys.length ? state.surveys[state.surveys.length - 1].enps : state.baseline.enps
  const trend = [
    { week: state.baseline.label, enps: state.baseline.enps },
    ...state.surveys.map((r) => ({ week: r.week.split(',')[0], enps: r.enps })),
  ]
  const key: EndingKey = greats === total ? 'perfect' : greats >= total - 2 ? 'good' : greats >= 2 ? 'mixed' : 'bad'
  const ending = { ...ep.endings[key], mood: endingMood[key] }

  return (
    <main className="debrief">
      <header className="debrief-head">
        <Blob hue={YOU.hue} face="round" mood={ending.mood} size={120} />
        <div>
          <p className="kicker">
            {greats} of {total} handled like a pro
          </p>
          <h1>{ending.title}</h1>
          <p>{ending.text}</p>
        </div>
      </header>

      <section className="enps-trend" aria-label="Team eNPS by week">
        <div>
          <p className="enps-number">{signed(finalEnps)}</p>
          <p className="enps-label">Team eNPS after episode {ep.number}</p>
        </div>
        <ol className="trend">
          {trend.map((t) => (
            <li key={t.week}>
              <span className="trend-bar">
                <span
                  className={t.enps >= 0 ? 'pos' : 'neg'}
                  style={{ height: `${Math.abs(t.enps) / 2}%`, [t.enps >= 0 ? 'bottom' : 'top']: '50%' }}
                />
              </span>
              <span className="trend-value">{signed(t.enps)}</span>
              <span className="trend-week">{t.week}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="stats" aria-label="How things stand">
        {(Object.keys(statLabel) as StatKey[]).map((k) => (
          <div className="stat" key={k}>
            <span className="stat-label">{statLabel[k]}</span>
            <span className="bar" role="meter" aria-valuemin={0} aria-valuemax={MAX_STAT} aria-valuenow={state.stats[k]}>
              <span style={{ width: `${(state.stats[k] / MAX_STAT) * 100}%` }} />
            </span>
          </div>
        ))}
      </section>

      <ol className="recap">
        {played.map((s) => {
          const c = s.choices![state.picks[s.id]]
          return (
            <li key={s.id} className="recap-item">
              <p className="recap-time">{s.time}</p>
              <span className={`sticker ${c.verdict}`}>{verdictLabel[c.verdict]}</span>
              <blockquote>{c.text}</blockquote>
              <p>{c.why}</p>
              <p className="lesson">
                <strong>What works:</strong> {s.lesson}
              </p>
            </li>
          )
        })}
      </ol>

      <div className="debrief-actions">
        {nextEp && (
          <button className="btn btn-big" onClick={() => dispatch({ type: 'start', episode: nextEp.id })}>
            Play episode {nextEp.number}: {nextEp.title}
          </button>
        )}
        <button className={nextEp ? 'btn btn-quiet' : 'btn btn-big'} onClick={() => dispatch({ type: 'restart' })}>
          Back to episodes
        </button>
      </div>
      <Footer />
    </main>
  )
}

const REPO = 'https://github.com/ValeriaVG/iamem'

function Footer() {
  return (
    <footer className="footer">
      <p>
        Made by <a href="https://valeriavg.dev/" target="_blank" rel="noopener noreferrer">
          ValeriaVG
        </a> &amp; Claude with 💜
      </p>
      <p className="ai-note">
        The answers come from ValeriaVG's experience leading engineering teams. The writing and code were made together
        with Claude, an AI by Anthropic.
      </p>
      <p className="repo-note">
        Free and open source. Got a story from your own team?{' '}
        <a href={REPO} target="_blank" rel="noopener noreferrer">
          Add it on GitHub
        </a>
      </p>
    </footer>
  )
}
