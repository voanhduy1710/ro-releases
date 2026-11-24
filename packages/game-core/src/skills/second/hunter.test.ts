import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {runNormalHitEffects} from '../passives.ts'
import {tickZonesAt} from '../zones.ts'
import {hasStatus} from '../../statuses/engine.ts'
import {stepEncounter} from '../../fight/step.ts'
import {skillCoverage} from '../coverage.ts'
import {loadTestData} from '../../data/test-data.ts'
import type {Rng} from '../../rng.ts'
import type {Combatant} from '../../state/types.ts'
import '../all.ts'
import './hunter.ts'

const TARGET:Partial<Combatant>={mobId:1002,level:70,hp:100000,maxHp:100000,sp:1000,maxSp:1000,def:0,def2:0,mdef:0,mdef2:0,flee:0,element:'Neutral',elementLevel:1,size:'Medium',race:'Formless',stats:{str:1,agi:0,vit:0,int:0,dex:1,luk:0}}
function hunter(skills:Record<string,number>={},misc?:{dex:number;int:number;luk?:number}){
  const f=skillTest({job:'Hunter',stats:{dex:150},skills,target:{...TARGET}})
  f.player.baseAtk=0;f.player.weapon={atk:100,level:1,type:'Bow',element:'Neutral',refine:0}
  if(misc!==undefined) f.player.stats={...f.player.stats,dex:misc.dex,int:misc.int,luk:misc.luk ?? f.player.stats.luk}
  return f
}
type F=ReturnType<typeof hunter>
const at=(f:F,ms:number)=>{f.step.atMs=ms;f.enc.nowMs=ms;tickZonesAt(f.step)}
const damages=(f:F)=>f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
const second=(f:F)=>{const m2={...f.monster,id:'m2',statuses:{}};f.enc.monsters.push(m2);return m2}
/** Always the low end: every hit roll lands, and `int(0, 999)` answers `roll`. */
const fixedRng=(roll:number,captured?:number[]):Rng=>({next:()=>0,int:(lo,hi)=>hi===999?roll:lo,chance:r=>{captured?.push(r);return true},state:()=>0})
function trap(f:F,name:string,level:number){skillHandler(f.context(name,level).skill.id)!.use(f.context(name,level));at(f,1000)}

