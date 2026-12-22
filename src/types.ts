export type Mood = 'neutral' | 'happy' | 'meh' | 'surprised' | 'angry'
export type Face = 'round' | 'tall' | 'square'
export type Accessory = 'bow' | 'glasses' | 'headphones' | 'beanie' | 'tie' | 'cap' | 'antenna'
export type Verdict = 'great' | 'meh' | 'oops' | 'ouch'
/** trust is not stored: it's added to every team member's score. */
export type StatKey = 'delivery' | 'boss'
export type Effects = Partial<Record<StatKey | 'trust', number>>
export type Stats = Record<StatKey, number>

export interface Person {
  name: string
  role: string
  hue: number
  face: Face
  accessory?: Accessory
  /** Starting eNPS score (0-10). Only team members have one. */
  score?: number
  /** The episode this person joins the team in. Defaults to 1. */
  joins?: number
  /** goal: wants a clear objective and to see their contribution land. vision: wants freedom to build it their way, and people using it. */
  drive?: Drive
  /** close: likes a manager who's a person. distant: likes a manager who keeps it professional. */
  distance?: Distance
  /** Fixed touchy subject; otherwise one is picked at random from world.touchy per playthrough. */
  touchy?: string
  /** Stakeholders: which of your stats their mood follows in the debrief. */
  watches?: 'boss' | 'delivery' | 'both'
}

export type Drive = 'goal' | 'vision'
export type Distance = 'close' | 'distant'
/** Needs that come with a drive or a distance, plus deficits (only count while someone has them). */
export type Need = 'purpose' | 'credit' | 'freedom' | 'adoption' | 'warmth' | 'space' | 'fear' | 'time' | 'knowledge'
export type Stage = 'content' | 'subtle' | 'frustrated' | 'angry' | 'furious'

/** Who a choice's or a scene's needs and touchy subjects land on. 'team' is everyone on the team. */
export type Audience = 'team' | string[]

/** What one team member carries around: hidden from the player except through what they say. */
export interface Mind {
  /** Mistakes against a need (or 'touchy'), counted. One fades; two or more stick until you make up for them. */
  strikes: Partial<Record<Need | 'touchy', number>>
  /** When each need was last hurt, in scenes played. A single strike fades two scenes later. */
  hurtAt: Partial<Record<Need | 'touchy', number>>
  deficits: Need[]
  touchy: string
  /** Needs (and 'touchy') this person has told you about. */
  known: string[]
  /** Behaviours already shown. Each one happens once per game. */
  done: string[]
  /** Times you met one of their needs one-to-one (a DM, a 1:1, a choice aimed at them). Team-wide goodwill doesn't count. */
  met?: number
}

/** Something a team member does on their own between scenes, picked by how they feel. */
export interface Behaviour extends Conditions, Happens {
  id: string
  /** Only once this other behaviour has happened (in this game). */
  after?: string
  /** Stages this can happen at. */
  stage: Stage | Stage[]
  /** Only when this is what hurts most ('touchy' for a touchy subject). */
  need?: Need | 'touchy'
  drive?: Drive
  distance?: Distance
  who?: string
  /** A teammate this mentions. It doesn't happen while they're off or gone. */
  about?: string
  /** A score check on the person, e.g. ">=8". */
  trust?: string
  /** engineering, general or dm (their DM with you, if there is one; otherwise engineering). */
  channel: string
  text?: string
  narrate?: string
  /** A thank-you to you. At most one an episode from each person, so it stays special. */
  praise?: boolean
  /** They tell you what's wrong: the need (or touchy subject) goes into what you know about them. */
  reveals?: boolean
  /** What this shows you about them, even when nothing's wrong. Goes into what you know about them. */
  weight?: number
}

export interface Comment {
  by: string
  text: string
  /** Internal: how much the choice or scene moved this person's score. Their biggest reaction is the one they write about. */
  weight?: number
}

/** Shows something only when what happened before or the scores allow it. A condition is an event, a state check like "jordan.senior=path", a score check like "bruno<7", or a pulse check like "enps<-20". */
export interface Conditions {
  /** All of these must be true. */
  if?: string | string[]
  /** At least one of these must be true. */
  if_any?: string[]
  /** Hidden if any of these is true. */
  unless?: string | string[]
  /** Only while all of these people are around: not gone, and not off this week. */
  with?: string[]
}

