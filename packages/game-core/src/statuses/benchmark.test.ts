import { performance } from 'node:perf_hooks'
import { expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { startEncounter } from '../fight/encounter.ts'
import { stepEncounter } from '../fight/step.ts'
import { playerOf, monsterOf } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import type { CombatantStatus } from '../state/types.ts'
import './engine.ts'

/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

it.skipIf(!BENCH)('runs twelve members with ten statuses against five monsters for an hour within three times the plain fight cost', () => {
  const data=loadTestData()
  const base=playerOf(data,'Knight',{}, {baseLevel:90})
  const names=['Blessing','IncreaseAgi','Angelus','Endure','Provoke','Concentrate','Blind','Curse','Poison','Bleeding']
  const run=(active:boolean):number=>{
    const started=performance.now()
    for(let n=0;n<6;n++){
      const at=n*600000
      const statuses=():Record<string,CombatantStatus>=>active?Object.fromEntries(names.map(name=>[name,{
        level:1,endsAtMs:3600001,sourceId:null,vals:[],nextTickAtMs:name==='Poison'?at+1000:name==='Bleeding'?at+10000:null
      }])):{}
      const players=Array.from({length:12},(_,n)=>({...base,id:`c${n+1}`,hp:1_000_000_000,maxHp:1_000_000_000,statuses:statuses()}))
      const monsters=Array.from({length:5},(_,n)=>({...monsterOf(data,1002,`m${n+1}`),hp:1_000_000_000,maxHp:1_000_000_000}))
      const result=stepEncounter(startEncounter(players,monsters,at,data),at+600000,createRng(7),data,{collectEvents:false})
      expect(result.encounter.nowMs).toBe(at+600000)
      expect(result.result).toBe('timeout')
    }
    return performance.now()-started
  }
  // Warm both paths, then compare the best of two interleaved samples to reduce shared-host scheduling noise.
  run(false);run(true)
  const plain=[run(false)]
  const active=[run(true)]
  plain.push(run(false));active.push(run(true))
  const baseline=Math.min(...plain),withStatuses=Math.min(...active)
  console.info(`status benchmark: plain=${baseline.toFixed(1)} ms, 10 statuses=${withStatuses.toFixed(1)} ms, ratio=${(withStatuses/baseline).toFixed(2)}`)
  expect(withStatuses/baseline).toBeLessThanOrEqual(3)
})
