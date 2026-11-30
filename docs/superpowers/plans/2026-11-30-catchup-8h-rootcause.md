# 8 h offline catch-up under-payment at level 30 on pay_dun00: root cause (2026-11-30)

Open item from `HANDOVER.md`: a level 30 Swordman with potions on pay_dun00 was paid −8.7% base exp (SE 4.5) and
−6.8% kills by an 8-hour catch-up (rates) against the same 8 hours blow by blow, over 500 seeds. This note holds the
measurements, the cause, and the choice it leaves to the owner. No game code was changed by the root-cause work;
the owner then chose option B and, after its cost was measured, the middle setting (growth 1): last two sections.

## How it was measured

- Scenario: `potionSwordman(data, 'pay_dun00', 30, 30, seed)` (background/test-kit.ts), 8 hours. Blow by blow:
  `advance(state, data, 8 h)`. Rates: `advance(state, data, 8 h, [], { backgroundProgress: true })` (what `catchUp`
  runs), as in `drift.test.ts`.
- Each side was advanced in 15-second calls, so that its activity could be read between calls: fighting, searching,
  resting, fighting by rates, travelling, served in town, held, or down. `advance` gives the same state however the
  time is cut. This was checked: 15 s slices and one 8 h call give the same exp and kills (seeds 1-3), and the blow
  side of every seed was identical between the two runs below (2000 of 2000).
- Seeds 1-2000, 4 processes. Every gap is rates − blow, paired per seed and relative to the blow mean; the SE comes
  from the paired differences.
- Scripts: `tools/sim/scripts/drift-phases.mts` writes one JSON line per seed and takes tuning overrides as a JSON
  argument. `drift-phases-agg.mjs` sums the lines up. `reuse-cost.ts` times the catch-up and counts measurements.

## Results, seeds 1-2000 (as built)

| | blow | rates | gap (SE) |
|---|---|---|---|
| base exp | 33,943 | 31,659 | **−6.7% (2.3)** |
| kills | 873.5 | 831.8 | −4.8% (2.3) |
| wipes | 4.76 | 4.80 | +0.9% (1.3) |
| town trips (run-outs) | 9.52 | 9.45 | −0.7% (2.6) |
| share ever held in the 8 h | 0.781 | 0.835 | **+5.3 points (1.3)** |
| hours on the map | 2.18 | 2.03 | −6.8% (2.2) |
| hours walking / in town | 1.57 | 1.56 | −0.5% (2.3) |
| hours held | 4.25 | 4.41 | +3.7% (2.0) |
| measurements | – | 2.73 | |

Per hour on the map (ratio of sums):

| | blow | rates | gap |
|---|---|---|---|
| exp | 15,070 | 15,380 | +2.1% |
| kills | 400.8 | 409.7 | +2.2% |
| potions | 197.4 | 211.2 | **+7.0%** |
| run-outs (trips) | 4.37 | 4.66 | +6.6% |
| wipes | 2.18 | 2.36 | **+8.3%** |

Share of seeds held by hour 1 / 2 / 4 / 6 / 8:

| | 1 h | 2 h | 4 h | 6 h | 8 h |
|---|---|---|---|---|---|
| blow | 0.148 | 0.403 | 0.630 | 0.727 | 0.781 |
| rates | 0.164 | 0.397 | 0.635 | 0.766 | 0.835 |

What these show:

- **The gap is real.** Over 2000 seeds it is about 3 SE: −6.7% exp and −4.8% kills. It is not noise.
- **The time goes on being held.** The fights themselves pay slightly too much (exp per hour on the map +2.1%).
  Walking and town time match. All of the loss is time on the map lost to holds, and the holds come late: the two
  sides are level up to hour 4 (0.630 vs 0.635), then rates gain 4 extra points of holds by hour 6 and 5 by hour 8.
- **The extra holds come from extra potion use.** By rates the party drinks 7% more potions per hour on the map, so its
  bag runs out 6.6% more often. A run-out is where this party wipes (its plain wipes are nearly 0; see below), so it
  wipes 8.3% more often per hour on the map, and three wipes in a row hold it.

## Suspects ruled out

- **Potion bag scale (review L7, KM mean).** On 40 first measurements, the Kaplan-Meier mean bag that
  `drawBagScale` divides by equals the bag implied by the use rate (30 potions ÷ `usedPerHour`) within 0.4%. Almost no
  sample bag is cut by a plain wipe: 5.85 whole bags and 0.15 cut ones per sample, and `wipes` is 0 in nearly every
  sample. Bags of one rates run use 30.0 potions each, against 30.1 blow by blow.
- **The measurement itself.** At level 30 the measurement matches blow by blow over the same first 50 minutes on the
  map (150 seeds): potions per hour 224.0 vs 226.2, kills per hour 408 vs 396 (+3%, the same small over-payment
  as above).
- **Wipe evidence, run-outs, town trips.** Wipes per seed (+0.9%) and trips per seed (−0.7%) agree. Only their rate
  per hour on the map is off, and that follows from the potion use.

