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

- The cast, channels and survey fillers live in `src/scenarios/world.yaml`; each episode is a file in `src/scenarios/episodes/`. The header of `01-first-month.yaml` documents every field, including conditions (`if`, `if_any`, `unless`, score checks like `"bruno<7"`).
- Flags and team scores carry over from the previous episode if the player finished it; `start_scores` covers players who start an episode directly.
- A mistake scene should only happen if the player actually made the mistake earlier (branch on a flag), never be forced on them.
- Tone: cute and funny. Mistakes are funny because they're relatable, never cruel.
- Quote `why` and `lesson` values: an unquoted colon breaks the YAML.
- `why` and `lesson` aren't shown in the game any more (the debrief shows the team instead); they're the scene's source notes. `why` notes are trade-offs, not verdicts: don't repeat the choice back. For a great choice, say what it costs first, then why it's worth it. For a wrong one, admit what it gets you, then what it breaks.
- Tag choices with whose needs they hit (`needs:`, `to:`, `says:`): that drives moods, side stories and quitting (`src/minds.ts`). Side-story moments live in `world.yaml` `behaviours`; each happens once per game, and happy ones only after you've talked to that person directly.
- Your own messages to another channel go in reactions with `in: <channel>`, not in a narration.
- The debrief only quotes stakeholders' real lines from the episode. Never write lines they didn't say in the game.
- Choices should move specific people's scores (`people:`) and leave anonymous `comments:` for the next pulse survey. That's what makes the eNPS feel real.
- Playtest feedback so far: the pacing is good; character names shouldn't feel AI-generated (Priya was renamed Margo); avoid jokes that hinge on a single typo; pulse surveys every two weeks, not weekly; never make the player click twice to reach the next scene.

## Voice

- Lessons (`lesson:`) and README copy follow ValeriaVG's voice: plain and direct, dry self-deprecating humour, asides in parentheses, a spaced hyphen ( - ) as the dash, British spelling (organisation, prioritise, judgement), no emoji in her own prose. Keep lessons close to her own words from `stories/`.
- Character dialogue can be as cartoonish and emoji-heavy as the character is.
- Avoid words that read as AI-written, like "quietly" and "silently". Say what happens instead.
- Don't borrow plots from The Phoenix Project / The Unicorn Project. Base new situations on real industry patterns, with details changed.

## Conventions

- AI involvement is disclosed openly: keep the footer "Made by ValeriaVG & Claude with 💜" and the "Made with AI" section of the README.
- Fictional company (Snackbox) and characters only. Never use real companies, people or products' branding. One exception: the "Worth reading" note crediting The Phoenix Project and The Unicorn Project, which some scenes ended up resembling.
- Bump `SAVE_KEY` in `src/engine.ts` when the saved state's shape changes.
