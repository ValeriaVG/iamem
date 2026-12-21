# I am EM

A cute, slightly chaotic simulator for aspiring engineering managers.

**[Play it at iamem.dev](https://iamem.dev/)** - free, in the browser, on desktop or phone.

![A 1:1 with Bruno, a brilliant engineer with headphones, and three ways to answer him](docs/screenshots/meeting.png)

You've just joined Snackbox, a snack subscription startup, as its new engineering manager. Messages pile up in a Slack-style app, 1:1s start without warning, the CEO posts at 9pm, and every other Friday your team's pulse survey arrives with an eNPS score and anonymous comments.

The situations are made up. The answers are not: what works and what doesn't comes from a real engineering manager's experience with real teams.

## Episodes

1. **Quick q.** A PM who wants a date, an engineer who isn't sure what a manager is for, and a CEO who thinks the app is slow.
2. **lol no.** A brilliant engineer nobody wants to pair with, a promotion ask, and a date you maybe shouldn't have promised.
3. **Last successful backup.** A new junior deletes production on day three, your boss tells you a secret you didn't ask for, and the cloud bill grows $38,000 overnight.
4. **Moving fast.** Snackbox raises money and hires a second EM, who is very sure about your code. Then come an AI leaderboard and an invoicing project nobody owns.
5. **lgtm ✨.** Dana and Bruno stop arguing in code reviews. Then they really, really start again, and nobody has told you anything.
6. **Meets expectations.** Review season: a template with nine sections, a raise pool to split with a very confident peer, and a promotion you said you'd revisit in six months.

Your choices carry over: whoever you sidelined in month one remembers it in month two.

## How it plays

- **Choose what to say or do.** Some choices are great, some are well-meant but go badly, and some are the classic mistakes everyone makes once.
- **Your team keeps score.** Each engineer has a hidden 0-10 "would you recommend this team?" score. Every two weeks you get the eNPS (% promoters minus % detractors), plus anonymous comments about what you did since the last one.
- **Consequences come back later.** Promise a date on day one, and your VP will bring it up in week four.
- **People have personalities.** Some want a goal, some want a vision; some like a chat, some want to be left alone. Push the wrong button a few times and they get frustrated, then angry, then they hand in their notice. Things happen in other channels while you're busy (worth a look).
- **Debrief.** At the end you see your eNPS trend, how everyone on the team is doing, and the last thing each of them (and each stakeholder) said to you.

| Every two weeks, the pulse survey | At the end, the debrief |
| --- | --- |
| ![Pulse survey with an eNPS of +80 and anonymous comments like "EM asked us before committing to a date. Wild. Love it."](docs/screenshots/survey.png) | ![Debrief titled "Clockwork": eNPS from -40 to +40, the whole team doing fine, and Morgan saying "Fine. Thank you."](docs/screenshots/debrief.png) |

<p align="center"><img src="docs/screenshots/mobile.png" width="280" alt="The game on a phone: Margo asks when the billing revamp ships, and is relieved you asked what done looks like"></p>

## Or get it wrong

Honestly, the mistakes are the best part. Fire the new junior, leak a rumour, ask the person leaving if their new company is hiring - the game remembers, and so does the team.

| Fire the person who followed your own onboarding doc | Answer an honest question badly |
| --- | --- |
| ![Rex asks who deleted prod, you reply "Already handled. Otto no longer works here." Rex says "good", and the narrator notes the onboarding doc is still there](docs/screenshots/bad-fired.png) | ![Dana asks if layoffs are coming, you ask "What's the offer? Are they hiring?!", and Dana replies "...I'll send you the link."](docs/screenshots/bad-hiring.png) |
| **Hear about it at the next pulse survey** | **Get an ending you'll remember** |
| ![eNPS of -100 with comments like "New person got fired for following our own onboarding doc. Noted. Not touching anything ever again."](docs/screenshots/bad-survey.png) | ![Debrief titled "The team made a new group chat. You're not in it.", with eNPS at -100 and Dana and Sam angry](docs/screenshots/bad-debrief.png) |

## Run it locally

```sh
npm install
npm run dev
```

## Contributing

Got a story from your own time as a manager? Turning it into a scene doesn't need any code. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Made with AI

Snackbox, its people and the situations are made up. The answers, and the judgment about what works, come from [ValeriaVG](https://valeriavg.dev/)'s experience leading real engineering teams. The game design, writing and code were made together with [Claude](https://claude.ai), an AI assistant by Anthropic, with ValeriaVG directing and playtesting.

## License

[MIT](LICENSE). Made by [ValeriaVG](https://github.com/ValeriaVG) & Claude with 💜
