import { describe, expect, it } from 'vitest'
import { BONUS_SHAPES } from '@ro-idle/game-data'
import { BONUS_RULES } from './bonus-rules.ts'
import { translateScript } from './item-script.ts'
import { buildNameIndex } from './names.ts'
import type { ScriptContext } from './script-values.ts'

const ctx: ScriptContext = {
  items: buildNameIndex([
    { id: 501, aegisName: 'Red_Potion' },
    { id: 4138, aegisName: 'Anubis_Card' }
  ]),
  mobs: buildNameIndex([
    { id: 1002, aegisName: 'PORING' },
    { id: 1899, aegisName: 'SOME_MOB' }
  ]),
  skills: buildNameIndex([
    { id: 5, aegisName: 'SM_BASH' },
    { id: 28, aegisName: 'AL_HEAL' }
  ]),
  status: (name) => ({ stun: 'Stun', agifood: 'Agifood', poison: 'Poison', adrenaline: 'Adrenaline', elementalchange: 'Elementalchange' })[name.toLowerCase()] ?? null
}

const effects = (script: string): unknown => {
  const translation = translateScript(script, ctx)
  expect(translation.untranslated, script).toEqual([])
  return translation.effects
}

describe('bonus rules', () => {
  it('only name fields their bonus has, and fill every required one', () => {
    for (const [key, rule] of Object.entries(BONUS_RULES)) {
      const shape: Record<string, string> = BONUS_SHAPES[rule.kind]
      const given = [...rule.args.map((a) => a.split('*')[0] ?? ''), ...Object.keys(rule.fixed)]
      for (const field of given) expect(shape[field], `${key}: field ${field}`).toBeDefined()
      for (const [field, kind] of Object.entries(shape)) {
        if (!kind.endsWith('?')) expect(given, `${key}: required field ${field}`).toContain(field)
      }
      expect(rule.args.length, key).toBe(Number(key.split('/')[1]))
      expect(key).toBe(key.toLowerCase())
    }
  })
})

