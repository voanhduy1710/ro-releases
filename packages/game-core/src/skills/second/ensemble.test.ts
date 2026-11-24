import {describe,expect,it} from 'vitest'
import {skillHandler,hasSkillHandler} from '../registry.ts'
import {stopPerformance} from '../performance.ts'
import {itemNeed} from '../pipeline.ts'
import {statusResist} from '../../statuses/resistance.ts'
import {reportDeath} from '../../fight/damage.ts'
import {modifierFor} from '../../equipment/bonus-set.ts'
import {skillCoverage} from '../coverage.ts'
import {troupe} from './performer-test-kit.ts'
import {skillTest} from '../testkit.ts'
import {startStatus} from '../../fight/status-changes.ts'
import {tryMonsterLines} from '../monster-ai.ts'
import '../all.ts'

const VIOLIN=1901,ROPE=1950,SWORD=1101,NAGAN=1130
const ENSEMBLES=['BD_LULLABY','BD_RICHMANKIM','BD_ETERNALCHAOS','BD_DRUMBATTLEFIELD','BD_RINGNIBELUNGEN','BD_ROKISWEIL','BD_INTOABYSS','BD_SIEGFRIED','BD_ENCORE']
function duo(level=5,allyWeapon=SWORD){
  const skills=Object.fromEntries(ENSEMBLES.map(name=>[name,name==='BD_ENCORE'||name==='BD_ROKISWEIL'?1:level]))
  const f=troupe([
    {job:'Bard',stats:{int:50},weapon:VIOLIN,skills},
    {job:'Dancer',female:true,stats:{int:50},weapon:ROPE,skills},
    {job:'Knight',weapon:allyWeapon}])
  f.monster.hp=f.monster.maxHp=100000
  return {...f,bard:f.players[0]!,dancer:f.players[1]!,ally:f.players[2]!}
}
function play(f:ReturnType<typeof duo>,name:string,level:number){const ctx=f.context(f.bard,name,level,f.bard);skillHandler(ctx.skill.id)!.use(ctx)}

