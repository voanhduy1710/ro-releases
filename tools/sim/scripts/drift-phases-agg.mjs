// node agg.mjs file1.jsonl file2.jsonl ...  — paired means, relative gaps and SEs
import fs from 'node:fs'
const rows = []
for (const f of process.argv.slice(2)) for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l.trim().startsWith('{')) rows.push(JSON.parse(l))
const n = rows.length
const H = 3_600_000
const derived = (s) => {
  const onMap = s.tFight + s.tSearch + s.tRest + s.tRate + s.tRateDown + s.tDownMap
  return { ...s, held: s.heldAt >= 0 ? 1 : 0, onMapH: onMap / H, tripH: (s.tTravel + s.tTown) / H, heldH: s.tHeld / H,
    unheldH: (8 * H - s.tHeld) / H }
}
const B = rows.map((r) => derived(r.blow)), R = rows.map((r) => derived(r.rates))
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) }
console.log(`n=${n} seeds ${rows[0]?.seed}..${rows.at(-1)?.seed}`)
const keys = ['exp', 'kills', 'wipes', 'trips', 'held', 'potions', 'onMapH', 'tripH', 'heldH', 'measures', 'wipesH1', 'wipesH2', 'wipesH3', 'wipesH4']
for (const k of keys) {
  const b = B.map((x) => x[k]), r = R.map((x) => x[k]), d = r.map((v, i) => v - b[i])
  const mb = mean(b)
  console.log(`${k.padEnd(9)} blow ${mb.toFixed(3).padStart(10)} rates ${mean(r).toFixed(3).padStart(10)}  diff ${mean(d).toFixed(3).padStart(9)} (SE ${(sd(d) / Math.sqrt(n)).toFixed(3)})  rel ${mb ? ((100 * mean(d)) / mb).toFixed(1) : '-'}% (SE ${mb ? ((100 * sd(d)) / Math.sqrt(n) / mb).toFixed(1) : '-'})`)
}
// rates per hour on the map (ratio of sums) — bootstrap-free SE via delta method on paired seeds
const ratio = (S, num, den) => S.reduce((a, x) => a + x[num], 0) / S.reduce((a, x) => a + x[den], 0)
for (const [num, label] of [['expOnMap', 'exp/onMap h'], ['kills', 'kills/onMap h'], ['potions', 'potions/onMap h'], ['wipes', 'wipes/onMap h'], ['trips', 'trips/onMap h']]) {
  console.log(`${label.padEnd(16)} blow ${ratio(B, num, 'onMapH').toFixed(3)} rates ${ratio(R, num, 'onMapH').toFixed(3)}  rel ${((ratio(R, num, 'onMapH') / ratio(B, num, 'onMapH') - 1) * 100).toFixed(1)}%`)
}
// time to hold distribution
const heldAt = (S) => S.filter((x) => x.heldAt >= 0).map((x) => x.heldAt).sort((a, b) => a - b)
for (const [name, S] of [['blow', B], ['rates', R]]) {
  const h = heldAt(S)
  const q = (p) => h[Math.floor(p * (h.length - 1))]?.toFixed(2)
  const byHour = [1, 2, 4, 6, 8].map((t) => (S.filter((x) => x.heldAt >= 0 && x.heldAt < t).length / S.length).toFixed(3))
  console.log(`${name} held share ${(h.length / S.length).toFixed(3)}  heldAt q25 ${q(0.25)} q50 ${q(0.5)} q75 ${q(0.75)}  cumulative by 1/2/4/6/8 h: ${byHour.join(' ')}`)
}
// unheld seeds only
const both = rows.map((_, i) => i).filter((i) => B[i].held === 0 && R[i].held === 0)
console.log(`never held on either side: ${both.length}; exp blow ${mean(both.map((i) => B[i].exp)).toFixed(0)} rates ${mean(both.map((i) => R[i].exp)).toFixed(0)}`)
const nb = rows.map((_, i) => i).filter((i) => B[i].held === 0), nr = rows.map((_, i) => i).filter((i) => R[i].held === 0)
console.log(`never held (own side): blow n=${nb.length} exp ${mean(nb.map((i) => B[i].exp)).toFixed(0)} wipes ${mean(nb.map((i) => B[i].wipes)).toFixed(2)} | rates n=${nr.length} exp ${mean(nr.map((i) => R[i].exp)).toFixed(0)} wipes ${mean(nr.map((i) => R[i].wipes)).toFixed(2)}`)
// time phases shares
for (const [name, S] of [['blow', B], ['rates', R]]) {
  const t = (k) => (mean(S.map((x) => x[k])) / H).toFixed(3)
  console.log(`${name} hours: fight ${t('tFight')} search ${t('tSearch')} rest ${t('tRest')} rate ${t('tRate')} rateDown ${t('tRateDown')} downMap ${t('tDownMap')} travel ${t('tTravel')} town ${t('tTown')} held ${t('tHeld')} idle ${t('tIdle')}`)
}
