import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler} from '../registry.ts'
import {passiveMastery} from '../passives.ts'
import {tickZonesAt} from '../zones.ts'
import {tickStatusesAt,hasStatus,applyStatus} from '../../statuses/engine.ts'
import {hurt} from '../../fight/damage.ts'
import {regenBasisPoints} from '../../rules/rest.ts'
import {skillCoverage} from '../coverage.ts'
import {loadTestData} from '../../data/test-data.ts'
import type {Rng} from '../../rng.ts'
import type {Combatant} from '../../state/types.ts'
import './priest.ts'
import '../all.ts'

const plain={mobId:null,level:70,hp:100000,maxHp:100000,def:0,def2:0,mdef:0,mdef2:0,flee:0,element:'Neutral' as const,elementLevel:1,race:'Brute' as const,
  stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:0}}
function fixed(target:Partial<Combatant>={}){
  const f=skillTest({job:'Priest',target:{...plain,...target}});f.step.world=null
  f.player.matkMin=f.player.matkMax=100
  return f
}
/** Rolls answer `ints` in turn (then the minimum); `chance` records each rate. */
function scripted(ints:number[]=[],answer=true){
  const rates:number[]=[]
  const rng:Rng={next:()=>0,int:min=>ints.shift() ?? min,chance:r=>{rates.push(r);return answer},state:()=>0}
  return {rng,rates}
}
function use(f:ReturnType<typeof fixed>,name:string,level:number,target:Combatant|null=f.monster,rng?:Rng){
  if(rng!==undefined)f.step.rng=rng
  const ctx=f.context(name,level)
  skillHandler(ctx.skill.id)!.use({...ctx,target,rng:f.step.rng})
  return f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)
}
function ally(f:ReturnType<typeof fixed>,changes:Partial<Combatant>={}):Combatant {
  const member={...f.player,id:`c${f.enc.players.length+1}`,statuses:{},hp:1000,maxHp:1000,sp:100,maxSp:100,...changes}
  f.enc.players.push(member)
  return member
}
function at(f:ReturnType<typeof fixed>,ms:number){f.step.atMs=ms;f.enc.nowMs=ms;tickStatusesAt(f.step);tickZonesAt(f.step)}

