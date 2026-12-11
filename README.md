# aimdrill

A 60-second aim warm-up that lives in a browser tab. I kept queuing into
matches cold and whiffing the first fight, so I built the warm-up I
actually wanted: open it, drill for a minute, close it, play.

No install, no account, no tracking. Scores stay in your browser.

## Play it

Clone and open `index.html`, or serve the folder:

```bash
git clone https://github.com/codewithkrrish/aimdrill.git
cd aimdrill
python3 -m http.server 8000
# open http://localhost:8000
```

Any static host works too — it is three files and zero dependencies.
GitHub Pages, Netlify, a USB stick, whatever you have.

## The three drills

- **Gridshot** — three targets on screen at all times. Flick speed and
  target switching, the closest thing to clearing a squad that pushed
  from two sides.
- **Reflex** — one target in a random spot. The clock starts when it
  appears, and your average reaction time is reported after the round.
- **Precision** — two smaller targets that expire in 1.6 seconds. Let
  one fade and it counts as a miss. Built for headshot and drag-shot
  control.

## How scoring works

Each hit is worth points (Precision pays the most), the total is scaled
by your accuracy, and streaks past four add a bonus. Spraying fast and
missing scores worse than slightly slower clean hits — that is on
purpose, because that is how real fights work too.

Rounds are 15, 30 or 60 seconds. Target size is adjustable from 32px
to 84px. Personal bests are saved per mode + round length + target
size, so shrinking the targets starts a fresh chase instead of ruining
your old record.

## Controls

- Mouse or touch — click/tap targets, misses count
- `Space` — start, pause, resume
- `Esc` — pause mid-round, close results

## Example result

```text
aimdrill Gridshot 30s — score 2415 (grade A), 91.2% accuracy,
1.43 hits/sec, best streak 14
```

The results screen has a copy button that produces exactly that line,
for wherever you brag about scores.

## Project structure

```text
aimdrill/
├── index.html        page structure
├── css/styles.css    dark arena theme, responsive, reduced-motion aware
├── js/app.js         game loop, targets, storage, results
├── js/logic.js       pure scoring maths (no DOM)
└── tests/            node:test suite for the scoring logic
```

## Run the tests

```bash
node --test tests/logic.test.js
```

The scoring rules live in `js/logic.js` with no DOM dependency, so the
maths is tested without a browser.

## Honest limitations

- It trains flick-and-click fundamentals only. Movement, recoil and
  game sense still need actual matches.
- Bests are local to one browser. Clear site data and they are gone;
  there is deliberately no server to sync to.
- Reaction times include your display and input latency, so compare
  against your own past scores, not someone else's screenshot.

## License

MIT — see [LICENSE](LICENSE). Fork it, reskin it, make your own drill.

Built by [Krrish](https://github.com/codewithkrrish) ·
[Instagram @krrishx.ai](https://www.instagram.com/krrishx.ai)
