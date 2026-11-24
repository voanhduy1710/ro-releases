import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {tickStatusesAt,hasStatus} from '../../statuses/engine.ts'
import '../swordman.ts'
import '../acolyte.ts'

describe('Swordman first-job carry-over',()=>{
  it('Fatal Blow lets Bash 10 at base level 70 attempt 3500/10000 stun (bash.cpp:28)',()=>{
    const f=skillTest({job:'Swordman',baseLevel:70,stats:{dex:150},skills:{SM_FATALBLOW:1},target:{level:70,hp:10000,maxHp:10000,def:0,def2:0,flee:0,stats:{str:1,agi:1,vit:0,int:1,dex:1,luk:0}}})
    let rate=0
    f.step.rng={next:()=>0,int:()=>0,chance:r=>{rate=r;return true},state:()=>0}
    skillHandler(5)!.use({...f.context('SM_BASH',10),rng:f.step.rng})
    expect(rate).toBe(3500)
    expect(hasStatus(f.monster,'Stun')).toBe(true)
    expect(hasSkillHandler(145)).toBe(true)
  })
  it('Auto Berserk checks every 100ms, adds Provoke 10 at one-quarter HP and removes it after healing',()=>{
    const f=skillTest({job:'Swordman',stats:{vit:43}}),ctx=f.context('SM_AUTOBERSERK')
    skillHandler(146)!.use(ctx)
    expect(f.player.statuses.AutoBerserk).toMatchObject({nextTickAtMs:100,endsAtMs:Number.MAX_SAFE_INTEGER})
    f.player.hp=Math.trunc(f.player.maxHp/4)
    const defense=f.player.def2
    f.step.atMs=100;f.enc.nowMs=100;tickStatusesAt(f.step)
    expect(f.player.statuses.Provoke).toMatchObject({level:10,vals:[0,0,1]})
    expect(f.player.def2).toBe(defense-Math.trunc(defense*55/100))
    f.player.hp=f.player.maxHp
    f.step.atMs=200;f.enc.nowMs=200;tickStatusesAt(f.step)
    expect(hasStatus(f.player,'Provoke')).toBe(false)
    skillHandler(146)!.use(f.context('SM_AUTOBERSERK'))
    expect(hasStatus(f.player,'AutoBerserk')).toBe(false)
  })
  it('Cure, inherited by Crusader, removes Silence, Blind and Confusion',()=>{
    const f=skillTest({job:'Crusader'})
    f.player.statuses={Silence:{level:1,endsAtMs:10000},Blind:{level:1,endsAtMs:10000},Confusion:{level:1,endsAtMs:10000},Blessing:{level:1,endsAtMs:10000}}
    skillHandler(35)!.use({...f.context('AL_CURE'),target:f.player})
    expect(Object.keys(f.player.statuses)).toEqual(['Blessing'])
  })
})
