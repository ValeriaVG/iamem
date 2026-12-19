export type Mood = 'neutral' | 'happy' | 'meh' | 'surprised' | 'angry'
export type Face = 'round' | 'tall' | 'square'
export type Accessory = 'bow' | 'glasses' | 'headphones' | 'beanie' | 'tie' | 'cap' | 'antenna'
export type Verdict = 'great' | 'meh' | 'oops' | 'ouch'
/** trust is not stored: it's added to every team member's score. */
export type StatKey = 'delivery' | 'boss' | 'energy'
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
}

export interface Comment {
  by: string
  text: string
}

/** Shows something only when earlier choices (flags) or scores allow it. A condition is a flag name or a score check like "bruno<7". */
export interface Conditions {
  /** All of these must be true. */
  if?: string | string[]
  /** At least one of these must be true. */
  if_any?: string[]
  /** Hidden if any of these is true. */
  unless?: string | string[]
}

/** One step of a script: a message, a narration, an emoji reaction or a typing indicator. */
export interface Beat extends Conditions {
  from?: string
  text?: string
  mood?: Mood
  narrate?: string
  react?: string
  by?: string
  typing?: string
  /** Internal: where the survey card goes. */
  survey?: boolean
}

export interface Choice {
  text: string
  verdict: Verdict
  effects?: Effects
  people?: Record<string, number>
  comments?: Comment[]
  flags?: string[]
  reactions?: Beat[]
  /** Team members who leave because of this choice. They drop out of the team and its eNPS for good. */
  leaves?: string[]
  /** What gets posted as your message. Defaults to `text` in the scene's channel; false posts nothing. */
  post?: false | { channel?: string; text?: string }
  why: string
}

export interface Scene extends Conditions {
  id: string
  time: string
  type: 'chat' | 'meeting' | 'survey'
  channel?: string
  title?: string
  attendees?: string[]
  messages: Beat[]
  choices?: Choice[]
  lesson?: string
  /** For scenes without choices: what the scene itself changes when it plays. */
  effects?: Effects
  people?: Record<string, number>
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
