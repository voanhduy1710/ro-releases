import {registerStatus,statusEntry} from '../registry.ts'
import {protectionStarted,protectionEnded,removeInherited} from '../devotion.ts'
import {knockBack} from '../../skills/zones.ts'
import {fixedHit} from '../../fight/damage.ts'
import {endStatuses} from '../../fight/status-changes.ts'

// ref: status.cpp:11293-11311; battle.cpp:1521-1560. The integer series gives 5..30 percent for levels 1..10.
registerStatus('AutoGuard',{
  priority:-5,
  start({status}){let chance=0;for(let i=0;i<status.level;i++){const value=5-Math.trunc(i/2);chance+=value<0?1:value}return [chance]},
  started:protectionStarted,end:protectionEnded,
  onDamageTaken({step,self,status},hit){
    if(hit.kind!=='weapon'||step.data.skill(hit.skillId ?? -1)?.flags.includes('IgnoreAutoGuard')||step.rng.int(0,99)>=(status.vals?.[0] ?? 0))return hit
    const source=step.enc.players.concat(step.enc.monsters).find(f=>f.id===hit.sourceId)
    if(source!==undefined&&statusEntry(self.statuses,'Shrink')!==undefined&&step.rng.int(0,99)<5*status.level)knockBack(step,source,step.data.skill(1002)?.knockback[0] ?? 2)
    return {...hit,amount:0,blocked:true}
  }
})
// ref: status.cpp:11315-11319,8493-8494; battle.cpp:1832-1839.
registerStatus('Defender',{
  priority:10,
  start({status}){return [5+15*status.level,250-50*status.level]},
  aspdRate:status=>({add:status.vals?.[1] ?? 250-50*status.level}),
  fighter(status,self){const rate=1000+(status.vals?.[1] ?? 250-50*status.level);self.attackMotionMs=Math.trunc(self.attackMotionMs*rate/1000);self.attackDelayMs=Math.trunc(self.attackDelayMs*rate/1000)},
  started:protectionStarted,end:protectionEnded,
  onDamageTaken({status},hit){return hit.kind==='weapon'&&hit.ranged?{...hit,amount:hit.amount-Math.trunc(hit.amount*(status.vals?.[0] ?? 5+15*status.level)/100)}:hit}
})
// ref: status.cpp:10952-10954; battle.cpp:6824-6847. Direct reflected damage cannot reflect again, and is at most the
// reflector's max HP (battle.cpp:6911).
registerStatus('ReflectShield',{
  priority:20,
  start({status}){return [10+3*status.level]},started:protectionStarted,end:protectionEnded,
  onDamageTaken({step,self,status},hit){
    if(hit.kind!=='weapon'||hit.ranged||hit.skillId===485||(hit.skillId===null&&status.vals?.[1]===1))return hit
    const source=step.enc.players.concat(step.enc.monsters).find(f=>f.id===hit.sourceId)
    if(source!==undefined&&source!==self)fixedHit(step,self,source,Math.min(Math.trunc(hit.amount*(status.vals?.[0] ?? 10+3*status.level)/100),self.maxHp),252)
    return hit
  }
})
// ref: status.cpp:11060-11062,8441-8443.
registerStatus('SpearQuicken',{start({status}){return [200+10*status.level]},aspdRate:status=>({quicken:status.vals?.[0] ?? 200+10*status.level}),
  fighter(status,self){const rate=1000-(status.vals?.[0] ?? 200+10*status.level);self.attackMotionMs=Math.max(1,Math.trunc(self.attackMotionMs*rate/1000));self.attackDelayMs=Math.max(1,Math.trunc(self.attackDelayMs*rate/1000))}})
// ref: status.cpp:10949-10951,4837-4839. Bonus shares the equipment resistance tables.
registerStatus('Providence',{bonuses:status=>[{kind:'damageReductionFromElement',element:'Holy',percent:5*status.level},{kind:'damageReductionFromRace',race:'Demon',percent:5*status.level}]})
// ref: battle.cpp:7439-7470; raw damage transfers once, without the protector's defenses being applied twice.
registerStatus('Devotion',{
  priority:30,
  end:removeInherited,
  onDamageTaken(ctx,hit){
    const protector=ctx.step.enc.players.find(f=>f.id===ctx.status.sourceId&&f.hp>0)
    if(protector===undefined){endStatuses(ctx.step,ctx.self,[ctx.name]);return hit}
    const source=ctx.step.enc.players.concat(ctx.step.enc.monsters).find(f=>f.id===hit.sourceId)
    // A redirected normal attack goes to the log as CR_DEVOTION's (battle.cpp:7466), a redirected skill's as id 0
    // (skill.cpp:3214), which a monster's damage log keeps as tanking (status.cpp:1671).
    if(source!==undefined)fixedHit(ctx.step,source,protector,hit.amount,255,hit.skillId===null)
    return source===undefined?hit:{...hit,amount:0,blocked:true}
  }
})
// ref: battle.cpp:1554-1555; AutoGuard's successful block performs Shrink's knockback.
registerStatus('Shrink',{})
