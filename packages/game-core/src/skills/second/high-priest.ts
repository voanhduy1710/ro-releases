import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {giveStatus} from '../pipeline.ts'
import '../../statuses/jobs/high-priest.ts'
import './priest.ts'

/** High Priest skills (reference/src/map/skills/acolyte/). HP_BASILICA is on the skip list and stays unregistered. */

// ref: assumptio.cpp:13-21: a player cannot cast it on a monster; otherwise a plain status skill on one target.
registerSkill(361,{usableOn:(caster,target)=>!(caster.kind==='player'&&target.kind==='monster'),use(ctx){
  const target=ctx.target
  if(target===null||(ctx.caster.kind==='player'&&target.kind==='monster'))return
  giveStatus(ctx,target)
}})

// ref: skill.cpp:586-596 (Heal +2% per level, skills/acolyte.ts healAmount); status.cpp:3353-3354 (max SP +1% per
// level, derive/derived.ts); status.cpp:5296-5299 (SP regeneration +3% per level, rules/rest.ts).
registerPassive(363,{})

// ref: status.cpp:4659-4660: every skill costs 4% less SP per level.
registerPassive(481,{bonuses:level=>[{kind:'spCostPercent',percent:-4*level}]})
