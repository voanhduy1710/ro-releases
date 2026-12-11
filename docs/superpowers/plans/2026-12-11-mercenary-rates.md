# Mercenary deaths by rates (2026-12-11)

Follow-up of PR #2 (`cntt-atino/rule-fixes`), asked by the coordinator after the check of mercenaries for the
homunculus gap. Owner rule: offline rewards = online rewards.

## The gap (measured on main / PR #2)

By rates a mercenary never died. Knight level 60 with a grade 1 mercenary on pay_dun00, 20 seeds, 1 hour: blow by
blow it dies 12 to 24 times an hour; with `autoRenew` the re-hire fees were 86,800 (Swordman) / 168,350 (Archer) zeny
an hour blow by blow against 14,000 by rates, and loyalty ended at 0 against +2; without `autoRenew` the Knight fights
alone blow by blow after its mercenary dies and earned 26 to 30% more exp by rates. Grade 5 mercenaries never die on
these maps and matched.

## The model (contract)

- `PartyRates.mercenarySample` (by owner id: `outMs`, `deaths`), present (maybe empty) whenever a mercenary was out at
  the sample's start; pooled into `PartyBackground.mercenaryEvidence` as the homunculus evidence is, thrown away with
  it (`withoutRates`). `RateChunk.mercenaryDeath` (owner id, `atMs` = `endMs`). All optional: old saves load.
- Measurement (`background/measure.ts`): the sample runs no upkeep, so a mercenary gone or replaced by a new contract
  after a step died in it. Time out = time on the map with its owner standing. With `autoRenew` it also counts the
  wait for the next fight start (by rates the new one is hired at once), and the mercenary is followed for the whole
  `measureHomunculusLifeMs` (30 min) after the sample, every death counted: deaths over a fixed time. Following only
  up to a death read the rate as 1 / one life, 15 to 20% too many deaths on average (E[1/T] > 1/E[T]). Without
  `autoRenew` only its first death matters (it leaves), so it is followed up to it, as a homunculus is.
  As a homunculus (PR #2), it is followed only while the party's pooled evidence for it holds less than
  `measureHomunculusLifeMs` of time out, so once, not at every measurement.
- Background (`background/chunk.ts`, `apply.ts`): a chunk's mercenary death is drawn as a homunculus death is (own
  seed purpose `mercenaryDeath`), the chunk ends there (a wipe or homunculus death drawn later is dropped). At the
  chunk end `onMercenaryDied` (loyalty −1, it leaves, an `autoRenew` order stays). A chunk start is the party's next
  fight start: `hireAtFightStart` hires again with the fee. The rates are measured again at once when a member's
  mercenary that was in them is gone, or when one is out and the rates were measured with none out.

## Results (1 hour, pay_dun00)

| Case | Blow by blow | By rates |
|---|---|---|
| Grade 1 Swordman, autoRenew, 40 seeds: deaths / h | 12.3 | 12.4 |
| Grade 1 Archer, autoRenew, 40 seeds: deaths / h | 24.5 | 23.5 |
| Same, test (30 seeds): zeny spent Swordman / Archer | 87,500 / 168,233 | 83,067 / 173,600 |
| Grade 1 without autoRenew, 30 seeds: Knight base exp Swordman / Archer | 41,679 / 40,456 | 43,635 / 41,920 |
| Grade 5 Swordman, autoRenew, 10 seeds | never killed | zeny and loyalty identical, exp within 5% |

Tests: `background/mercenary-rates.test.ts` (sample shape, follow, death and leave, re-hire with fee, one call = 60
calls, shape checks, re-measure of old rates, drift checks above with limits 15% zeny, 10% exp, 5% grade 5).

Cost (8 hours of catch-up, one party, pay_dun00, grade 1 Archer with `autoRenew`): 2.5 s when followed at every
measurement, 0.50 s followed once (Swordman 0.32 s, grade 5 0.22 s, no mercenary 0.09 s, Archer without
`autoRenew` 0.05 s).

Known, not changed: the catch-up summary does not list mercenary fees (it did not list contract renewals either);
the zeny itself is paid.