## The cause: stale rates kept too long after level-ups

Blow by blow, the Swordman drinks less per kill as it levels. In 30-minute windows (100 seeds) potions per kill fall
from 0.59 at level 30 to 0.45 at level 33, while kills per hour change little. By rates, a level-up only marks the
rates stale (apply.ts `finishChunk`). They are measured again at the first chunk after
`measuredAtMs + max(rateMinReuseMs, (measuredAtMs − anchorMs) × rateReuseGrowth)` (chunk.ts `reuseWindowMs`;
tuning 10 min and 2). For a party that keeps levelling, the measurements fall at anchor + 0, 10, 30, 90 and 270
minutes. After that the next one is not until 810 minutes. So from about hour 4.5 to the end of an 8-hour catch-up, a
party that levelled since then runs on rates from a lower level. Those rates drink too much, so the party runs out,
wipes and is held too often. This fits the timing above, where the held share splits only after hour 4. For this
party, stale rates err the same way every time: its lower level drinks more. So the error does not average out; it is
a bias. A party whose potion use does not fall with level would not see it.

Earlier held-out blocks of this case fit this, once their noise is counted. A 100-seed block has an SE of about 10%
(2.3% × √20): seeds 101-200 gave +2.3% and seeds 201-300 −11.9%, both within 1 SE of −6.7%. The 2-hour −15% block
(seeds 41-60) was noise over 1000 seeds (2026-11-25).

## Check: stale rates measured again 10 minutes after any level-up (`rateReuseGrowth` 0)

The same seeds 1-2000, the same blow side (identical), only the reuse window changed:

| | as built | growth 0 |
|---|---|---|
| exp gap | −6.7% (2.3) | **−3.4% (2.3)** |
| kills gap | −4.8% (2.3) | −1.4% (2.3) |
| held share gap | +5.3 points (1.3) | +2.6 points (1.3) |
| potions per hour on the map | +7.0% | +2.9% |
| wipes per hour on the map | +8.3% | +4.3% |
| share held by hour 6 / 8, rates (blow 0.727 / 0.781) | 0.766 / 0.835 | 0.748 / 0.807 |
| measurements per 8 h | 2.73 | 6.51 |

Paired on the seeds, growth 0 raises rates' exp by +3.3% (SE 1.9) and kills by +3.4% (SE 1.9). That is about 1.7
SE on its own. Together with the drop in extra holds and in potion use, it supports the cause: stale rates explain
roughly half the gap, with a wide error (6.7 ± 2.3 against 3.3 ± 1.9). The rest (−3.4%, about 1.5 SE, with held +2.6 points at 2 SE) is
not proven. The likely parts are the pooled wipe evidence, which keeps the lower levels' run-out wipes after a
re-measure (`wipeEvidence` is only cleared by a command), and the 10-minute minimum window.

## What a fix would cost (owner's choice; written before the decision, see the last section)

The reuse window is held in place by two existing rules:

- `tools/sim` tests (stage 4 Task 7, Review Focus 1, and bench-catchup): **at most 10 measurements per party over 30
  days** of the bench state;
- the 8-hour catch-up budget of 1000 ms on the PC (5 s on the phone for 5 parties).

Measured on the bench state (5 parties of 12). Measurement counts are exact; the times were taken under the load of
another worker's tests, so only their ratios mean anything:

| `rateReuseGrowth` | 8 h: measures per party | 8 h time | 30 days: measures per party | 30 days time |
|---|---|---|---|---|
| 2 (as built) | 1, 4, 1, 1, 5 | 1× | 1, 8, 2, 1, 6 | 1× |
| 1 | 1, 5, 1, 1, 7 | (noisy) | 1, 12, 2, 1, 9 | ~2.8× |
| 0 | 1, 9, 1, 1, 15 | ~1.9× | **1, 59, 2, 1, 42** | ~5.5× |

Any window that grows more slowly than now breaks the 10-in-30-days rule already at growth 1. Within that rule, a
geometric window can add at most one measurement in the first 8 hours, which is not worth its cost. So the fault
cannot be fixed without changing one of those rules, and that is the owner's call (rates, balance, what the player
feels). No code was changed.

**Note for the owner.** An 8-hour catch-up pays a party that levels while it is in a tough spot (here, one that
wipes about 5 times in 8 hours and is usually held) about 7% too little exp. The party is held about 5 points more
often than it would be if watched. Parties that rarely wipe are not affected: in the 2-hour checks over 300 seeds
(2026-11-25), L40 pay_dun00 was +0.3% and L30 prt_fild08 +2.8%. The cause is that the catch-up re-measures a party only a few times (at most 10 times in 30 days), so
after a few level-ups it uses its older, weaker numbers. The options:

- **A (as built, recommended for v0.2.0):** keep it, and accept the under-payment as a known limit.
- **B:** re-measure soon after every level-up (`rateReuseGrowth` 0). This halves the gap (−3.4%). The 8-hour
  catch-up takes about 1.9× as long, and 30 days about 5.5× as long, with up to 59 measurements per party, so the
  10-measurement rule and probably the phone budget would have to change.
- **C:** a schedule in between, with a new measurement cap. It needs a new cap from the owner first; then a builder
  tunes it against drift and the bench.

## Owner's decision (2026-11-30): option B, and what it cost (superseded by the final call below)

The owner chose B: `tuning.rateReuseGrowth` 0, so stale rates are measured again at the first chunk 10 minutes after
every level up (design 6.7). The tests' cap of measurements per bench party over 30 days goes from 10 to 75
(`MAX_MEASURES_30_DAYS`, tools/sim/src/bench-catchup.ts): the worst bench party takes 59 (45 in Review Focus 1, where
one member is at level 99), plus about a quarter for small tuning or data changes. No watched-fight code changed;
the state hashes and the self-test are untouched (they never run a background party).

Drift, rates against blow by blow (blow side identical between variants on every seed):

| case | seeds | growth 2 | growth 0 (B) | growth 1 (for comparison) |
|---|---|---|---|---|
| 8 h L30 pay_dun00 | 1-2000 | exp −6.7% (2.3), held +5.3 pts | −3.4% (2.3), +2.6 pts | −3.6% (2.3), +2.6 pts |
| 8 h L30 pay_dun00, held out | 2001-2500 | −0.9% (4.7), held 0.832 vs 0.796 | +3.3% (4.9), 0.788 | +1.3% (4.6), 0.808 |
| 8 h L30 pay_dun00, bench (limit 15%) | 1-100 | −12.6% | **−16.1% (fails)** | −10.4% |
| 2 h L30 pay_dun00 | 1001-1300 | +3.7% (2.3) | +3.3% (2.2) | – |
| 2 h L40 pay_dun00 | 301-600 | +0.4% (0.8) | +0.4% (0.8), identical | – |
| 2 h L30 prt_fild08 | 301-600 | +3.4% (0.6) | +3.4% (0.6), identical | – |

Seeds 1-100 are one block of a case whose 100-seed SE is about 10%; the −16.1% there is within 1 SE of the 2000-seed
gap (−3.4%), but it does fail the bench's 15% limit, which was left as it is.

Time on this PC (quiet, load ~13%; medians of 3 after a warm-up; budget 1000 ms for 8 h, the plan's 2 × 1000 ms for
30 days, the bench's own bound 5000 ms):

| growth | 8 h bench | 30 days | measures 8 h | measures 30 days | predictAlerts (1 day, ratio) |
|---|---|---|---|---|---|
| 2 | 710 ms | 1254 ms | 1,4,1,1,5 | 1,8,2,1,6 | 1× |
| 1 | 979 ms | 1688 ms | 1,5,1,1,7 | 1,12,2,1,9 | 1.2× |
| 0 (B) | 1904 ms | 6060 ms | 1,9,1,1,15 | 1,59,2,1,42 | 4.6× |

Under `pnpm bench` (another worker loading the PC) B gave 8 h 2710 ms, 30 days 7211 ms and predictAlerts 3711 ms
against bounds of 1000, 5000 and 2500 ms: three wall-clock benches fail, plus the drift bench above. A longer
minimum window does not help (growth 0 with 20 or 30 minutes: 8 h 1614 / 1518 ms, still 40 measures in 30 days),
because most levels take longer than 10 minutes. The profile shows no cheap hotspot: 82% of the time is inside
`measureAt`, spread over the real fight code (attack turns, targeting, damage) and the run-out replays (43%). The
budgets were not loosened.

**Proposal (taken by the owner, next section):** growth 1 (windows double: measures at anchor + 10, 20, 40, 80, 160, 320 minutes, …).
On seeds 1-2000 it gives the same gain as growth 0 (−3.6% against −3.4%, held +2.6 points for both), with half the
measures, and it keeps every budget on a quiet PC (8 h 979 ms is at the edge; 30 days 1688 ms; at most 12 measures
in 30 days, a cap of 15). The stale-rate part of the gap is mostly in hours 4.5-8, which the doubling windows still
reach (160 and 320 minutes) where tripling skipped them (270, then 810).

## Owner's final call (2026-11-30): the middle setting, growth 1

The owner took the proposal above instead of B: `tuning.rateReuseGrowth` 1 (windows double: measures at anchor + 10,
20, 40, 80, 160, 320 minutes, …), `MAX_MEASURES_30_DAYS` 15 (worst bench party 12 over 30 days: 1, 12, 2, 1, 9, plus a
quarter). Its numbers are those of the growth 1 column above (seeds 1-2000 −3.6%, held-out 2001-2500 +1.3%, bench
block 1-100 −10.4%; 8 h 979 ms, 30 days 1688 ms on a quiet PC). The re-checks after the merge of s5-fixes-merge are
in `Task list.md` (2026-11-30, middle setting).