describe('Hunter reference skills',()=>{
  it.each([[1,{},{dex:50,int:30},[120],1],[5,{HT_STEELCROW:10},{dex:99,int:1},[790,790],5]] as const)(
    'Blitz Beat %i: (DEX/10 + INT/2 + Steel Crow × 3 + 40) × 2 per hit, every monster at full damage (battle.cpp:6387)',
    (level,skills,stats,expected,hits)=>{
      const f=hunter({...skills},stats)
      if(expected.length===2) second(f)
      skillHandler(129)!.use(f.context('HT_BLITZBEAT',level))
      expect(damages(f)).toEqual(expected)
      expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({hits})
    })
  it('automatic Blitz Beat: LUK chance, level capped by job level, damage split among the monsters (skill.cpp:1351-1359; battle.cpp:6385)',()=>{
    const f=hunter({HT_BLITZBEAT:5,HT_FALCON:1},{dex:50,int:30,luk:30})
    f.draft.state.characters.c1={...f.draft.state.characters.c1!,jobLevel:25}
    second(f)
    // LUK 30: rnd()%1000 <= 30*10/3+1 = 101. Job level 25: level min(5, 34/10) = 3. 120 / 2 monsters = 60, × 3 hits.
    f.step.rng=fixedRng(101)
    runNormalHitEffects(f.step,f.player,f.monster)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>[e.skillId,e.damage,e.hits])).toEqual([[129,180,3],[129,180,3]])
    f.step.events=[];f.step.rng=fixedRng(102)
    runNormalHitEffects(f.step,f.player,f.monster)
    expect(damages(f)).toEqual([])
  })
  it('automatic Blitz Beat needs a bow and Falcon Mastery',()=>{
    const f=hunter({HT_BLITZBEAT:5},{dex:50,int:30,luk:30});f.step.rng=fixedRng(0)
    runNormalHitEffects(f.step,f.player,f.monster)
    expect(damages(f)).toEqual([])
    const g=hunter({HT_BLITZBEAT:5,HT_FALCON:1},{dex:50,int:30,luk:30});g.step.rng=fixedRng(0)
    g.player.weapon={...g.player.weapon,type:'Dagger'}
    runNormalHitEffects(g.step,g.player,g.monster)
    expect(damages(g)).toEqual([])
  })
  it('a normal bow attack that connects sets off the automatic Blitz Beat in the fight loop',()=>{
    const f=hunter({HT_BLITZBEAT:1,HT_FALCON:1},{dex:50,int:30,luk:30})
    f.draft.state.characters.c1={...f.draft.state.characters.c1!,jobLevel:50}
    delete f.enc.engageCells
    f.enc.next={[f.player.id]:100}
    const result=stepEncounter(f.enc,100,fixedRng(0),f.step.data,{world:f.step.world!})
    expect(result.events.map(e=>e.kind)).toContain('attack')
    expect(result.events.find(e=>e.kind==='skillDamage')).toMatchObject({skillId:129,damage:120,hits:1})
  })
  it.each([[1,162],[5,812]])('Land Mine %i: level × (DEX + 75) × (100 + INT) / 100, one target, Stun 10% (battle.cpp:6364; landmine.cpp:19)',(level,damage)=>{
    const f=hunter({},{dex:50,int:30}),rates:number[]=[];second(f)
    f.step.rng=fixedRng(0,rates)
    trap(f,'HT_LANDMINE',level)
    expect(damages(f)).toEqual([damage])
    expect(rates).toEqual([1000])
    expect(hasStatus(f.monster,'Stun')).toBe(true)
    expect(f.enc.zones).toEqual([])
  })
  // DEX 51 shows the reference's floating DEX/2: integer halves would give 97 and 129.
  it.each([[1,98],[5,490]])('Blast Mine %i: level × (DEX/2 + 50) × (100 + INT) / 100 on every monster (battle.cpp:6367)',(level,damage)=>{
    const f=hunter({},{dex:51,int:30});second(f)
    trap(f,'HT_BLASTMINE',level)
    expect(damages(f)).toEqual([damage,damage])
  })
  it.each([[1,130],[5,653]])('Claymore Trap %i: level × (DEX/2 + 75) × (100 + INT) / 100 on every monster (battle.cpp:6370)',(level,damage)=>{
    const f=hunter({},{dex:51,int:30});second(f)
    trap(f,'HT_CLAYMORETRAP',level)
    expect(damages(f)).toEqual([damage,damage])
  })
  it('a trap with no monster yet waits armed and goes off on the next one to arrive',()=>{
    const f=hunter({},{dex:50,int:30})
    const monster=f.monster;f.enc.monsters=[]
    skillHandler(116)!.use({...f.context('HT_LANDMINE',1),target:null})
    at(f,1000)
    expect(f.enc.zones).toHaveLength(1)
    f.enc.monsters=[monster];at(f,2000)
    expect(damages(f)).toEqual([162])
  })
  it.each([[1,5100,0,1002],[5,15000,50,1002],[5,5100,0,1038]])('Ankle Snare %i holds %i ms (AGI %i, mob %i): duration2, a fifth on bosses, AGI cut, floor 30 × (lv + 100) (skill.cpp:6998-7006)',(level,ms,agi,mobId)=>{
    const f=hunter();f.monster.mobId=mobId;f.monster.stats={...f.monster.stats,agi}
    f.enc.engageCells=15;f.enc.next[f.monster.id]=3000
    trap(f,'HT_ANKLESNARE',level)
    expect(f.monster.statuses.Ankle).toMatchObject({endsAtMs:1000+ms})
    // Still walking up: its arrival moves back by the whole hold.
    expect(f.enc.next[f.monster.id]).toBe(3000+ms)
  })
  it('Ankle Snare does not delay a monster that has already arrived',()=>{
    const f=hunter();f.enc.next[f.monster.id]=1500
    trap(f,'HT_ANKLESNARE',1)
    expect(hasStatus(f.monster,'Ankle')).toBe(true)
    expect(f.enc.next[f.monster.id]).toBe(1500)
  })
  it.each([[1,200],[5,800]])('Shockwave Trap %i drains (15 × level + 5)% of max SP (shockwavetrap.cpp:19; status.cpp:1931)',(level,drain)=>{
    const f=hunter();trap(f,'HT_SHOCKWAVE',level)
    expect(f.monster.sp).toBe(1000-drain)
    expect(damages(f)).toEqual([])
  })
  it('Skid Trap knocks its target back 6 cells at level 1 (data knockback; skill.cpp:6976-6981)',()=>{
    const f=hunter();f.enc.next[f.monster.id]=3000
    trap(f,'HT_SKIDTRAP',1)
    expect(f.step.events!.find(e=>e.kind==='knockedBack')).toMatchObject({cells:6,delayMs:2400})
    expect(f.enc.next[f.monster.id]).toBe(5400)
  })
  it.each([[1,5000],[5,9000]])('Sandman %i: Sleep at (10 × level + 40)% on every monster (sandman.cpp:19)',(level,rate)=>{
    const f=hunter(),rates:number[]=[];second(f);f.step.rng=fixedRng(0,rates)
    trap(f,'HT_SANDMAN',level)
    expect(rates).toEqual([rate,rate])
    expect(f.enc.monsters.every(m=>hasStatus(m,'Sleep'))).toBe(true)
  })
  it('Flasher blinds its one target (data splash 0) and does not go off on a plant boss (flasher.cpp:19; skill.cpp:7074)',()=>{
    const f=hunter();const m2=second(f)
    trap(f,'HT_FLASHER',1)
    expect(hasStatus(f.monster,'Blind')).toBe(true)
    expect(hasStatus(m2,'Blind')).toBe(false)
    const g=hunter();g.monster.mobId=1090;g.monster.race='Plant'
    trap(g,'HT_FLASHER',1)
    expect(hasStatus(g.monster,'Blind')).toBe(false)
    expect(g.enc.zones).toHaveLength(1)
  })
  it('Freezing Trap is a 100% weapon attack on every monster and freezes on a hit (freezingtrap.cpp:21)',()=>{
    const f=hunter();second(f)
    trap(f,'HT_FREEZINGTRAP',2)
    expect(damages(f)).toEqual([100,100])
    // 6000 ms (duration2, level 2) + 10 from the caster's LUK 1 in the reference Freeze resistance (statuses/resistance.ts).
    expect(f.enc.monsters.map(m=>m.statuses.Freeze?.endsAtMs)).toEqual([7010,7010])
  })
  it('Detecting reveals hidden monsters and party members (Hiding, Cloaking) but not Chase Walk (status.cpp:15249-15255)',()=>{
    const f=hunter()
    f.monster.statuses={Hiding:{level:1,endsAtMs:99999}}
    const m2=second(f);m2.statuses={Cloaking:{level:1,endsAtMs:99999},Chasewalk:{level:1,endsAtMs:99999}}
    f.player.statuses={...f.player.statuses,Hiding:{level:1,endsAtMs:99999}}
    skillHandler(130)!.use(f.context('HT_DETECTING',1))
    expect([hasStatus(f.monster,'Hiding'),hasStatus(m2,'Cloaking'),hasStatus(m2,'Chasewalk'),hasStatus(f.player,'Hiding')]).toEqual([false,false,true,false])
  })
  it('Phantasmic Arrow deals 150% and knocks back 3 cells (phantasmicarrow.cpp:15)',()=>{
    const f=hunter();f.enc.next[f.monster.id]=3000
    skillHandler(1009)!.use(f.context('HT_PHANTASMIC',1))
    expect(damages(f)).toEqual([150])
    expect(f.enc.next[f.monster.id]).toBe(4200)
  })
  it.each([['Brute',190],['Insect',190],['Formless',150]] as const)('Beast Bane 10 adds 40 mastery damage against %s only (battle.cpp:2302-2303)',(race,damage)=>{
    const f=hunter({HT_BEASTBANE:10});f.monster.race=race
    skillHandler(1009)!.use(f.context('HT_PHANTASMIC',1))
    expect(damages(f)).toEqual([damage])
  })
  it('every Hunter tree skill is registered, skipped or excluded exactly once',()=>{
    expect(skillCoverage(loadTestData(),['Hunter'],{HT_REMOVETRAP:{},HT_SPRINGTRAP:{},HT_TALKIEBOX:{},HT_POWER:{},AC_MAKINGARROW:{}},[])).toEqual([])
    for(const id of [124,125,131,499,147]) expect(hasSkillHandler(id)).toBe(false)
  })
})