describe('translateScript', () => {
  it('translates plain bonuses with typed arguments', () => {
    expect(effects('bonus bStr,3; bonus2 bSubRace,RC_Angel,30; bonus bUnbreakableWeapon;')).toEqual([
      { kind: 'stat', stat: 'str', value: 3 },
      { kind: 'damageReductionFromRace', race: 'Angel', percent: 30 },
      { kind: 'unbreakable', gear: 'weapon' }
    ])
  })

  it('matches bonus and constant names without regard to case, and accepts numbers for constants', () => {
    expect(effects('bonus bAGI,1; bonus2 bsubele,Ele_fire,10; bonus2 bSubSize,2,5;')).toEqual([
      { kind: 'stat', stat: 'agi', value: 1 },
      { kind: 'damageReductionFromElement', element: 'Fire', percent: 10 },
      { kind: 'damageReductionFromSize', size: 'Large', percent: 5 }
    ])
  })

  it('brings every chance to a scale of 10,000', () => {
    expect(effects('bonus2 bAddEff,Eff_Stun,500; bonus3 bAutoSpell,"SM_BASH",5,30; bonus bMagicDamageReturn,20;')).toMatchObject([
      { kind: 'statusOnAttack', status: 'Stun', chance: 500 },
      { kind: 'autoCastOnAttack', skillId: 5, level: 5, chance: 300, options: { castOn: 'auto', randomLevel: false } },
      { kind: 'magicReflectChance', chance: 2000 }
    ])
  })

  it('decodes trigger flags and fills in the defaults', () => {
    expect(effects('bonus5 bAutoSpell,"SM_BASH",1,10,BF_MAGIC,1; bonus3 bAddEff,Eff_Stun,100,ATF_SELF|ATF_SHORT;')).toEqual([
      {
        kind: 'autoCastOnAttack',
        skillId: 5,
        level: 1,
        chance: 100,
        trigger: { melee: true, ranged: true, weapon: false, magic: true, misc: false, normalAttacks: false, skills: true },
        options: { castOn: 'enemy', randomLevel: false }
      },
      {
        kind: 'statusOnAttack',
        status: 'Stun',
        chance: 100,
        trigger: { on: 'self', melee: true, ranged: false, weapon: true, magic: false, misc: false }
      }
    ])
  })

  it('keeps conditions, including else branches and job tests', () => {
    expect(effects('if (getrefine()>6) { bonus bStr,1; } else bonus bAgi,1;')).toEqual([
      { kind: 'stat', stat: 'str', value: 1, when: { kind: 'compare', left: { kind: 'refine' }, op: 'gt', right: 6 } },
      {
        kind: 'stat',
        stat: 'agi',
        value: 1,
        when: { kind: 'not', of: { kind: 'compare', left: { kind: 'refine' }, op: 'gt', right: 6 } }
      }
    ])
    expect(effects('if (BaseClass == Job_Mage || BaseClass == Job_Archer) bonus bInt,2;')).toEqual([
      { kind: 'stat', stat: 'int', value: 2, when: { kind: 'job', match: 'first', jobs: ['Mage', 'Archer'] } }
    ])
    expect(effects('if (BaseJob == Job_SuperNovice && readparam(bStr) >= 80) bonus bHit,5;')).toEqual([
      {
        kind: 'hit',
        value: 5,
        when: {
          kind: 'all',
          of: [
            { kind: 'job', match: 'base', jobs: ['Super_Novice'] },
            { kind: 'compare', left: { kind: 'baseStat', stat: 'str' }, op: 'ge', right: 80 }
          ]
        }
      }
    ])
  })

  it('turns expressions into formulas and works out constant parts', () => {
    expect(effects('.@r = getrefine(); bonus bMatkRate,2+3*2; bonus bDef,.@r/2;')).toEqual([
      { kind: 'matkPercent', percent: 8 },
      { kind: 'def', value: { kind: 'calc', op: 'div', left: { kind: 'refine' }, right: 2 } }
    ])
    expect(effects('bonus3 bAutoSpell,"AL_HEAL",1+9*(getskilllv("AL_HEAL") == 10),20;')).toMatchObject([
      {
        level: {
          kind: 'choose',
          when: { kind: 'compare', left: { kind: 'skillLevel', skillId: 28 }, op: 'eq', right: 10 },
          then: 10,
          otherwise: 1
        }
      }
    ])
  })

  it('translates what consumables do', () => {
    expect(effects('itemheal rand(45,65),0; sc_start SC_AGIFOOD,1200000,3; sc_end SC_Poison; getitem 501,2; pet 1002;')).toEqual([
      { kind: 'itemHeal', hp: { kind: 'random', min: 45, max: 65 }, sp: 0 },
      { kind: 'startStatus', status: 'Agifood', durationMs: 1200000, values: [3], chance: 10000 },
      { kind: 'endStatus', status: 'Poison' },
      { kind: 'giveItem', itemId: 501, amount: 2 },
      { kind: 'tamePet', mobId: 1002 }
    ])
  })

  it('translates timed bonuses and drops purely visual statements', () => {
    expect(effects('autobonus "{ bonus bAspdRate,100; }",5,10000,BF_WEAPON,"{ specialeffect2 EF_POTION_BERSERK; }"; specialeffect2 EF_HEAL;')).toEqual([
      {
        kind: 'timedBonus',
        on: 'attack',
        chance: 50,
        durationMs: 10000,
        trigger: { melee: true, ranged: true, weapon: true, magic: false, misc: false, normalAttacks: true, skills: false },
        effects: [{ kind: 'aspdPercent', percent: 100 }]
      }
    ])
  })

  // Stage 6 Task 2: kinds that were left over after autobonus and refine/job conditions were already translated.
  it('ignores bAtkRate, which Pre-Renewal does not support (pet_db.yml:349 Dokebi, item_combos.yml:1105)', () => {
    expect(effects('bonus bAtkRate,-1;')).toEqual([])
    expect(effects('bonus bAtkRate,5; bonus bStr,1;')).toEqual([{ kind: 'stat', stat: 'str', value: 1 }])
  })

  it('drops a bonus against a monster missing from the database (Mi Gao Card 4231, item_db_etc.yml:5537, monster 1900)', () => {
    expect(effects('bonus2 bAddDefMonster,1899,50; bonus2 bAddDefMonster,1900,50;')).toEqual([
      { kind: 'damageReductionFromMonster', mobId: 1899, percent: 50 }
    ])
    // Elder Card 4251, item_db_etc.yml:5794-: monster 1900 again, on the damage side.
    expect(effects('bonus2 bAddDamageClass,1900,40;')).toEqual([])
  })

  it('records what it ignored and why, with the statement text', () => {
    const atk = translateScript('bonus bStr,1; bonus bAtkRate,5;', ctx)
    expect(atk.untranslated).toEqual([])
    expect(atk.ignored).toEqual([
      { statement: 'bonus bAtkRate,5;', reason: 'bAtkRate does nothing on a Pre-Renewal server, pc.cpp:4037-4044' }
    ])
    const mob = translateScript('bonus2 bAddDamageClass,99999,40;', ctx)
    expect(mob.untranslated).toEqual([])
    expect(mob.effects).toEqual([])
    expect(mob.ignored).toEqual([
      { statement: 'bonus2 bAddDamageClass,99999,40;', reason: 'monster 99999 is not in the Pre-Renewal monster database' }
    ])
    expect(translateScript('bonus bStr,1;', ctx).ignored).toEqual([])
  })

  it('reads a weapon type kept in a variable (LV5 Adrenaline Scroll 12220, item_db_usable.yml:4972)', () => {
    const script = `set .@type,getiteminfo(getequipid(EQI_HAND_R), ITEMINFO_VIEW);
      if (.@type == W_1HAXE || .@type == W_2HAXE || .@type == W_MACE) {
         skilleffect "BS_ADRENALINE",0;
         sc_start SC_ADRENALINE,150000,5;
      }`
    expect(effects(script)).toMatchObject([
      {
        kind: 'startStatus',
        status: 'Adrenaline',
        durationMs: 150000,
        values: [5],
        when: { kind: 'any', of: [{ kind: 'weaponType', types: ['1hAxe'] }, { kind: 'weaponType', types: ['2hAxe'] }, { kind: 'weaponType', types: ['Mace'] }] }
      }
    ])
  })

  it('knows the element constants (Elemental Converter 14539, item_db_usable.yml:21001)', () => {
    expect(effects('sc_start4 SC_ELEMENTALCHANGE,1800000,1,Ele_Dark,1,0;')).toMatchObject([
      { kind: 'startStatus', status: 'Elementalchange', durationMs: 1800000, values: [1, 7, 1, 0] }
    ])
  })

  it('reports only the statements it cannot translate', () => {
    expect(translateScript('bonus bStr,1; bonus bNoSuchThing,2; callfunc "F_Thing"; bonus bAgi,1;', ctx)).toEqual({
      effects: [
        { kind: 'stat', stat: 'str', value: 1 },
        { kind: 'stat', stat: 'agi', value: 1 }
      ],
      untranslated: ['bonus bNoSuchThing,2;', 'callfunc "F_Thing";'],
      ignored: []
    })
    // A condition it cannot read takes the whole if statement with it, never just the condition.
    expect(translateScript('if (checkmadogear()) { bonus bStr,1; }', ctx)).toEqual({
      effects: [],
      untranslated: ['if (checkmadogear()) { bonus bStr,1; }'],
      ignored: []
    })
    // A stored random number cannot be expressed, and neither can anything that reads it.
    expect(translateScript('.@r = rand(1,3); if (.@r == 1) getitem 501,1;', ctx).untranslated).toHaveLength(2)
    expect(translateScript('bonus bStr,', ctx)).toEqual({ effects: [], untranslated: ['bonus bStr,'], ignored: [] })
    expect(translateScript('bonus2 bAddRace,RC_Unknown,5; skill "NO_SKILL",1;', ctx).untranslated).toHaveLength(2)
  })
})