describe('Bard and Dancer ensembles',()=>{
  it('Lullaby puts every monster to sleep at (INT + partner INT + 100..300) x 10 every 6 s; the sleep outlasts the song (lullaby.cpp:16-19)',()=>{
    const f=duo();f.monster.level=70;f.monster.stats={...f.monster.stats,int:0,luk:0}
    expect([f.bard.stats.int,f.dancer.stats.int]).toEqual([50,50])
    const rates:number[]=[],rolls:number[][]=[]
    f.step.rng={...f.step.rng,int:(min,max)=>{rolls.push([min,max]);return 200},chance:rate=>{rates.push(rate);return true}}
    play(f,'BD_LULLABY',1)
    expect(f.dancer.statuses.Dancing).toBeDefined()
    f.at(6000)
    expect(rolls).toEqual([[100,300]])
    expect(rates).toEqual([3000])
    expect(f.monster.statuses.Sleep!.endsAtMs).toBe(6000+30000)
    stopPerformance(f.step,f.dancer)
    expect(f.bard.statuses.Dancing).toBeUndefined()
    expect(f.monster.statuses.Sleep).toBeDefined()
  })
  it('Mr. Kim A Rich Man 5 marks a monster killed under it for 25 + 55 percent more exp (skill.cpp:5974; mob.cpp:3087)',()=>{
    const f=duo();play(f,'BD_RICHMANKIM',5)
    expect(f.monster.statuses.Richmankim!.vals).toEqual([80])
    expect(f.ally.statuses.Richmankim).toBeUndefined()
    f.monster.hp=0;reportDeath(f.step,f.monster)
    expect(f.monster.expBonusPercent).toBe(80)
  })
  it('Eternal Chaos sets every monster\'s soft DEF to 0 while it plays (status.cpp:7868)',()=>{
    const f=duo();f.monster.def2=50;play(f,'BD_ETERNALCHAOS',1)
    expect(f.monster.def2).toBe(0)
  })
  it('A Drum on the Battlefield 5 adds 150 weapon attack and 12 DEF to the party, including the partner (skill.cpp:5966-5969)',()=>{
    const f=duo(),atk=f.ally.weapon.atk,def=f.ally.def,partnerAtk=f.dancer.weapon.atk
    play(f,'BD_DRUMBATTLEFIELD',5)
    expect(f.ally.statuses.Drumbattle!.vals).toEqual([150,12])
    expect([f.ally.weapon.atk,f.ally.def]).toEqual([atk+150,def+12])
    expect(f.dancer.weapon.atk).toBe(partnerAtk+150)
    expect(f.bard.statuses.Drumbattle).toBeUndefined()
  })
  it('The Ring of Nibelungen 5 adds 175 attack only to a level 4 weapon (skill.cpp:5970; status.cpp:7359-7369)',()=>{
    const f=duo(5,NAGAN),atk=f.ally.weapon.atk
    expect(f.ally.weapon.level).toBe(4)
    play(f,'BD_RINGNIBELUNGEN',5)
    expect(f.ally.weapon.atk).toBe(atk+175)
    const g=duo(),low=g.ally.weapon.atk
    play(g,'BD_RINGNIBELUNGEN',5)
    expect(g.ally.statuses.Nibelungen).toBeDefined()
    expect(g.ally.weapon.atk).toBe(low)
  })
  it('Into the Abyss waives gemstones; Abracadabra and Ganbantein still need one less (skill.cpp:9936-9949)',()=>{
    const f=duo(),wall=f.data.skillByName('MG_SAFETYWALL')!,ganbantein=f.data.skillByName('HW_GANBANTEIN')!
    expect(itemNeed(f.ally,wall,717,1)).toBe(1)
    play(f,'BD_INTOABYSS',1)
    expect(itemNeed(f.ally,wall,717,1)).toBe(0)
    expect(itemNeed(f.ally,ganbantein,715,2)).toBe(1)
    expect(itemNeed(f.ally,wall,1001,1)).toBe(1)
  })
  it('Into the Abyss: a failed Stone Curse gives back no gemstone it never took (stonecurse.cpp:44)',()=>{
    const f=skillTest({job:'Mage',target:{race:'Undead'}}),refunded:number[]=[]
    startStatus(f.step,f.player,'Intoabyss',{level:1,endsAtMs:60000})
    skillHandler(16)!.use({...f.context('MG_STONECURSE',10),refundItem:(id,amount)=>refunded.push(id,amount)})
    expect(refunded).toEqual([])
  })
  it('Mr. Kim A Rich Man never reaches a boss (status.yml BossResist; status.cpp status_change_start)',()=>{
    const f=troupe([{job:'Bard',weapon:VIOLIN,skills:{BD_RICHMANKIM:5}},{job:'Dancer',female:true,weapon:ROPE,skills:{BD_RICHMANKIM:5}}],1086)
    const ctx=f.context(f.players[0]!,'BD_RICHMANKIM',5,f.players[0]!);skillHandler(ctx.skill.id)!.use(ctx)
    expect(f.players[0]!.statuses.Dancing).toBeDefined()
    expect(f.monster.statuses.Richmankim).toBeUndefined()
  })
  it('Invulnerable Siegfried 5 gives 80% elemental and 50% status resistance (skill.cpp:5976-5979; status.cpp:9906)',()=>{
    const f=duo()
    const before=statusResist(f.monster,f.ally,'Stun',10000,5000)
    play(f,'BD_SIEGFRIED',5)
    expect(f.ally.statuses.Siegfried!.vals).toEqual([80,50])
    expect(modifierFor(f.ally.bonuses,'damageReductionFromElement','Fire')).toBe(80)
    expect(modifierFor(f.ally.bonuses,'damageReductionFromElement','Neutral')).toBe(0)
    const vit=f.ally.stats.vit*100
    expect(before.ratePer10000).toBe(Math.ceil((10000-Math.trunc(10000*vit/10000)-(f.ally.stats.luk*10+f.ally.level*10-f.monster.level*10))/10)*10)
    const after=statusResist(f.monster,f.ally,'Stun',10000,5000)
    expect(after.ratePer10000).toBe(Math.ceil((10000-Math.trunc(10000*(vit+5000)/10000)-(f.ally.stats.luk*10+f.ally.level*10-f.monster.level*10))/10)*10)
  })
  it('ensemble effects end at once with the ensemble, with no linger (skill.cpp:7700-7720)',()=>{
    const f=duo();play(f,'BD_DRUMBATTLEFIELD',5)
    f.at(1000);stopPerformance(f.step,f.bard)
    expect(f.ally.statuses.Drumbattle).toBeUndefined()
    expect(f.enc.zones).toEqual([])
  })
  it('Encore replays the last dance at half its SP cost and costs nothing itself (skill.cpp:9607-9610, 9771-9772)',()=>{
    const f=duo(),encore=f.data.skillByName('BD_ENCORE')!
    expect(skillHandler(encore.id)!.usableOn!(f.bard,f.bard)).toBe(false)
    play(f,'BD_DRUMBATTLEFIELD',5)
    expect(f.bard.lastDance).toEqual({skillId:309,level:5})
    expect(f.dancer.lastDance).toEqual({skillId:309,level:5})
    f.at(1000);stopPerformance(f.step,f.bard)
    expect(skillHandler(encore.id)!.usableOn!(f.bard,f.bard)).toBe(true)
    const sp=f.bard.sp
    play(f,'BD_ENCORE',1)
    expect(f.bard.statuses.Dancing!.vals![0]).toBe(309)
    expect(f.ally.statuses.Drumbattle).toBeDefined()
    // Encore's own 1 SP was paid by the pipeline before the handler and is refunded; the test calls the handler
    // directly, so the refund shows as +1 here. Drum 5 costs 60, halved: 30.
    expect(f.bard.sp).toBe(Math.min(f.bard.maxSp,sp+1)-30)
  })
  it('requires a Bard-class and a Dancer-class partner who knows the ensemble',()=>{
    const f=duo();f.dancer.skills={}
    play(f,'BD_DRUMBATTLEFIELD',5)
    expect(f.bard.statuses.Dancing).toBeUndefined()
    expect(f.enc.zones ?? []).toEqual([])
  })
  it('Loki\'s Veil stops every monster\'s skill lines while it plays, not the party\'s (status.cpp:2192-2201)',()=>{
    const f=duo(),line={skillId:186,level:1,state:'any' as const,rate:10000,castTime:0,delay:0,interruptible:true,target:{kind:'target' as const},condition:{kind:'always' as const},params:[]}
    play(f,'BD_ROKISWEIL',1)
    expect(f.monster.statuses.Rokisweil).toBeDefined()
    expect(f.ally.statuses.Rokisweil).toBeUndefined()
    expect(tryMonsterLines(f.step,f.monster,[line],null)).toBe(false)
    stopPerformance(f.step,f.dancer)
    expect(f.monster.statuses.Rokisweil).toBeUndefined()
    expect(tryMonsterLines(f.step,f.monster,[line],null)).toBe(true)
  })
  it('Loki\'s Veil does not reach a boss-class monster (status.yml Rokisweil: BossResist)',()=>{
    const f=duo();f.monster.mobId=1039
    play(f,'BD_ROKISWEIL',1)
    expect(f.monster.statuses.Rokisweil).toBeUndefined()
  })
  it('leaves Amp (skip list) unregistered',()=>{
    expect(hasSkillHandler(304)).toBe(false)
  })
  it('Bard and Dancer performer skills: only the reported exclusions are missing',()=>{
    const issues=skillCoverage(loadData(),['Bard','Dancer'],{BD_ADAPTATION:{}},[]).filter(issue=>/^(BA|DC|BD)_/.test(issue))
    expect(issues).toEqual(['BA_PANGVOICE: missing implementation','DC_UGLYDANCE: missing implementation'])
  })
})
function loadData(){return duo().data}
