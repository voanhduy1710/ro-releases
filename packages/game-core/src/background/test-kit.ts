import type { GameData } from '../data/game-data.ts'
import { addCharacter, debugGame, farmAt, play, skillId, type Build } from '../engine/test-kit.ts'
import { itemId } from '../fight/test-kit.ts'
import type { GameState, SkillRule } from '../state/types.ts'

/** For tests only: helpers for background parties (stage 4 Task 6). */

/**
 * A level 1 Novice whose 48 points were assigned by hand, with a Swordman plan for later (unspent points are too
 * weak to farm even `prt_fild08` since monsters join fights), standing on `map` looking for its first monster.
 */
export function plannedNovice(data: GameData, map: string, seed = 1): GameState {
  let state = debugGame(seed)
  state = play(state, data, { kind: 'createCharacter', name: 'Novice', gender: 'Male', hair: { style: 1, color: 1 }, startingStats: { str: 13, agi: 1, vit: 10, int: 1, dex: 3, luk: 1 }, buildPlan: 'swordman' })
  return farmAt(state, data, map)
}

export const SWORDMAN_STATS = { str: 30, agi: 20, dex: 15 }

/**
 * For tests only: party `p1` of one Swordman of `level` with a Blade, Bash, Increase HP Recovery and `potions` Red
 * Potions (also its restock list), drinking below 40% HP, sitting below 50% between fights and bashing otherwise,
 * standing on `map` looking for its first monster. `seed` is the game's.
 */
export function potionSwordman(data: GameData, map: string, level = 40, potions = 30, seed = 1): GameState {
  let state = debugGame(seed)
  const built = addCharacter(state, data, {
    job: 'Swordman',
    baseLevel: level,
    jobLevel: Math.min(50, Math.max(10, level - 10)),
    stats: SWORDMAN_STATS,
    gear: ['Blade_'],
    skills: { SM_BASH: 10, SM_RECOVERY: 5 },
    carried: potions > 0 ? { Red_Potion: potions } : {}
  })
  state = built.state
  const potion = itemId(data, 'Red_Potion')
  const rules: SkillRule[] = [
    ...(potions > 0 ? [{ id: 'p', when: { kind: 'selfHpBelow' as const, percent: 40 }, then: { kind: 'item' as const, itemId: potion } }] : []),
    { id: 's', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'sit' } },
    { id: 'b', when: { kind: 'selfSpAtLeast', percent: 10 }, then: { kind: 'skill', skillId: skillId(data, 'SM_BASH'), level: 10 } }
  ]
  state = play(state, data, { kind: 'setSkillRules', characterId: built.id, rules })
  if (potions > 0) state = play(state, data, { kind: 'setRestock', characterId: built.id, rules: [{ itemId: potion, amount: potions }] })
  state = play(state, data, { kind: 'debugGiveZeny', amount: 1_000_000 })
  return farmAt(state, data, map)
}

/**
 * For tests only: party `p1` of a Knight, a Priest and a Hunter around level 60 on Orc Dungeon F2, who use their SP up
 * within minutes of fighting and carry Red Potions from their restock lists (item 307: the party that earned nearly
 * three times as much away as watched). `sit` false leaves out the rules that make the party rest. `seed` is the game's.
 */
