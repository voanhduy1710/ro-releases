import {describe,expect,it} from 'vitest'
import {skillTest} from '../testkit.ts'
import {skillHandler,hasSkillHandler,registerSkill} from '../registry.ts'
import {magicHit,beginSkill,castMsOf,skillProblem} from '../pipeline.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {statusEntry,statusHandler} from '../../statuses/registry.ts'
import {tickZonesAt,removeZone} from '../zones.ts'
import {stepEncounter} from '../../fight/step.ts'
import {attackSpeed} from '../../derive/attack-speed.ts'
import {passiveAdjustments} from '../../derive/passives.ts'
import {passiveMastery} from '../passives.ts'
import {modifierFor,addBonus,emptyBonusSet} from '../../equipment/bonus-set.ts'
import './sage.ts'
import '../mage.ts'
import './lord-knight.ts'
import './wizard.ts'

function fixed(){const f=skillTest({job:'Sage',target:{mobId:null,level:70,hp:100000,maxHp:100000,sp:1000,maxSp:1000,mdef:0,mdef2:0,def:0,def2:0,flee:0,element:'Neutral',elementLevel:1,stats:{str:1,agi:1,vit:0,int:0,dex:1,luk:1}}});f.player.matkMin=f.player.matkMax=100;return f}
describe('Sage reference skills',()=>{
  it('Advanced Book 10 gives 30 mastery and minus 50 ASPD rate only with a book',()=>{
    const f=skillTest({job:'Sage',skills:{SA_ADVANCEDBOOK:10}}),ch=f.draft.state.characters.c1!
    expect(passiveAdjustments(ch,f.step.data.job('Sage'),'Book').aspdRate).toBe(-50)
    expect(passiveMastery(f.player,f.monster,'Book')).toBe(30)
    expect(passiveMastery(f.player,f.monster,'Staff')).toBe(0)
  })
  it('Dragonology 5 gives 3 INT, 20 percent Dragon physical offense/resistance and 10 percent magic offense',()=>{
    const f=skillTest({job:'Sage',skills:{SA_DRAGONOLOGY:5}}),plain=skillTest({job:'Sage'})
    expect(f.player.stats.int-plain.player.stats.int).toBe(3)
    expect(modifierFor(f.player.bonuses,'physicalDamageVsRace','Dragon')).toBe(20)
    expect(modifierFor(f.player.bonuses,'magicDamageVsRace','Dragon')).toBe(10)
    expect(modifierFor(f.player.bonuses,'damageReductionFromRace','Dragon')).toBe(20)
  })
  it.each([[280,'SA_FLAMELAUNCHER','Fire'],[281,'SA_FROSTWEAPON','Water'],[282,'SA_LIGHTNINGLOADER','Wind'],[283,'SA_SEISMICWEAPON','Earth']] as const)('endow %i changes a weapon and replaces the prior endow',(id,name,element)=>{
    const f=fixed();f.step.world=null;f.player.weapon={...f.player.weapon,type:'Staff'}
    const ctx={...f.context(name,5),target:f.player};skillHandler(id)!.use(ctx)
    // Synthetic player has no rebuild world: inspect the registered final modifier directly.
    const entry=statusEntry(f.player.statuses,ctx.skill.status!)!;statusHandler(entry[0])!.modify!(entry[1],f.player)
    expect(f.player.weapon.element).toBe(element)
    expect(entry[1].endsAtMs).toBe(1800000)
  })
  it('failed level-one endow unequips the right-hand weapon without destroying its piece',()=>{
    const f=fixed(),ch=f.draft.state.characters.c1!
    f.draft.state.account.storage.pieces.rod={id:'rod',itemId:1601,refine:0,cards:[]}
    f.draft.state.characters.c1={...ch,equipment:{rightHand:'rod'}};f.player.weapon={...f.player.weapon,type:'Staff'}
    f.step.rng={...f.step.rng,chance:()=>false};skillHandler(280)!.use({...f.context('SA_FLAMELAUNCHER',1),target:f.player,rng:f.step.rng})
    expect(f.draft.state.characters.c1!.equipment.rightHand).toBeUndefined()
    expect(f.draft.state.account.storage.pieces.rod).toBeDefined()
  })
  it.each([[1008,'SA_ELEMENTWATER','Water'],[1017,'SA_ELEMENTGROUND','Earth'],[1018,'SA_ELEMENTFIRE','Fire'],[1019,'SA_ELEMENTWIND','Wind']] as const)('element change %i rolls a level from one through four and lasts thirty minutes',(id,name,element)=>{
    const f=fixed();f.step.rng={...f.step.rng,int:()=>4};skillHandler(id)!.use({...f.context(name),rng:f.step.rng})
    const entry=statusEntry(f.monster.statuses,'Elementalchange')!
    statusHandler(entry[0])!.modify!(entry[1],f.monster)
    expect([f.monster.element,f.monster.elementLevel,entry[1].endsAtMs]).toEqual([element,4,1800000])
  })
  it('element change rejects status-immune monsters and player targets',()=>{
    const f=skillTest({job:'Sage',target:1039}),handler=skillHandler(1018)!
    expect(handler.usableOn!(f.player,f.monster)).toBe(false)
    expect(handler.usableOn!(f.player,f.player)).toBe(false)
  })
  it.each([[276,1,20,400],[276,5,100,1200]])('Magic Rod %i level %i absorbs direct magic and restores %i percent of SP cost',(id,level,percent,duration)=>{
    const f=fixed();f.step.world=null;f.player.sp=0;f.player.maxSp=1000
    skillHandler(id)!.use({...f.context('SA_MAGICROD',level),target:f.player})
    magicHit({...f.context('MG_FIREBOLT',1),caster:f.monster,target:f.player},f.player,{ratioPercent:100})
    expect(f.player.sp).toBe(Math.trunc(12*percent/100))
    expect(statusEntry(f.player.statuses,'MagicRod')![1].endsAtMs).toBe(duration)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:0})
  })
  it('Magic Rod does not absorb ground-unit magic',()=>{
    const f=fixed();f.step.world=null;f.monster.statuses={MagicRod:{level:5,endsAtMs:10000,vals:[100]}}
    magicHit(f.context('WZ_STORMGUST'),f.monster,{ratioPercent:140})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:140})
  })
  it('Spell Breaker 5 cancels a cast, drains its base SP cost and siphons nonlethal two-percent HP',()=>{
    const f=fixed();f.monster.casting={skillId:19,level:10,targetId:f.player.id,startedAtMs:0};f.monster.maxHp=10000;f.monster.hp=5000;f.player.hp=1;f.player.maxHp=1000;f.player.sp=0
    skillHandler(277)!.use(f.context('SA_SPELLBREAKER',5))
    expect(f.monster.casting).toBeUndefined();expect(f.monster.sp).toBe(970);expect(f.player.sp).toBe(30)
    expect(f.monster.hp).toBe(4800);expect(f.player.hp).toBe(101)
  })
  it('Spell Breaker makes a monster whose cast it breaks wait its attack delay (unit_skillcastcancel, spellbreaker.cpp:46)',()=>{
    const f=fixed();f.monster.casting={skillId:19,level:1,targetId:f.player.id,startedAtMs:0}
    skillHandler(277)!.use(f.context('SA_SPELLBREAKER',1))
    expect(f.monster.casting).toBeUndefined();expect(f.step.enc.next[f.monster.id]).toBeGreaterThan(f.step.atMs)
  })
  it('Spell Breaker cannot kill with its HP siphon',()=>{
    const f=fixed();f.monster.casting={skillId:19,level:1,targetId:f.player.id,startedAtMs:0};f.monster.hp=1
    skillHandler(277)!.use(f.context('SA_SPELLBREAKER',5));expect(f.monster.hp).toBe(1)
  })
  it('Dispell 5 removes ordinary statuses but preserves NoDispell and monster Assumptio',()=>{
    const f=fixed();f.monster.statuses={Blessing:{level:10,endsAtMs:10000},Poison:{level:1,endsAtMs:10000},Elementalchange:{level:1,endsAtMs:10000,vals:[3]},Assumptio:{level:5,endsAtMs:10000}}
    skillHandler(289)!.use(f.context('SA_DISPELL',5))
    expect(Object.keys(f.monster.statuses)).toEqual(['Elementalchange','Assumptio'])
  })
  it('Dispell works on a status-immune boss monster; only Hermode and Golden Thief Bug resist (dispell.cpp:20-33, review H6)',()=>{
    const f=fixed();f.step.rng={...f.step.rng,int:()=>0};f.monster.mobId=1039
    expect(f.step.data.mob(1039)?.immunities.statusEffects).toBe(true)
    f.monster.statuses={Blessing:{level:10,endsAtMs:10000}}
    skillHandler(289)!.use({...f.context('SA_DISPELL',1),rng:f.step.rng})
    expect(f.monster.statuses).toEqual({})
    const g=fixed();g.step.world=null;g.step.rng={...g.step.rng,int:()=>0}
    g.player.statuses={Hermode:{level:1,endsAtMs:10000},Blessing:{level:10,endsAtMs:10000}}
    skillHandler(289)!.use({...g.context('SA_DISPELL',5),target:g.player,rng:g.step.rng})
    expect(Object.keys(g.player.statuses)).toEqual(['Hermode','Blessing'])
    g.player.statuses={Blessing:{level:10,endsAtMs:10000}}
    g.player.bonuses=emptyBonusSet();addBonus(g.player.bonuses,'main',{kind:'magicImmunityPercent',percent:50})
    skillHandler(289)!.use({...g.context('SA_DISPELL',5),target:g.player,rng:g.step.rng})
    expect(Object.keys(g.player.statuses)).toEqual(['Blessing'])
  })
  it('Dispell never removes the eight songs, even outside their area (dispel_song: no, review M7)',()=>{
    const f=fixed();f.step.world=null;f.step.rng={...f.step.rng,int:()=>0};f.enc.zones=[]
    f.player.statuses={Whistle:{level:10,endsAtMs:10000},Appleidun:{level:10,endsAtMs:10000},Blessing:{level:10,endsAtMs:10000}}
    skillHandler(289)!.use({...f.context('SA_DISPELL',5),target:f.player,rng:f.step.rng})
    expect(Object.keys(f.player.statuses)).toEqual(['Whistle','Appleidun'])
  })
  it('Dispell removes Berserk without the usual 100 HP penalty',()=>{
    const f=fixed();f.step.world=null;f.player.statuses={Berserk:{level:1,endsAtMs:10000,vals:[100]}};f.player.hp=500
    skillHandler(289)!.use({...f.context('SA_DISPELL',5),target:f.player});expect(f.player.hp).toBe(500)
  })
  it.each([[1,1175],[10,500]])('Free Cast %i uses the reference absolute ASPD reduction before the clamp',(level,motion)=>{
    expect(attackSpeed({delays:{Fist:500},weaponType:'Fist',dual:null,agi:0,dex:0,aspdPoints:0,rateChange:0,freeCastLevel:level}).attackMotionMs).toBe(motion)
  })
  it('Free Cast applies its formula to pre-clamp motion',()=>{
    expect(attackSpeed({delays:{Fist:20},weaponType:'Fist',dual:null,agi:0,dex:0,aspdPoints:0,rateChange:0,freeCastLevel:1}).attackMotionMs).toBe(911)
  })
  it('Free Cast attacks during a pending cast without finishing that cast early',()=>{
    const f=skillTest({job:'Sage',skills:{SA_FREECAST:10,MG_FIREBOLT:10},target:{mobId:null,hp:100000,maxHp:100000}})
    const ch=f.draft.state.characters.c1!,castMs=castMsOf(f.player,f.step.data.skill(19)!,10)
    beginSkill(f.step,f.player,ch,{kind:'skill',skillId:19,level:10});f.enc.next[f.monster.id]=100000
    const result=stepEncounter(f.enc,2000,f.step.rng,f.step.data,{world:f.step.world!})
    expect(result.events.some(e=>e.kind==='attack'&&e.sourceId===f.player.id)).toBe(true)
    expect(result.events.some(e=>e.kind==='skillUsed'&&e.skillId===19)).toBe(false)
    expect(result.encounter.players[0]!.casting?.endsAtMs).toBe(castMs)
  })
  it('Auto Spell stores an explicit learned choice and uses the reference tier cap',()=>{
    const f=skillTest({job:'Sage',skills:{SA_AUTOSPELL:10,MG_FIREBOLT:10}})
    skillHandler(279)!.use({...f.context('SA_AUTOSPELL',10),selectedSkillId:19})
    expect(statusEntry(f.player.statuses,'Autospell')![1].vals).toEqual([19,3,25])
    expect(skillProblem(f.draft.state.characters.c1!,f.player,{kind:'skill',skillId:279,level:10,selectedSkillId:400},f.enc,f.step.data,0)).toBe('wrongTarget')
  })
  it('Auto Spell level 10 casts its chosen level-three bolt at 25 percent chance and two-thirds SP cost',()=>{
    const f=fixed();f.step.world=null;f.player.skills={279:10,19:10};f.player.maxSp=1000;f.player.sp=100
    skillHandler(279)!.use({...f.context('SA_AUTOSPELL',10),selectedSkillId:19})
    const entry=statusEntry(f.player.statuses,'Autospell')!;f.step.rng={...f.step.rng,int:()=>0}
    statusHandler('Autospell')!.afterNormalAttack!({step:f.step,self:f.player,name:entry[0],status:entry[1]},f.monster)
    expect(f.player.sp).toBe(90)
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:300,hits:3})
  })
  it('Auto Spell also rolls after a normal attack that misses (battle.cpp:7489, review H5)',()=>{
    const f=fixed();f.step.world=null;f.player.skills={279:10,19:10};f.player.maxSp=1000;f.player.sp=100
    skillHandler(279)!.use({...f.context('SA_AUTOSPELL',10),selectedSkillId:19})
    statusEntry(f.player.statuses,'Autospell')![1].vals=[19,3,100]
    f.player.hit=1;f.monster.flee=10000;f.monster.hp=100000;f.monster.maxHp=100000
    // Every roll is its highest: the attack misses (99 against the 5% floor), Auto Spell procs (99 < 100) and the
    // level roll halves level 3 to 1, a 12 SP bolt at two thirds.
    const rng={...f.step.rng,int:(_min:number,max:number)=>max}
    f.enc.next={[f.player.id]:0,[f.monster.id]:100000}
    const result=stepEncounter(f.enc,1,rng,f.step.data)
    expect(result.events.find(e=>e.kind==='attack'&&e.sourceId===f.player.id)).toMatchObject({outcome:'miss',damage:0})
    expect(result.events.find(e=>e.kind==='skillDamage')).toMatchObject({skillId:19,hits:1})
    expect(result.encounter.players[0]!.sp).toBe(92)
  })
  it('Sage exclusions remain unregistered',()=>{for(const id of [275,290,1007])expect(hasSkillHandler(id)).toBe(false)})
  it.each([[3,2,20,2,11],[20,0,15,11,45]])('NPC Auto Spell %i uses its reference automatic choice without learned player skills',(level,roll,id,spellLevel,chance)=>{
    const f=fixed();f.step.rng={...f.step.rng,int:()=>roll}
    skillHandler(279)!.use({...f.context('SA_AUTOSPELL',level),caster:f.monster,target:f.monster,rng:f.step.rng})
    expect(statusEntry(f.monster.statuses,'Autospell')?.[1].vals).toEqual([id,spellLevel,chance])
  })
  it('a failed automatic spell trips its circuit breaker once and stops consuming SP',()=>{
    const f=fixed();f.step.world=null;f.player.skills={279:10,19:10};f.player.sp=100;f.player.maxSp=1000
    skillHandler(279)!.use({...f.context('SA_AUTOSPELL',10),selectedSkillId:19})
    const original=skillHandler(19)!,entry=statusEntry(f.player.statuses,'Autospell')!
    registerSkill(19,{use(){throw new Error('automatic spell failure')}})
    f.step.rng={...f.step.rng,int:()=>0}
    try{for(let i=0;i<3;i++)statusHandler('Autospell')!.afterNormalAttack!({step:f.step,self:f.player,name:entry[0],status:entry[1]},f.monster)}
    finally{registerSkill(19,original)}
    expect(f.player.sp).toBe(90);expect(f.enc.disabledSkills).toEqual([19]);expect(f.step.events!.filter(e=>e.kind==='engineWarning')).toHaveLength(1)
  })
  it.each([[285,'SA_VOLCANO','Volcano','Fire','MG_FIREBOLT',50],[286,'SA_DELUGE','Deluge','Water','MG_COLDBOLT',15],[287,'SA_VIOLENTGALE','ViolentGale','Wind','MG_LIGHTNINGBOLT',15]] as const)('element field %i uses the reference secondary stat and 20-percent element bonus at five',(id,name,status,element,bolt,secondary)=>{
    const f=fixed();f.step.world=null;f.player.element=element
    skillHandler(id)!.use(f.context(name,5))
    const entry=statusEntry(f.player.statuses,status)!
    expect(entry[1].vals?.slice(0,2)).toEqual([secondary,20])
    expect(entry[1].endsAtMs).toBe(300000)
    magicHit(f.context(bolt,1),f.monster,{ratioPercent:100})
    expect(f.step.events!.find(e=>e.kind==='skillDamage')).toMatchObject({damage:120})
    removeZone(f.step,f.enc.zones![0]!.id,'removed');expect(hasStatus(f.player,status)).toBe(false)
  })
  it('element fields replace one another per party and an existing same-owner field refunds the Yellow Gemstone',()=>{
    const f=fixed();f.step.world=null;const refunded:number[]=[]
    skillHandler(285)!.use(f.context('SA_VOLCANO',1))
    skillHandler(286)!.use({...f.context('SA_DELUGE',5),refundItem:id=>refunded.push(id)})
    expect(f.enc.zones!.map(zone=>zone.skillId)).toEqual([286]);expect(hasStatus(f.player,'Volcano')).toBe(false)
    expect(hasStatus(f.player,'Deluge')).toBe(true);expect(refunded).toEqual([715])
  })
  it.each([[1,165000],[5,345000]])('Land Protector %i removes terrain; ground magic placed on it does nothing for its duration (skill.cpp:6381, review M1)',(level,duration)=>{
    const f=fixed();f.step.world=null
    skillHandler(285)!.use(f.context('SA_VOLCANO',1));skillHandler(288)!.use(f.context('SA_LANDPROTECTOR',level))
    expect(hasStatus(f.player,'Volcano')).toBe(false)
    skillHandler(89)!.use(f.context('WZ_STORMGUST',10))
    expect(f.enc.zones!.map(zone=>zone.skillId)).toEqual([288,89])
    expect(f.enc.zones![0]!.endsAtMs).toBe(duration)
    const hp=f.monster.hp
    for(let ms=0;ms<=5000;ms+=100){f.step.atMs=ms;f.enc.nowMs=ms;tickZonesAt(f.step)}
    expect(f.monster.hp).toBe(hp)
    expect(f.step.events!.some(e=>e.kind==='skillDamage')).toBe(false)
  })
  it('Free Cast replays identically through uneven chunks and completes its spell at its original time',()=>{
    const setup=()=>{const f=skillTest({job:'Sage',skills:{SA_FREECAST:1,MG_FIREBOLT:10},target:{mobId:null,hp:100000,maxHp:100000}});beginSkill(f.step,f.player,f.draft.state.characters.c1!,{kind:'skill',skillId:19,level:10});f.enc.next[f.monster.id]=100000;return f}
    const a=setup(),b=setup(),one=stepEncounter(a.enc,8000,a.step.rng,a.step.data,{world:a.step.world!})
    let enc=b.enc;const events:typeof one.events=[]
    for(const ms of [1000,2345,8000]){const next=stepEncounter(enc,ms,b.step.rng,b.step.data,{world:b.step.world!});enc=next.encounter;events.push(...next.events)}
    expect(enc).toEqual(one.encounter);expect(events).toEqual(one.events)
    expect(one.events.filter(e=>e.kind==='skillUsed'&&e.skillId===19)).toHaveLength(1)
    expect(one.encounter.players[0]!.casting).toBeUndefined()
  })
  it('Auto Spell delay during Free Cast cannot cancel the already pending spell',()=>{
    const f=skillTest({job:'Sage',skills:{SA_FREECAST:10,SA_AUTOSPELL:10,MG_FIREBOLT:10},target:{mobId:null,hp:100000,maxHp:100000}})
    f.step.rng={...f.step.rng,int:(min)=>min,chance:()=>false}
    skillHandler(279)!.use({...f.context('SA_AUTOSPELL',10),selectedSkillId:19})
    const castMs=castMsOf(f.player,f.step.data.skill(19)!,10)
    beginSkill(f.step,f.player,f.draft.state.characters.c1!,{kind:'skill',skillId:19,level:10});f.enc.next[f.monster.id]=100000
    const result=stepEncounter(f.enc,castMs+1,f.step.rng,f.step.data,{world:f.step.world!})
    expect(result.events.filter(e=>e.kind==='skillUsed'&&e.skillId===19&&e.level===10)).toMatchObject([{atMs:castMs}])
  })
})
