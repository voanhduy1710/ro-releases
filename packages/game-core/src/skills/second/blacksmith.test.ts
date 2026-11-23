import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {tickZonesAt} from '../zones.ts'
import {hitChance} from '../../combat/hit.ts'
import {playerFighter} from '../../engine/fighter.ts'
import {modifierExactly} from '../../equipment/bonus-set.ts'
import {statusAspdRate,statusHandler} from '../../statuses/registry.ts'
import {breakEquip,repairGear} from '../../statuses/gear-break.ts'
import {createRng} from '../../rng.ts'
import '../all.ts'

function fixed(skills:Record<string,number>={},dex=150){
  const f=skillTest({job:'Blacksmith',skills,stats:{dex},target:{hp:100000,maxHp:100000,def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,size:'Large'}})
  arm(f)
  return f
}
function arm(f:ReturnType<typeof skillTest>,type:'1hAxe'|'Dagger'|'1hSword'='1hAxe'){f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type,element:'Neutral',refine:0}}
function use(f:ReturnType<typeof skillTest>,name:string,level:number){const ctx=f.context(name,level);skillHandler(ctx.skill.id)!.use(ctx);return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)}
function ally(f:ReturnType<typeof skillTest>,id:string,type:'1hAxe'|'1hSword'){const p:typeof f.player={...f.player,id,statuses:{},weapon:{...f.player.weapon,type}};f.enc.players.push(p);return p}

