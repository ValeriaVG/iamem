# Round 5: A second team (episode 4, not yet answered)

The layoff rumour from episode 3 resolves the other way: Snackbox raised money and starts a second team, Snackbox for Offices (snack boxes delivered to companies). Morgan hires an outside EM, Gus, to run it. For the first time the player has a peer.

Loosely based on common industry patterns (details changed): the post-funding "be AI-first" push, AI usage leaderboards, and work that falls between two teams after a split.

## 13. The new guy

Leadership sync, Gus's second week. Rex asks why the new checkout features take so long. Gus, before you can answer: "Honestly? It's the monolith. We'd move it to microservices with an event bus. My old team did that in two weeks." Your checkout isn't a monolith, the slow part is the payment provider's review, and nobody does that migration in two weeks. Rex is nodding. Morgan looks at you.

What do you say in the meeting, and to Gus afterwards?

## 14. The leaderboard

Gus posts in #general: "Offices team shipped 14,000 lines of AI-generated code this week 🚀🤖" with a leaderboard of AI usage per engineer. Rex replies in the thread: "love this energy 🔥 @you can your team get on this too?" Two days later Bruno opens a 3,000-line PR, mostly generated, and he's top of your team's column.

What do you do about the leaderboard, Rex and Bruno's PR?

## 15. Nobody's project

Office customers need monthly invoices. Rex promised invoicing "early next month" to the first big Offices customer (a 400-person company whose finance team won't pay by card). Weeks ago, in a meeting, you said "sure, we can look into it." Today Rex's update in #general: "Invoicing launches in 3 weeks! 🎉", with no owner. Margo: "Isn't Gus doing it?" Gus: "I thought you were? You said you'd look into it 🤷" Nobody has started. Your team is busy with the new checkout (waiting on the payment provider) and Margo's Snack Swap feature.

What do you do?

(v1 had Rex name your team as owner; the user pointed out that makes it not nobody's project.)

## Answers

### 13. The new guy

**In the meeting (user):** "I think there was a misunderstanding. We are waiting for payment provider review for checkout and we are on their timeline there unfortunately. I'm not sure what service Gus meant, checkout is in a good state - it's event driven. Would love to follow up" (or something like it)

**Classic mistake (user):** Snap back: "Monolith?! Your head is a monolith!"
**Classic mistake 2 (user):** Say nothing.

**User, thinking it over:** "I wonder if there's a better way to answer actually. Maybe set up a boundary or something."

**Better answer, in the meeting (Claude's draft, user prefers it to their own):** "Let me take that one, since checkout is my team's. The holdup is the payment provider's review - we're on their timeline. Checkout itself is event-driven and in good shape. Gus, happy to walk you through it after."
**User's first answer** (factual, no boundary) becomes the good-not-great option.
**Delayed consequence, said nothing (user agrees):** Rex now believes checkout needs a rewrite and asks Morgan to "look into the monolith".
**Delayed consequence, snapped (user):** Morgan now thinks you're an asshole.

### 14. The leaderboard

**User:** would prefer not to talk to Rex about it in public ("that's messy"), so Rex tags the player in the thread.
**Reply in the thread (user):** "Wow, 14k lines?! Impressive! What's your secret for reviewing it so far?!"
**To Bruno (user):** ask how confident he is in his 3k PR, and whether he's ready to be on call after merging it.
**Bruno's reaction (user):** probably backs off. He might ask how he's supposed to show he's adopting AI, if not by the leaderboard.
**Classic mistake (user):** Compete: open a 15k-line PR to beat Gus's team.
**Classic mistake 2 (user):** Reply "lol no" in the thread.
**To Bruno, on how to show AI adoption (user):** AI is just automation. Find a process that achieves the right outcomes, and then automate it to scale it up.
**Great answer in the thread (Claude's default, user didn't object):** the "what's your secret for reviewing it" reply.

### 15. Nobody's project

**User:** talk to Morgan (VP of Engineering, boss of both EMs) and ask about priorities.
**Classic mistake (user):** Say yes to everything and burn out trying to deliver.
**Classic mistake 2 (user):** Ignore it and hope someone else picks it up. Consequence: lose the customer, and the funding.

**Game idea (user):** add an earlier scene where the vague commitment happens, so 15b only follows if the player made it. Rex in the leadership sync: "Offices customers want invoices. Can someone look into that?"
**Mistake:** "Sure, we can look into it." (leads to 15b)
**Great answer (user, edited from Claude's draft):** "Happy to help. My team is full with checkout and Snack Swap, so if it's us, something has to move. Morgan, can we decide that this week?"
**15b, only if the player said "sure, we can look into it" (user agrees). To Morgan (Claude's draft, user OK'd):** "Rex promised invoicing in 3 weeks and nobody owns it - partly my fault, I said we'd look into it. My team can take it if Snack Swap moves to next month, or Gus's team takes it and we help with the checkout side. Which one do you want?"
**If the player didn't say it:** the owner is settled, no 15b.

**Later (user):** the original answer and answer A were "two of the same" in the game. The meh option became "Good question - let's take that offline." (Rex leaves believing Gus), and the great answer was trimmed.
