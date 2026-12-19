# I am EM

An open-source web game that teaches engineering management. The situations are made up; the answers come from ValeriaVG's experience as an EM with real teams. Vite + React + TypeScript, a static site with no backend; saves go to localStorage.

## Commands

- `npm run dev`: play locally
- `npm run check`: validate scenario files (run after every YAML edit)
- `npm run build`: check, type-check and build to `dist/`

## Where content comes from

- ValeriaVG is the source of truth on what good management looks like. New scenes come from interviews: propose made-up situations, ask what they'd do and what the classic mistakes are.
- Never claim the situations are real stories. The copy says: made-up situations, real answers.
- Save raw interview answers in `stories/` before turning them into scenes.
- Don't change a scene's `lesson` or which choice is `great` without asking. Wording fixes are fine.

## Writing scenes

- Scenes live in `src/scenarios/*.yaml`. The file header documents every field.
- Tone: cute and funny. Mistakes are funny because they're relatable, never cruel.
- Quote `why` and `lesson` values: an unquoted colon breaks the YAML.
- Choices should move specific people's scores (`people:`) and leave anonymous `comments:` for the next pulse survey. That's what makes the eNPS feel real.
- Playtest feedback so far: the pacing is good; character names shouldn't feel AI-generated (Priya was renamed Margo); avoid jokes that hinge on a single typo; pulse surveys every two weeks, not weekly; never make the player click twice to reach the next scene.

## Voice

- Lessons (`lesson:`) and README copy follow ValeriaVG's voice: plain and direct, dry self-deprecating humour, asides in parentheses, a spaced hyphen ( - ) as the dash, British spelling (organisation, prioritise, judgement), no emoji in her own prose. Keep lessons close to her own words from `stories/`.
- Character dialogue can be as cartoonish and emoji-heavy as the character is.

## Conventions

- AI involvement is disclosed openly: keep the footer "Made by ValeriaVG & Claude with 💜" and the "Made with AI" section of the README.
- Fictional company (Snackbox) and characters only. Never use real companies, people or products' branding.
- Bump `SAVE_KEY` in `src/engine.ts` when the saved state's shape changes.