describe('Blacksmith reference skills',()=>{
  it('Hilt Binding: STR + 1, status attack + 4 and + 4 flat on weapon hits except Cart Revolution',()=>{
    const f=fixed({BS_HILTBINDING:1}),ch=f.draft.state.characters.c1!
    const plain=playerFighter({...ch,skills:{}},f.draft.state,f.step.data),bound=playerFighter(ch,f.draft.state,f.step.data)
    expect(bound.stats.str-plain.stats.str).toBe(1)
    expect(bound.baseAtk-plain.baseAtk).toBeGreaterThanOrEqual(4)
    arm(f)
    expect(use(f,'MC_MAMMONITE',1)).toEqual([154])
    expect(use(f,'MC_CARTREVOLUTION',1)).toEqual([154,250])
  })
  it('Weaponry Research 10: HIT + 20, hit chance + 20% of itself, + 20 flat damage',()=>{
    const f=fixed({BS_WEAPONRESEARCH:10}),ch=f.draft.state.characters.c1!
    const plain=playerFighter({...ch,skills:{}},f.draft.state,f.step.data),trained=playerFighter(ch,f.draft.state,f.step.data)
    expect(trained.hit-plain.hit).toBe(20)
    f.player.hit=20;f.monster.flee=50
    expect(hitChance(f.player,f.monster)).toBe(50+10)
    expect(use(f,'MC_MAMMONITE',1)).toEqual([170])
  })
  it('Skin Tempering 5: Neutral 5% and Fire 25% resistance',()=>{
    const f=fixed({BS_SKINTEMPER:5}),p=playerFighter(f.draft.state.characters.c1!,f.draft.state,f.step.data)
    expect(modifierExactly(p.bonuses,'damageReductionFromElement','Fire')).toBe(25)
    expect(modifierExactly(p.bonuses,'damageReductionFromElement','Neutral')).toBe(5)
  })
  it('Adrenaline Rush: 300 quicken on oneself, 200 on an axe-holding ally, none on a sword ally; Hilt Binding +10% time',()=>{
    const f=fixed({BS_HILTBINDING:1});f.step.world=null
    const axe=ally(f,'p2','1hAxe'),sword=ally(f,'p3','1hSword')
    use(f,'BS_ADRENALINE',5)
    expect(f.player.statuses.Adrenaline).toMatchObject({endsAtMs:165000,vals:[1,300]})
    expect(axe.statuses.Adrenaline?.vals).toEqual([0,200])
    expect(sword.statuses.Adrenaline).toBeUndefined()
    expect(statusAspdRate(f.player.statuses)).toBe(-300)
  })
  it('a party copy does not replace one\'s own Adrenaline Rush',()=>{
    const f=fixed();f.step.world=null
    const axe=ally(f,'p2','1hAxe')
    axe.statuses={Adrenaline:{level:1,endsAtMs:5000,vals:[1,300],sourceId:'p2',nextTickAtMs:null}}
    use(f,'BS_ADRENALINE',5)
    expect(axe.statuses.Adrenaline?.vals).toEqual([1,300])
  })
  it('Weapon Perfection removes the weapon size penalty (dagger vs Large: 50% to 100%)',()=>{
    const f=fixed();arm(f,'Dagger')
    expect(use(f,'MC_MAMMONITE',1)).toEqual([75])
    use(f,'BS_WEAPONPERFECT',1);arm(f,'Dagger')
    expect(f.player.statuses.WeaponPerfection).toMatchObject({endsAtMs:10000})
    expect(use(f,'MC_MAMMONITE',1)).toEqual([75,150])
  })
  it.each([[1,155],[5,175]])('Over Thrust %i raises the caster\'s ratio by 5 per level',(level,expected)=>{
    const f=fixed();use(f,'BS_OVERTHRUST',level);arm(f)
    expect(use(f,'MC_MAMMONITE',1)).toEqual([expected])
  })
  it('Over Thrust gives party members + 5 only',()=>{
    const f=fixed();f.step.world=null
    const axe=ally(f,'p2','1hAxe')
    use(f,'BS_OVERTHRUST',5)
    expect(f.player.statuses.Overthrust?.vals).toEqual([1,25])
    expect(axe.statuses.Overthrust?.vals).toEqual([0,5])
  })
  it('Maximize Power takes the highest weapon roll and drains 1 SP per interval until SP runs out',()=>{
    const f=fixed({},1)
    f.step.rng=createRng(3)
    use(f,'BS_MAXIMIZE',5);arm(f)
    expect(f.player.statuses.Maximizepower?.vals).toEqual([5000])
    expect(use(f,'MC_MAMMONITE',1)).toEqual([150])
    const handler=statusHandler('Maximizepower')!,name='Maximizepower'
    f.player.sp=1
    handler.tick!({step:f.step,self:f.player,name,status:f.player.statuses[name]!})
    expect(f.player.sp).toBe(0)
    handler.tick!({step:f.step,self:f.player,name,status:f.player.statuses[name]!})
    expect(f.player.statuses[name]).toBeUndefined()
  })
  it('Maximize Power is a toggle',()=>{
    const f=fixed();use(f,'BS_MAXIMIZE',1);expect(f.player.statuses.Maximizepower).toBeDefined()
    use(f,'BS_MAXIMIZE',1);expect(f.player.statuses.Maximizepower).toBeUndefined()
  })
  it.each([[1,3000],[5,7000]])('Hammer Fall %i stuns every enemy a second later at min(20+10lv, 50+5lv)%',(level,rate)=>{
    let stunned=0
    for(let seed=1;seed<=200;seed++){
      const f=fixed();f.monster.stats={...f.monster.stats,vit:0,luk:0};f.monster.level=f.player.level;f.step.rng=createRng(seed)
      use(f,'BS_HAMMERFALL',level)
      expect(f.monster.statuses.Stun).toBeUndefined()
      f.step.atMs=1000;f.enc.nowMs=1000;tickZonesAt(f.step)
      if(f.monster.statuses.Stun!==undefined)stunned++
      expect(f.enc.zones).toEqual([])
    }
    expect(Math.abs(stunned/200-rate/10000)).toBeLessThan(0.1)
  })
  it('gear breaking: a sword breaks and is unworn until rest, an axe never breaks, Chemical Protection blocks it',()=>{
    const f=skillTest({job:'Blacksmith'})
    f.player.weapon={...f.player.weapon,type:'1hSword'}
    expect(breakEquip(f.step,f.player,f.player,['weapon'],10000)).toEqual(['weapon'])
    expect(f.player.statuses.BrokenWeapon).toBeDefined()
    expect(f.player.weapon.type).toBe('Fist')
    const ch=f.draft.state.characters.c1!
    expect(repairGear(ch).statuses.BrokenWeapon).toBeUndefined()
    const g=skillTest({job:'Blacksmith'});g.player.weapon={...g.player.weapon,type:'1hAxe'}
    expect(breakEquip(g.step,g.player,g.player,['weapon'],10000)).toEqual([])
    const h=skillTest({job:'Blacksmith'});h.player.weapon={...h.player.weapon,type:'1hSword'};h.player.statuses={Cp_Weapon:{level:1,endsAtMs:9999,vals:[],sourceId:null,nextTickAtMs:null}}
    expect(breakEquip(h.step,h.player,h.player,['weapon'],10000)).toEqual([])
  })
  it('a monster\'s gear is only stripped by an attacker under Meltdown (break_mob_equip: no)',()=>{
    const f=fixed()
    expect(breakEquip(f.step,f.player,f.monster,['weapon','armor'],10000)).toEqual([])
    f.player.statuses={Meltdown:{level:1,endsAtMs:9999,vals:[100,70],sourceId:null,nextTickAtMs:null}}
    expect(breakEquip(f.step,f.player,f.monster,['weapon','armor'],10000)).toEqual(['weapon','armor'])
    expect(f.monster.statuses.Stripweapon?.vals).toEqual([0,25])
    expect(f.monster.statuses.Striparmor?.vals).toEqual([0,40])
    // status.cpp:6933: VIT - 40%, and the VIT share of DEF2 / MDEF2 with it.
    const body={...f.monster,stats:{...f.monster.stats,vit:50},def2:50,mdef2:25}
    statusHandler('Striparmor')!.fighter!(f.monster.statuses.Striparmor!,body)
    expect([body.stats.vit,body.def2,body.mdef2]).toEqual([30,30,15])
  })
  it('keeps crafting and Soul Link skills unregistered',()=>{
    for(const name of ['BS_IRON','BS_STEEL','BS_ENCHANTEDSTONE','BS_ORIDEOCON','BS_DAGGER','BS_SWORD','BS_TWOHANDSWORD','BS_AXE','BS_MACE','BS_KNUCKLE','BS_SPEAR','BS_REPAIRWEAPON','BS_GREED','BS_ADRENALINE2','BS_FINDINGORE']){
      const f=skillTest({job:'Blacksmith'});expect(hasSkillHandler(f.step.data.skillByName(name)!.id)).toBe(false)
    }
  })
})
