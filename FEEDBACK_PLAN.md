# Weekly youth feedback: design for approval (version 6)

*Written 28 December 2026. Nothing is built yet.*

## Goal

Youths give quick feedback on a session without signing in. Results appear in the Hub. Each ministry decides whether to use it, what to ask and who sees the answers.

In SAY, 60 to 70% of nights have one speaker for everyone, and those are the nights to poll. Small-group nights need no feedback: nobody shows the QR code, and a night with no answers isn't listed.

## Ministry settings (Admin)

A new **Youth Feedback** settings page:

| Setting | Choices | Starting value |
|---|---|---|
| Youth Feedback | On / Off | **Off** |
| Who sees results | Any one or more of: Admins, General Coordinators, Coordinators, Servants | Admins and General Coordinators |
| Questions | Add, edit, reorder, remove | Four questions, below |

### Questions

Each question has:

- **Wording**, for example "How was the speaker?"
- **Type**, which groups the results: Speaker, Topic, Format or General. A ministry can add its own types.
- **Answer style:** five faces (1 to 5), multiple choice, or a short written answer.
- **Required or optional.** Written answers start as optional.

Starting questions:

| Wording | Type | Answer |
|---|---|---|
| How was the speaker? | Speaker | Faces |
| How useful was the topic? | Topic | Faces |
| How did you like the format? | Format | Faces |
| One thing to keep or change? | General | Written |

### Multiple-choice questions

The Admin types the choices (two to six). A youth picks one. For example:

> **Which format do you prefer?** (type: Format)
> - Speaker talk only
> - Group discussion only
> - A mix of the two

A ministry can use this alongside the faces question about tonight's format, or in place of it.

Choices can be reordered or added at any time. A removed choice is no longer offered, and past answers for it are kept. As with questions, don't reword a choice to mean something else; remove it and add a new one.

There's no fixed limit, but the settings page warns above six questions, since it would no longer take under a minute.

Removing a question stops asking it and keeps its past results. Fixing a typo is fine, but to ask something different, remove the question and add a new one, so old answers aren't shown under new wording.

## What a youth sees

1. The ministry's **one permanent QR code**, the same every week, shown before the closing prayer.
2. One page with the ministry's questions, headed with the night's topic and speaker if they're known.
3. An **anonymity notice** at the top, above the first question, always visible without tapping:
   > **Your answers are anonymous.** We don't ask for your name or link your answers to you.

   Under each written question, a smaller line: "Don't include your name if you want to stay anonymous."
4. **Send**, then "Thank you. Your anonymous feedback was sent."

The notice is fixed wording on every ministry's page. Ministries can't edit or remove it, so the promise always matches how the app works.

No name, no login, no results. As with check-in, a phone passes the bot check once.

## Session details: before or after

A General Coordinator or Admin records **date, speaker, topic and format** on the Youth Feedback page, **at any time**:

- **Before the night:** youths see the topic and speaker at the top of the page.
- **After the night:** the page shows "Tonight's session" to youths, and the answers already collected attach to whatever is entered later.
- **Corrections:** details can be changed at any time.

Speaker names, topics and formats used before are suggested, so the same one isn't recorded under two spellings and split in the totals.

## Results

The Youth Feedback page has two views.

### By night

One line per night, newest first: date, speaker, topic, format, number of answers, and **one score per type** (Speaker, Topic, Format, and any others). A type with several faces questions shows their combined average. Multiple-choice answers have no score, so they aren't averaged in. Expanding a night shows, grouped by type, each faces question's average, each choice's share of answers (for example "A mix of the two: 62%, 18 of 29") and the written answers.

Scores, choice shares and written answers appear once a night has **5 answers**.

### Totals across nights

Choose **Speaker**, **Topic** or **Format**, and a period: this service year (the starting choice), last 3 months, or all time.

| Totals by | One line for each | Main score |
|---|---|---|
| Speaker | speaker | Speaker |
| Topic | topic | Topic |
| Format | format | Format |

Each line shows the number of nights, the number of answers, the main score, and the other type scores beside it for context. Tapping a line shows its combined choice shares and lists its nights. A type with only multiple-choice questions has no score, so its most popular choice is shown instead.

Each multiple-choice question also has an **overall share** for the chosen period, such as which format youths prefer across the year. Lines are sorted by main score, and can be sorted by name or number of nights.

- **Only nights with 5 or more answers count**, so a total never reveals a smaller night.
- **Every answer counts equally**, so a full night weighs more than a quiet one.
- **The number of nights is always shown.** One night is a weak basis for comparing speakers.
- **Missing details** are grouped as "Not entered". Filling them in later moves the night to the right line.
- Totals cover ratings and choices. Written answers are read night by night.

The same role checkboxes apply to both views.

### Who sees results

In the settings, four separate checkboxes:

- [x] Admins
- [x] General Coordinators
- [ ] Coordinators
- [ ] Servants

Any combination works, with at least one ticked. Someone with more than one role sees results if any of their roles is ticked. The screen uses each ministry's own words for these roles.

| Action | Who can do it |
|---|---|
| See results (both views, all nights) | The ticked roles |
| Enter or correct session details | Admins and General Coordinators, ticked or not |
| Delete a written answer | Admins and General Coordinators, if their role is ticked |
| Change the settings and questions | Admins |

Coordinators who are ticked see the whole ministry's results, since a session is for everyone and not one group. Unticking Admins hides results from them, but they can tick the box again, because they manage the settings.

Ticking Coordinators or Servants includes the youths' written comments, some of which may be about a named person. The settings page says so next to those boxes.

The speaker gets nothing from the app unless they hold a ticked role. Each ministry sees only its own.

## Rules

| Rule | Setting |
|---|---|
| When the QR accepts answers | The service day, from check-in start time until midnight. A session added for another date opens that date too |
| Repeat answers | One per phone per night. A second try replaces the first |
| Anonymity | No name, youth record or check-in link is stored |
| Abuse | Same bot check as check-in, plus a cap on answers per night |

A determined person could answer twice by clearing their browser. Stopping that would mean sign-in, which would cost honest answers.

## How it's built

- **Database (Supabase):** tables for settings, types, questions, sessions and answers. Youths can't read any of them; they submit through one database function that checks the rules. Security rules apply the "who sees results" setting, so it isn't just hidden on screen.
- **Page:** a public page in the existing app, built like check-in. The QR code is added to the QR Codes page.
- **Rollout:** QA first, then production when you say. Off for every ministry.

## Cost and commercializing

- **Now:** nothing extra expected. About two small requests per youth per polled night.
- **Device or server:** the youth's phone does the screen work and the database holds the data. The only server work is the light kind check-in already does. No dedicated cloud server and no timers.
- **As a subscription:** ministries set up their own questions without your help, and it's a per-ministry switch.
- **Privacy:** some youths are minors. No identity is collected, though a youth could type a name into a written answer.

## Hard to change later

1. **Anonymity.** Answers can't be linked to youths afterwards. That's intended.
2. **The 1 to 5 scale.** It is the same for every ministry, so weeks stay comparable.
3. **One session per date for the whole ministry.** Ministries whose groups each need their own feedback would need a later change.

## Not in this version

Trend charts, picking more than one choice, reminders to youths, export.
