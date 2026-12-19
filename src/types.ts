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
}

export interface Comment {
  by: string
  text: string
}

/** One step of a script: a message, a narration, an emoji reaction or a typing indicator. */
export interface Beat {
  from?: string
  text?: string
  mood?: Mood
  narrate?: string
  react?: string
  by?: string
  typing?: string
  /** Internal: where the survey card goes. */
  survey?: boolean
  if?: string
  unless?: string
}

export interface Choice {
  text: string
  verdict: Verdict
  effects?: Effects
  people?: Record<string, number>
  comments?: Comment[]
  flags?: string[]
  reactions?: Beat[]
  /** What gets posted as your message. Defaults to `text` in the scene's channel; false posts nothing. */
  post?: false | { channel?: string; text?: string }
  why: string
}

export interface Scene {
  id: string
  time: string
  type: 'chat' | 'meeting' | 'survey'
  channel?: string
  title?: string
  attendees?: string[]
  messages: Beat[]
  choices?: Choice[]
  lesson?: string
}

export interface Channel {
  id: string
  name: string
  dm?: string
}

export interface Episode {
  id: string
  title: string
  company: string
  blurb: string
  cast: Record<string, Person>
  channels: Channel[]
  scenes: Scene[]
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
