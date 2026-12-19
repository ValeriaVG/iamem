# Round 4: High stakes, high trust (episode 3, not yet answered)

Loosely inspired by real industry incidents (details changed): GitLab's 2017 accidental production database deletion with broken backups, the widely shared "junior deleted prod on day one by following the onboarding doc" story, and cloud keys leaked to public repos and abused for crypto mining.

Kept clear of The Phoenix Project / The Unicorn Project: no holiday launch, no billing outage, no hero engineer working through the night.

## 10. Day three

Otto, a new junior in their first week, follows the onboarding doc and runs a cleanup script. The doc points to the production database. Then it turns out the nightly backups have been failing for two months. Six hours of orders are gone.

Rex: "Who is this person and why do they have prod access?"
Otto DMs you: "I'm so sorry. Should I just resign?"

What do you say to Otto, to Rex and to the team, now and afterwards?

## 11. The secret

Morgan, confidentially: "There might be layoffs next quarter. Nothing's decided. Don't tell anyone."
Two days later, Dana: "I'll be direct. I have an offer from another company. Are layoffs coming?"

What do you say?

## 12. The fix

Sunday morning, a cloud billing alert: $38,000 spent overnight. Jordan (now trying hard to be proactive and senior) DMs you: "I pushed the AWS keys to a public repo by accident. I rotated them already. Can we just... not tell anyone? I'll fix the bill somehow."

What do you do, and what do you say to Jordan?

## Answers

### 10. Day three

**To Rex (user):** "Let me put out the fire first, and then we'll run a post-mortem on the incident and see what we can do to prevent it in the future. I'll keep you posted every 30 minutes."

**To Otto (user):** "Let's fix the problem first and then talk about how we could prevent it in the future. I'm pretty sure it wasn't your intention."

**Classic mistake (user):** Fire Otto on the spot and tell Rex "the guy is no longer working here."
**Classic mistake 2 (user):** The people pleaser: keep apologising (to Rex, to customers, to everyone) instead of fixing things.
**Delayed consequence (user):** The same thing happens again next week, this time with Bruno, by accident. The system was never fixed.

**Lesson:** Fire first, blame never: the post-mortem is about the system, not the person. Give the CEO a clear rhythm of updates instead of a name.

### 11. The secret

Morgan is the VP of Engineering, your boss (not Margo, the PM).

**To Morgan (user):** "I'd prefer not to know unless a decision is made."

**Semi-wrong option (user):** Asking Morgan where the information came from and telling Morgan not to talk about it unless it's confirmed. Reasonable instinct, but it's your boss, so it lands as telling your boss what to do.

**To Dana (user):** "I'm not aware of a decision to lay anyone off. I'm sorry to hear that you're considering other options. Could you tell me more about what we would need to ensure to keep you here?"

**Classic mistakes (user):**
- Leak it and make it about yourself: "Yes, I heard the rumours, but nothing is decided yet. What's the offer? Are they hiring?!"
- Punish the honesty: "There are no layoffs, but I'll make it easy for you - you're fired."

**Lesson:** Be truthful without spreading an undecided rumour, then turn the conversation to what Dana actually needs.

**Game idea:** this answer only stays fully honest if you told Morgan you'd prefer not to know. The two scenes connect.

### 12. The fix

**To Jordan (user, revised):** Instead of another post-mortem, Jordan reports and discloses the incident themselves. Draft wording: "I understand it was an honest mistake, but it's a serious security incident and we can't keep it quiet. Report it yourself: tell security and post it in #incidents. I'll back you up."

**Why (user):** too many post-mortems in this episode. Owning the disclosure is also the senior behaviour Jordan is growing towards since episode 2.

**Classic mistakes (user), equally bad:**
- Publicly humiliate Jordan.
- Agree to hide it.

**Lesson:** Kind about the person, firm about the process. Hiding an incident breaks trust; owning it and disclosing it yourself builds it.

## Written by Claude for episode 3 (approved by ValeriaVG on 2026-12-19)

- Morgan scene, third option (oops): "Oh no. How many? Is it engineering? Is it ME?" - not from the interview.
- Otto DM, "Yes, that would probably be easiest for everyone." as the fire-Otto mistake from Otto's side.
- Lessons are built from the answers above but worded by Claude, especially:
  - morgan-secret: "If it's not decided, I'd prefer not to know. A rumour you can't share just sits on you in every 1:1 - and it's your boss, so say what you need instead of telling them what to do."
  - dana-offer: "Don't lie, don't spread an undecided rumour, and don't make it about you. Then ask what it would take to keep them - someone telling you about an offer is giving you a chance."
- Consequences: Kai restores most orders from a read replica; Otto fixes the onboarding doc; hiding the leak gets found by finance via Morgan; humiliating Jordan empties #engineering.