export function spBurners(data: GameData, options: { sit: boolean }, seed = 1): GameState {
  let state = debugGame(seed)
  const potion = itemId(data, 'Red_Potion')
  const cast = (name: string, level = 10): SkillRule['then'] => ({ kind: 'skill', skillId: skillId(data, name), level })
  const onAlly = (name: string): SkillRule['then'] => ({ kind: 'skill', skillId: skillId(data, name), level: 10, target: 'ally' })
  const drink = (percent: number): Omit<SkillRule, 'id'> => ({ when: { kind: 'selfHpBelow', percent }, then: { kind: 'item', itemId: potion } })
  const sit = (when: SkillRule['when']): Omit<SkillRule, 'id'>[] => (options.sit ? [{ when, then: { kind: 'sit' } }] : [])
  const members: { build: Build; potions: number; rules: Omit<SkillRule, 'id'>[] }[] = [
    {
      build: {
        name: 'Knight', job: 'Knight', baseLevel: 61, jobLevel: 33, stats: { str: 60, agi: 40, vit: 33, dex: 25 }, gear: ['Claymore', 'Chain_Mail', 'Boots'],
        skills: { SM_BASH: 10, SM_RECOVERY: 10, KN_TWOHANDQUICKEN: 10, KN_BOWLINGBASH: 10 }
      },
      potions: 40,
      rules: [
        drink(40),
        { when: { kind: 'selfLacksStatus', status: 'TwoHandQuicken' }, then: cast('KN_TWOHANDQUICKEN') },
        { when: { kind: 'monstersAtLeast', count: 2 }, then: cast('KN_BOWLINGBASH') },
        { when: { kind: 'selfSpAtLeast', percent: 30 }, then: cast('SM_BASH') },
        ...sit({ kind: 'selfHpBelow', percent: 50 })
      ]
    },
    {
      build: {
        name: 'Priest', job: 'Priest', baseLevel: 60, jobLevel: 32, stats: { int: 60, vit: 40, dex: 30 }, gear: ['Mace'],
        skills: { AL_HEAL: 10, AL_BLESSING: 10, AL_INCAGI: 10, PR_MAGNIFICAT: 5 }
      },
      potions: 10,
      rules: [
        { when: { kind: 'allyHpBelow', percent: 60 }, then: onAlly('AL_HEAL') },
        { when: { kind: 'allyLacksStatus', status: 'Blessing' }, then: onAlly('AL_BLESSING') },
        { when: { kind: 'allyLacksStatus', status: 'IncreaseAgi' }, then: onAlly('AL_INCAGI') },
        { when: { kind: 'selfLacksStatus', status: 'Magnificat' }, then: cast('PR_MAGNIFICAT', 5) },
        ...sit({ kind: 'selfSpBelow', percent: 15 })
      ]
    },
    {
      build: {
        name: 'Hunter', job: 'Hunter', baseLevel: 60, jobLevel: 33, stats: { agi: 45, vit: 10, dex: 69 }, gear: ['Hunter_Bow'], ammo: 'Fire_Arrow',
        skills: { AC_DOUBLE: 10, AC_OWL: 10, AC_VULTURE: 10 }
      },
      potions: 30,
      rules: [drink(45), { when: { kind: 'selfSpAtLeast', percent: 25 }, then: cast('AC_DOUBLE') }]
    }
  ]
  members.forEach(({ build, potions, rules }, index) => {
    const built = addCharacter(state, data, { ...build, carried: { Red_Potion: potions } })
    state = play(
      built.state,
      data,
      { kind: 'setSkillRules', characterId: built.id, rules: rules.map((rule, at) => ({ id: `r${at}`, ...rule })) },
      { kind: 'setRestock', characterId: built.id, rules: [{ itemId: potion, amount: potions }] }
    )
    if (index > 0) state = play(state, data, { kind: 'assignToParty', characterId: built.id, partyId: 'p1' })
  })
  state = play(state, data, { kind: 'debugGiveZeny', amount: 1_000_000 })
  return farmAt(state, data, 'orcsdun02')
}

/**
 * For tests only: party `p1` of a Knight 85 and a Priest 95 on pay_dun00 with no potions: they use their HP and SP up
 * over hours (item 307, review finding 2: +35% away over 8 hours). The Priest is out of SP in the second hour and dies
 * around the fifth or sixth; the Knight goes on alone and dies after 10 to 14. `sit` adds a rule to rest that is
 * hardly ever met. `alone` leaves the Priest out; `tired` has the Knight use Two-Hand Quicken, so its SP is soon low.
 * `level60`: a Knight 60 alone, who wears out and loses about once an hour (second review, finding 1).
 */
export function slowDrainers(data: GameData, options: { sit?: boolean; alone?: boolean; tired?: boolean; level60?: boolean } = {}, seed = 1): GameState {
  let state = debugGame(seed)
  const onAlly = (name: string): SkillRule['then'] => ({ kind: 'skill', skillId: skillId(data, name), level: 10, target: 'ally' })
  const sit: SkillRule[] = options.sit === true ? [{ id: 's', when: { kind: 'selfHpBelow', percent: 1 }, then: { kind: 'sit' } }] : []
  const quicken: SkillRule[] = options.tired === true ? [{ id: 'q', when: { kind: 'selfLacksStatus', status: 'TwoHandQuicken' }, then: { kind: 'skill', skillId: skillId(data, 'KN_TWOHANDQUICKEN'), level: 10 } }] : []
  const knight = addCharacter(state, data, {
    name: 'Knight', job: 'Knight', baseLevel: options.level60 === true ? 60 : 85, jobLevel: 50,
    stats: options.level60 === true ? { str: 50, agi: 35, vit: 25, dex: 25 } : { str: 70, agi: 50, vit: 40, dex: 40 }, gear: ['Claymore', 'Chain_Mail', 'Boots'],
    skills: { SM_RECOVERY: 10, KN_TWOHANDQUICKEN: 10 }
  })
  state = play(knight.state, data, { kind: 'setSkillRules', characterId: knight.id, rules: [...quicken, ...sit] })
  if (options.alone !== true && options.level60 !== true) {
    const priest = addCharacter(state, data, {
      name: 'Priest', job: 'Priest', baseLevel: 95, jobLevel: 45, stats: { int: 99, vit: 30, dex: 30 }, gear: ['Mace'],
      skills: { AL_HEAL: 10, AL_BLESSING: 10, AL_INCAGI: 10 }
    })
    const rules: SkillRule[] = [
      { id: 'h', when: { kind: 'allyHpBelow', percent: 60 }, then: onAlly('AL_HEAL') },
      { id: 'a', when: { kind: 'allyLacksStatus', status: 'IncreaseAgi' }, then: onAlly('AL_INCAGI') },
      ...sit
    ]
    state = play(priest.state, data, { kind: 'setSkillRules', characterId: priest.id, rules }, { kind: 'assignToParty', characterId: priest.id, partyId: 'p1' })
  }
  state = play(state, data, { kind: 'debugGiveZeny', amount: 1_000_000 })
  return farmAt(state, data, 'pay_dun00')
}
