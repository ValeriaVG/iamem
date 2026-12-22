# I am EM

An open-source web game that teaches engineering management. The situations are made up; the answers come from ValeriaVG's experience as an EM with real teams. Vite + React + TypeScript, a static site with no backend; saves go to localStorage.

## Commands

- `npm run dev`: play locally
- `npm run check`: validate scenario files (run after every YAML edit)
- `npm run playtest`: play the real engine a few thousand times and report endings, eNPS, and lines nobody ever sees (about 6 seconds)
- `npm run playtest -- 5 release`: read every version of one scene, with what led to it. Do this for every new scene with conditions, before calling it done
- `npm run graph -- jordan` (a person, `jordan.senior`, an event or `2/scene-id`): what happened, who was there, who it affected and what came of it. Without a name it lists loose ends. Look here before writing a callback
- `npm run play -- /tmp/me.json start 1`, then `npm run play -- /tmp/me.json 2`: the game as text, without verdicts, for blind playtests by models
- `localhost:5173/?scene=5/release&events=pried,dana_heard` (dev server only): open one scene as if those had happened, again after every reload
- `npm run build`: check, type-check and build to `dist/`

## Where content comes from

- ValeriaVG is the source of truth on what good management looks like. New scenes come from interviews: propose made-up situations, ask what they'd do and what the classic mistakes are.
- Never claim the situations are real stories. The copy says: made-up situations, real answers.
- Save raw interview answers in `stories/` before turning them into scenes.
- Don't change which choice is `great` without asking. Wording fixes are fine.

## Writing scenes

- The cast, channels and survey fillers live in `src/scenarios/world.yaml`; each episode is a file in `src/scenarios/episodes/`. The header of `01-first-month.yaml` documents every field, including conditions (`if`, `if_any`, `unless`, score checks like `"bruno<7"`, pulse checks like `"enps<-20"`).
- Events and team scores carry over from the previous episode if the player finished it; `start_scores` covers players who start an episode directly.
- Events are what happened: a choice, scene, message or side story makes one happen (`event: leaked_keys`), and anything that refers to it later checks it (`if: leaked_keys`), so nobody mentions something this player never saw. An event belongs to one scene.
- State is what's true about a person (or a project, like `invoices.plan`) now (`sets: { jordan.senior: checklist }`, `if: jordan.senior=checklist`). The fields are in `world.yaml` `states`. Only events change it, and nothing extra is saved: the engine works it out from the events. Add a field only when several later scenes need it.
- Use `with: [dana, bruno]` for scenes that need people to be around, never `dana_left`.
- A mistake scene should only happen if the player actually made the mistake earlier (branch on an event), never be forced on them.
- Tone: cute and funny. Mistakes are funny because they're relatable, never cruel.
- Quote text values: an unquoted colon breaks the YAML.
- Every choice is a trade-off: a great one costs something the player can see (a pulse comment, a slipped date, someone grumbling), and a wrong one gets them something first. Wrong answers should sound like what a well-meaning new EM would actually say.
- Tag choices with whose needs they hit (`needs:`, `to:`, `says:`): that drives moods, side stories and quitting (`src/minds.ts`). Side-story moments live in `world.yaml` `behaviours`; each happens once per game, and happy ones only after you've talked to that person directly.
- The player can join at any time of year, and week numbers count from their first day. Characters and the narrator never say week numbers, months or dates; they refer to what happened ("the #519 week", "the pulse meeting").
- Happy side-story messages have one owner (`who:`). Mark scenes where something hard happens `serious: true`, so nobody celebrates next to them.
- Your own messages to another channel go in reactions with `in: <channel>`, not in a narration.
- The debrief only quotes stakeholders' real lines from the episode. Never write lines they didn't say in the game.
- Choices should move specific people's scores (`people:`) and leave anonymous `comments:` for the next pulse survey. That's what makes the eNPS feel real.
- Playtest feedback so far: the pacing is good; character names shouldn't feel AI-generated (Priya was renamed Margo); avoid jokes that hinge on a single typo; pulse surveys every two weeks, not weekly; never make the player click twice to reach the next scene.

## Voice

- README copy follows ValeriaVG's voice: plain and direct, dry self-deprecating humour, asides in parentheses, a spaced hyphen ( - ) as the dash, British spelling (organisation, prioritise, judgement), no emoji in her own prose.
- Character dialogue can be as cartoonish and emoji-heavy as the character is. Each person's voice is described above `cast:` in `world.yaml`; keep to it, and don't give one person's tic to another.
- Avoid words that read as AI-written, like "quietly" and "silently". Say what happens instead.
- Don't borrow plots from The Phoenix Project / The Unicorn Project. Base new situations on real industry patterns, with details changed.

## Conventions

- AI involvement is disclosed openly: keep the footer "Made by ValeriaVG & Claude with 💜" and the "Made with AI" section of the README.
- Fictional company (Snackbox) and characters only. Never use real companies, people or products' branding. One exception: the "Worth reading" note crediting The Phoenix Project and The Unicorn Project, which some scenes ended up resembling.
- Bump `SAVE_KEY` in `src/engine.ts` when the saved state's shape changes.
