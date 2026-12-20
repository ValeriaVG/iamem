# Contributing to I am EM

Thank you for helping! The best contributions are **lessons from real experience**: what works and what doesn't when managing a team. The situation in the game can be made up; the lesson should be one you've seen play out.

## Share a story without code

Open an issue with:

1. **The situation.** A made-up or heavily changed version is fine. No real names or details.
2. **What works.** What a good manager does or says, and why.
3. **The classic mistakes.** What a new manager might do instead, and how it goes wrong. The funnier, the better.

We'll turn it into a scene.

## Write a scene yourself

Episodes live in `src/scenarios/episodes/`, and the cast and channels in `src/scenarios/world.yaml`. The top of `01-first-month.yaml` explains every field, including conditions like `if: some_flag` or `if_any: [some_flag, "bruno<7"]` that make scenes and messages depend on earlier choices, even from earlier episodes. A scene looks like this:

```yaml
- id: ceo-slow
  time: Week 1, Thursday 9:12pm
  type: chat            # chat, meeting or survey
  channel: engineering
  messages:
    - { from: rex, text: "why is the app so slow?? customers complaining 😤" }
  choices:
    - text: "What you could say"
      verdict: great    # great | meh | oops | ouch
      effects: { boss: 2, trust: 1 }    # trust is added to every team member's eNPS score
      people: { jordan: 1 }             # changes to one person's score
      comments:                          # shows up anonymously in the next pulse survey
        - { by: jordan, text: "EM handled Rex well." }
      flags: [some_flag]                 # later messages can use `if: some_flag`
      reactions:
        - { from: rex, text: "ok good q" }
        - { react: "👀", by: dana }
      why: "Writer's note: what this choice costs and gets you."
  lesson: "The takeaway, from someone who's been there (a writer's note for now)."
```

Then:

```sh
npm install
npm run check   # validates every scenario file
npm run dev     # play it
```

## Guidelines

- **Anonymise everything.** No real names, companies or details someone could recognise.
- **Kind, not cruel.** Mistakes should be funny because they're relatable, not because someone gets humiliated.
- **No single right answer for everything.** If a choice helps delivery but costs trust, show that tradeoff.
- **Keep it short.** Chat messages are a sentence or two. Players read a lot of them.

## Code

Bug fixes and features are welcome too. Run `npm run build` before opening a pull request: it checks the scenarios, type-checks and builds.

AI-assisted contributions are fine. Please read and test what you submit, and say in the pull request that AI was involved.