/** Something that happened. Each event has one scene it can happen in, and is remembered for good. */
export interface Happens {
  event?: string
  /** What the event changes about people, e.g. { jordan.senior: promoted }. The fields and values are in world.yaml `states`. */
  sets?: Record<string, string>
}

/** One step of a script: a message, a narration, an emoji reaction or a typing indicator. */
export interface Beat extends Conditions, Happens {
  from?: string
  text?: string
  mood?: Mood
  narrate?: string
  react?: string
  by?: string
  typing?: string
  /** Post this in another channel instead of the scene's (e.g. what you tell the team after a meeting). */
  in?: string
  /** Internal: where the survey card goes. */
  survey?: boolean
}

export interface Choice extends Happens {
  text: string
  verdict: Verdict
  effects?: Effects
  people?: Record<string, number>
  comments?: Comment[]
  reactions?: Beat[]
  /** Team members who leave because of this choice. They drop out of the team and its eNPS for good. */
  leaves?: string[]
  /** Team members who are off for the rest of this week (leave, sick day): no side-story moments from them until next week. */
  away?: string[]
  /** What gets posted as your message. Defaults to `text` in the scene's channel; false posts nothing. */
  post?: false | { channel?: string; text?: string }
  /** Which needs this feeds (+1) or hurts (-1). Only lands on people who have that need. */
  needs?: Partial<Record<Need, number>>
  /** Touchy subjects this choice brings up, e.g. [status_check]. */
  says?: string[]
  /** Who needs and says land on. Defaults to the people in the scene: the DM, the attendees, or the whole team in a channel. */
  to?: Audience
  /** Deficits this choice gives people, e.g. { otto: [knowledge] }. */
  deficits?: Record<string, Need[]>
}

export interface Scene extends Conditions, Happens {
  id: string
  time: string
  type: 'chat' | 'meeting' | 'survey'
  channel?: string
  title?: string
  attendees?: string[]
  /** Something hard is going on: no happy side-story moments right before or after. */
  serious?: boolean
  messages: Beat[]
  choices?: Choice[]
  /** For scenes without choices: what the scene itself changes when it plays. */
  effects?: Effects
  people?: Record<string, number>
  /** Anonymous comments this scene leaves for the next pulse survey. */
  comments?: Comment[]
  /** Team members who are off for the rest of this week, like a choice's `away`. */
  away?: string[]
  /** People who left (or were fired) and come back to the team, with the score they come back with, e.g. { dana: 6 }. */
  returns?: Record<string, number>
  /** Deficits people pick up when this scene plays, e.g. { sam: [time] }. */
  deficits?: Record<string, Need[]>
}

export interface Channel {
  id: string
  name: string
  dm?: string
  /** The episode this channel appears in. Defaults to 1. */
  joins?: number
}

export type EndingKey = 'perfect' | 'good' | 'mixed' | 'bad'

export interface Episode {
  id: string
  number: number
  /** Show the quarterly review (bonus) in this episode's debrief. */
  review?: boolean
  title: string
  blurb: string
  scenes: Scene[]
  endings: Record<EndingKey, { title: string; text: string }>
  /** Team scores to start with when the previous episode wasn't played. */
  start_scores?: Record<string, number>
}

/** Shared by every episode: the company, its people and its channels. */
export interface World {
  company: string
  cast: Record<string, Person>
  channels: Channel[]
  survey_fillers?: Record<'promoter' | 'passive' | 'detractor', string[]>
  /** Touchy subjects: one per person, picked at random unless the cast sets one. */
  touchy?: Record<string, { tell: string }>
  behaviours?: Behaviour[]
  /** What can be true about a person or a project, one value at a time: jordan -> senior -> [unanswered, promoted...]. The first value is the start. */
  states?: Record<string, Record<string, string[]>>
  /** Words that give away what a line is about. Only the scripts read these. */
  watch_words?: Record<string, { words: string; happens: string; only_if?: string }>
  /** Pulse comments from people who are frustrated or worse, by what hurts. */
  survey_hints?: Partial<Record<Need | 'touchy', string[]>>
}

export interface SurveyResult {
  week: string
  enps: number
  previous: number
  promoters: number
  passives: number
  detractors: number
  total: number
  comments: string[]
}

/** What the chat window shows. */
export type Item =
  | { kind: 'msg'; from: string; text: string; reactions: { emoji: string; by: string[] }[] }
  | { kind: 'narrate'; text: string }
  | { kind: 'time'; text: string }
  | { kind: 'survey'; result: SurveyResult }
