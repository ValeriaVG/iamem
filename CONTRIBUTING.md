# Contributing to I am EM

Thank you for helping! The best contributions are **real stories**: situations you faced as a manager (or saw a manager handle), what worked, and what didn't.

## Share a story without code

Open an issue with:

1. **The situation.** What happened, who was involved (change all names and details), and what was at stake.
2. **What worked.** What you did or said, and what happened next.
3. **The classic mistakes.** What a new manager might do instead, and how it goes wrong. The funnier, the better.

We'll turn it into a scene.

## Write a scene yourself

Scenes live in `src/scenarios/*.yaml`, and the top of `first-month.yaml` explains every field. A scene looks like this:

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
      why: "Shown in the debrief."
  lesson: "The takeaway, from someone who's been there."
```

Then:

```sh
npm install
npm run check   # validates every scenario file
npm run dev     # play it
```

## Guidelines

- **Anonymize everything.** No real names, companies or details someone could recognize.
- **Kind, not cruel.** Mistakes should be funny because they're relatable, not because someone gets humiliated.
- **No single right answer for everything.** If a choice helps delivery but costs trust, show that tradeoff.
- **Keep it short.** Chat messages are a sentence or two. Players read a lot of them.

## Code

Bug fixes and features are welcome too. Run `npm run build` before opening a pull request: it checks the scenarios, type-checks and builds.

AI-assisted contributions are fine. Please read and test what you submit, and say in the pull request that AI was involved.