describe('Priest reference skills',()=>{
  it('Resurrection 4 stands a fallen member up at 80% max HP and puts it back in the schedule; it needs a fallen member (resurrection.cpp:48-56; status.cpp:1993-2012)',()=>{
    const f=fixed(),handler=skillHandler(54)!
    const fallen=ally(f,{hp:0,maxHp:1001})
    delete f.enc.next[fallen.id]
    expect(handler.usableOn!(f.player,f.player,f.enc)).toBe(true)
    use(f,'ALL_RESURRECTION',4,f.player)
    expect(fallen.hp).toBe(800)
    expect(f.enc.next[fallen.id]).toBeDefined()
    expect(handler.usableOn!(f.player,f.player,f.enc)).toBe(false)
    use(f,'ALL_RESURRECTION',1,f.player)
    expect(fallen.hp).toBe(800)
  })
  it('Resurrection on an Undead enemy is Turn Undead with its own level (resurrection.cpp:13-18; battle.cpp:5900-5924)',()=>{
    const f=fixed({element:'Undead'})
    // chance 20 + LUK 2 + INT 1 + 70 + 200 - 200 = 93 of 1000; roll 93 fails: (70 + 1 + 10) x Holy on Undead 1 (150%).
    expect(use(f,'ALL_RESURRECTION',1,f.monster,scripted([93]).rng)).toEqual([121])
    expect(skillHandler(54)!.usableOn!(f.player,{...f.monster,element:'Neutral'},f.enc)).toBe(false)
  })
  it('Mace Mastery adds 3 per level to maces and two-handed maces only (battle.cpp:2366-2369)',()=>{
    const f=skillTest({job:'Priest',skills:{PR_MACEMASTERY:10}})
    expect(passiveMastery(f.player,f.monster,'Mace')).toBe(30)
    expect(passiveMastery(f.player,f.monster,'2hMace')).toBe(30)
    expect(passiveMastery(f.player,f.monster,'Staff')).toBe(0)
  })
  it.each([[1,5],[5,25]])('Impositio Manus %i adds %i weapon attack (status.cpp:11623-11624,7348-7349)',(level,atk)=>{
    const f=skillTest({job:'Priest'}),before=f.player.weapon.atk
    use(f as never,'PR_IMPOSITIO',level,f.player)
    expect(f.player.weapon.atk-before).toBe(atk)
  })
  it('Suffragium 3 gives another member 45% faster casting and cannot be cast on oneself (status.cpp:11787-11792; NoTargetSelf)',()=>{
    const f=fixed(),member=ally(f)
    expect(skillHandler(67)!.usableOn!(f.player,f.player,f.enc)).toBe(false)
    expect(skillHandler(67)!.usableOn!(f.player,member,f.enc)).toBe(true)
    use(f,'PR_SUFFRAGIUM',3,member)
    expect(member.statuses.Suffragium).toMatchObject({vals:[45],endsAtMs:10000})
  })
  it('Aspersio makes an ally weapon Holy and deals a flat 40 to an Undead enemy (aspersio.cpp:13-28; battle.cpp:5897-5898)',()=>{
    const f=skillTest({job:'Priest'})
    use(f as never,'PR_ASPERSIO',5,f.player)
    expect(f.player.weapon.element).toBe('Holy')
    const g=fixed({element:'Undead'})
    expect(use(g,'PR_ASPERSIO',1)).toEqual([40])
    expect(skillHandler(68)!.usableOn!(g.player,{...g.monster,element:'Neutral'},g.enc)).toBe(false)
  })
  it('B.S. Sacramenti needs two living Acolyte-class members and a caster with 10 SP, charges them 10 SP and blesses the row (skill.cpp:7919-7951,8021-8026; bssacramenti.cpp)',()=>{
    const f=fixed({race:'Demon'}),handler=skillHandler(69)!
    const monk=ally(f,{job:'Monk'})
    expect(handler.usableOn!(f.player,f.monster,f.enc)).toBe(false)
    const acolyte=ally(f,{job:'Acolyte'})
    ally(f,{job:'Knight',id:'k1'})
    expect(handler.usableOn!(f.player,f.monster,f.enc)).toBe(true)
    // The caster's SP gates it (skill.cpp:7951); a partner with 9 SP still counts but pays nothing (status.cpp:1538-1540).
    acolyte.sp=9
    expect(handler.usableOn!(f.player,f.monster,f.enc)).toBe(true)
    const casterSp=f.player.sp
    f.player.sp=9
    expect(handler.usableOn!(f.player,f.monster,f.enc)).toBe(false)
    f.player.sp=casterSp
    acolyte.sp=100
    // Demon: (70 + 1) / 8 x (4 + 8 x 5) = 352, halved as an attack = 176 (skill.cpp:603; battle.cpp:5892-5895).
    expect(use(f,'PR_BENEDICTIO',5)).toEqual([176])
    expect([monk.sp,acolyte.sp]).toEqual([90,90])
    expect(hasStatus(monk,'Benedictio')).toBe(true)
  })
  it('Sanctuary 1 heals 100 a second to hurt members and hits Undead or Demon monsters for half, at most 4 hits, pushing them 2 cells (skill.cpp:539-540,5817-5819,6919-6942,12414-12417)',()=>{
    const f=fixed({race:'Demon'}),member=ally(f,{hp:100})
    use(f,'PR_SANCTUARY',1,f.player)
    // The first unit timer pass, 100 ms after placement (skill.cpp:6766-6771).
    at(f,99)
    expect(member.hp).toBe(100)
    at(f,100)
    expect(member.hp).toBe(200)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage').map(e=>e.damage)).toEqual([50])
    expect(f.step.events!.some(e=>e.kind==='knockedBack')).toBe(true)
    for(const ms of [1100,2100,3100])at(f,ms)
    expect(member.hp).toBe(500)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage')).toHaveLength(4)
  })
  it('Sanctuary 7 heals a flat 777 and ends after its 7 + 3 hits (skill.cpp:539-540)',()=>{
    const f=fixed({race:'Demon'}),member=ally(f,{hp:1,maxHp:5000})
    use(f,'PR_SANCTUARY',7,f.player)
    for(let ms=0;ms<=21000;ms+=1000)at(f,ms)
    expect(f.step.events!.filter(e=>e.kind==='skillDamage')).toHaveLength(10)
    expect(member.hp).toBe(5000)
    expect(f.enc.zones).toEqual([])
  })
  it('Slow Poison stops the poison from taking HP while it lasts (status.cpp:14244)',()=>{
    const f=fixed(),member=ally(f,{hp:1000,maxHp:1000})
    applyStatus(f.step,member,'Poison',{source:f.monster,level:1,durationMs:60000,ratePer10000:10000,noRateDef:true,noTickDef:true})
    use(f,'PR_SLOWPOISON',1,member)
    expect(member.statuses.SlowPoison).toMatchObject({endsAtMs:10000})
    at(f,1000)
    expect(member.hp).toBe(1000)
  })
  it('Status Recovery lifts Stun and Sleep from a member and blinds an Undead enemy one second later (statusrecovery.cpp:21-40; skill.cpp:3752-3754)',()=>{
    const f=fixed({element:'Undead'}),member=ally(f,{statuses:{Stun:{level:1,endsAtMs:5000},Sleep:{level:1,endsAtMs:5000}}})
    use(f,'PR_STRECOVERY',1,member)
    expect(member.statuses).toEqual({})
    use(f,'PR_STRECOVERY',1,f.monster,scripted().rng)
    expect(hasStatus(f.monster,'Blind')).toBe(false)
    at(f,1000)
    expect(f.monster.statuses.Blind).toMatchObject({endsAtMs:31000})
  })
  it.each([[1,120,5],[10,300,10]])('Kyrie Eleison %i absorbs %i of a 1,000 HP member in %i weapon hits (status.cpp:10919-10920; battle.cpp:1291-1303)',(level,barrier,hits)=>{
    const f=fixed(),member=ally(f)
    use(f,'PR_KYRIE',level,member)
    expect(member.statuses.Kyrie!.vals).toEqual([barrier,hits])
    const weapon=(amount:number)=>hurt(f.step,f.monster,member,amount,{sourceId:'m1',amount,kind:'weapon',ranged:false,skillId:null,blocked:false})
    for(let i=1;i<hits;i++)expect(weapon(1)).toBe(0)
    expect(weapon(1)).toBe(0)
    expect(hasStatus(member,'Kyrie')).toBe(false)
  })
  it('Kyrie lets the overflow through and only wears down against magic (battle.cpp:1291-1303)',()=>{
    const f=fixed(),member=ally(f)
    use(f,'PR_KYRIE',1,member)
    expect(hurt(f.step,f.monster,member,50,{sourceId:'m1',amount:50,kind:'magic',ranged:false,skillId:19,blocked:false})).toBe(50)
    expect(member.statuses.Kyrie!.vals).toEqual([70,4])
    expect(hurt(f.step,f.monster,member,100,{sourceId:'m1',amount:100,kind:'weapon',ranged:false,skillId:null,blocked:false})).toBe(30)
    expect(hasStatus(member,'Kyrie')).toBe(false)
    expect(skillHandler(73)!.usableOn!(f.player,f.monster,f.enc)).toBe(false)
  })
  it('Magnificat reaches the whole party and adds its rest-rate SP bonus (status.cpp:5439-5440; plan rest rule)',()=>{
    const f=skillTest({job:'Priest'}),member={...f.player,id:'c2',statuses:{}};f.enc.players.push(member)
    use(f as never,'PR_MAGNIFICAT',1,f.player)
    expect(hasStatus(member,'Magnificat')).toBe(true)
    const character=f.draft.state.characters.c1!
    expect(regenBasisPoints({...character,statuses:f.player.statuses}).sp-regenBasisPoints({...character,statuses:{}}).sp).toBe(400)
  })
  it('Gloria gives the party LUK + 30 (status.cpp:7129-7130)',()=>{
    const f=skillTest({job:'Priest'}),luk=f.player.stats.luk
    use(f as never,'PR_GLORIA',1,f.player)
    expect(f.player.stats.luk-luk).toBe(30)
  })
  it('Lex Divina silences an enemy one second later and lifts a Silence at once (lexdivina.cpp:13-23; skill.cpp:3744-3751)',()=>{
    const f=fixed()
    use(f,'PR_LEXDIVINA',1)
    expect(hasStatus(f.monster,'Silence')).toBe(false)
    at(f,1000)
    expect(f.monster.statuses.Silence).toMatchObject({endsAtMs:31000})
    use(f,'PR_LEXDIVINA',1)
    expect(hasStatus(f.monster,'Silence')).toBe(false)
  })
  it('Turn Undead 10: chance (200 + LUK + INT + level + 200 - 200 x HP / max HP) of 1000; success takes all HP, failure (level + INT + 100) Holy (battle.cpp:5900-5924)',()=>{
    const f=fixed({element:'Undead'})
    // 200 + LUK 2 + INT 1 + 70 + 200 - 200 = 273: roll 272 succeeds and the target's 100000 HP x 150% is dealt.
    expect(use(f,'PR_TURNUNDEAD',10,f.monster,scripted([272]).rng)).toEqual([150000])
    const g=fixed({element:'Undead'})
    // Roll 273 fails: (70 + 1 + 100) x 150% = 256.
    expect(use(g,'PR_TURNUNDEAD',10,g.monster,scripted([273]).rng)).toEqual([256])
    expect(skillHandler(77)!.usableOn!(g.player,{...g.monster,element:'Neutral'},g.enc)).toBe(false)
  })
  it('Turn Undead never takes all HP of a status-immune boss, even on a roll of 0 (battle.cpp:5911)',()=>{
    const f=fixed({element:'Undead',mobId:1039}),hp=f.monster.hp
    f.monster.element='Undead';f.monster.elementLevel=1;f.monster.mdef=0;f.monster.mdef2=0
    const dealt=use(f,'PR_TURNUNDEAD',10,f.monster,scripted([0]).rng)
    expect(dealt[0]).toBeLessThan(hp)
  })
  it('Lex Aeterna doubles the next damage once and cannot land on a frozen target (battle.cpp:1743-1750; status.cpp:2224)',()=>{
    const f=fixed()
    use(f,'PR_LEXAETERNA',1)
    expect(hurt(f.step,f.player,f.monster,100)).toBe(200)
    expect(hurt(f.step,f.player,f.monster,100)).toBe(100)
    f.monster.statuses={Freeze:{level:1,endsAtMs:5000}}
    use(f,'PR_LEXAETERNA',1)
    expect(hasStatus(f.monster,'Aeterna')).toBe(false)
  })
  it('Lex Aeterna and Kyrie are used up before Safety Wall blocks a melee hit (battle.cpp:1743,1291 before 1440)',()=>{
    const f=fixed()
    skillHandler(12)!.use({...f.context('MG_SAFETYWALL',10),target:f.player})
    f.player.statuses={...f.player.statuses,Aeterna:{level:1,endsAtMs:Number.MAX_SAFE_INTEGER}}
    expect(hurt(f.step,f.monster,f.player,10)).toBe(0)
    expect(hasStatus(f.player,'Aeterna')).toBe(false)
  })
  it.each([[1,130,2],[10,1300,5]])('Magnus Exorcismus %i hits Demon and Undead monsters for 130%% per hit, every 3 s (magnusexorcismus.cpp:22-26; skill.cpp:6963-6969)',(level,damage,waves)=>{
    const f=fixed({race:'Demon'}),poring=fixed().monster
    f.enc.monsters.push({...poring,id:'m2'})
    use(f,'PR_MAGNUS',level,f.player)
    for(let ms=0;ms<=14000;ms+=1000)at(f,ms)
    const hits=f.step.events!.filter(e=>e.kind==='skillDamage')
    expect(hits.map(e=>e.damage)).toEqual(Array(waves).fill(damage))
    expect(hits.every(e=>e.targetId==='m1')).toBe(true)
  })
  it('Redemptio stands every fallen member up at 50%, leaves the caster 1 HP and 0 SP, and costs (5 - revived) / 5 % of the next level (redemptio.cpp:22-40)',()=>{
    const f=skillTest({job:'Priest'}),data=f.step.data
    const ch=f.draft.state.characters.c1!
    f.draft.state.characters.c1={...ch,baseExp:1_000_000}
    const a={...f.player,id:'c2',hp:0,maxHp:1000,statuses:{}},b={...f.player,id:'c3',hp:0,maxHp:501,statuses:{}}
    f.enc.players.push(a,b)
    expect(skillHandler(1014)!.usableOn!(f.player,f.player,f.enc)).toBe(true)
    use(f as never,'PR_REDEMPTIO',1,f.player)
    expect([a.hp,b.hp]).toEqual([500,250])
    expect([f.player.hp,f.player.sp]).toEqual([1,0])
    const next=data.expTable(ch.job,'base')!.exp[ch.baseLevel-1]!
    expect(f.draft.state.characters.c1!.baseExp).toBe(1_000_000-Math.trunc(Math.trunc(next*3/5)/100))
  })
  it('Priest tree: every skill is registered or on the approved skip list',()=>{
    expect(skillCoverage(loadTestData(),['Priest'],{AL_TELEPORT:{},AL_WARP:{},AL_HOLYWATER:{}},[])).toEqual([])
  })
})
