# Sec+ Quest

A Duolingo-style study app for the **CompTIA Security+ SY0-801** exam, built as an Android app with a home-screen widget.

## What's inside
- **351 questions in 31 lessons** across the 5 SY0-801 domains (16 / 24 / 19 / 27 / 14%), written against CompTIA's official objectives (v2.0), including the new AI-threats objective (2.6)
- Question types: multiple choice, true/false, fill-in-the-blank, match the pairs, and put-in-order (IR process, kill chain, data lifecycle, order of volatility…)
- **Game loop:** XP, daily goal, streaks with streak freezes and repair, hearts, 💎 gems and a shop, daily quests with chests, lesson levels 1–5 (Legendary), player levels, 11 badge families, weekly leagues (Bronze → Diamond, simulated rivals)
- **Practice:** spaced-repetition review, 60-second Speed Round, domain drills, and a 30-question timed practice exam weighted like the real thing
- **Android extras:** streak reminder notifications (daily + 9:30 PM "streak ends at midnight"), home-screen widget (streak / at-risk warning, gems, XP, due cards, league rank, Practice button), vibration feedback, backup/restore codes

## Install on Android
Open the latest release on your phone, download `SecPlusQuest.apk`, and open it. New builds install over the old one and keep your progress.

## Project layout
| Path | What it is |
|---|---|
| `web/content.js` | The question bank (edit this to add or fix questions) |
| `web/app.js` | Game logic and UI |
| `web/styles.css` | Styles |
| `web/build.py` | Inlines everything into one `index.html` for the app |
| `web/tests/e2e.test.js` | Scripted end-to-end tests (jsdom): `node web/tests/e2e.test.js web/dist/index.html` |
| `android/` | Android wrapper: `MainActivity` (WebView + JS bridge), `StatsWidget`, `Reminders` + receivers |

Every push to `main` runs `web/build.py`, builds a signed APK with GitHub Actions (signing key comes from repository secrets), and publishes it as a release.
