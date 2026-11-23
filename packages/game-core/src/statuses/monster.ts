import { ELEMENTS } from '@ro-idle/game-data'
import { registerStatus } from './registry.ts'

/**
 * Statuses of the monsters' own skills (stage 5 Task 12, skills/monster.ts). Values are the reference's val2/val3
 * as handler vals (zero-based), the status level the skill's.
 */

// ref: status.cpp:7567-7568 (hit), battle.cpp:4376-4377 (ATK percent); powerup.cpp:12-13 starts it with 200 / 100.
registerStatus('Powerup', {
  attackPercent: (status) => status.vals?.[0] ?? 0,
  modify(status, self) { self.hit += Math.trunc((self.hit * (status.vals?.[1] ?? 0)) / 100) }
})

// ref: status.cpp:7675-7676 (flee); agilityup.cpp:12-13 starts it with 50 / 100. Its walk speed has no use here.
registerStatus('Agiup', {
  modify(status, self) { self.flee += Math.trunc((self.flee * (status.vals?.[1] ?? 0)) / 100) }
})

// ref: status.cpp:11737-11742, battle.cpp:1875-1877 (NPC_DEFENDER): ranged weapon and misc damage is divided by 8.
registerStatus('Armor', {
  onDamageTaken(_ctx, hit) {
    return hit.ranged && hit.kind !== 'magic' ? { ...hit, amount: Math.trunc(hit.amount / 8) } : hit
  }
})

// ref: battle.cpp:1727-1730: under Barrier a hit that would do damage does 1 per hit (the hit count is not known
// here: one). The monster cannot act while it lasts (status.cpp:10835-10840; skills/monster-ai.ts).
registerStatus('Barrier', {
  beforeCellProtection: true,
  onDamageTaken(_ctx, hit) { return hit.amount > 0 ? { ...hit, amount: 1 } : hit }
})

// ref: status.cpp:7759-7760: DEF 90 while it lasts; the monster cannot act (status.cpp:10835-10840).
registerStatus('Keeping', { priority: 100, modify(_status, self) { self.def = 90 } })

// ref: status.cpp:11766-11772, battle.cpp:1854-1860: weapon damage -20%, magic damage +20% (NPC_STONESKIN).
registerStatus('Armorchange', {
  onDamageTaken(_ctx, hit) {
    const change = hit.kind === 'weapon' ? 20 : hit.kind === 'magic' ? -20 : 0
    return change === 0 ? hit : { ...hit, amount: hit.amount - Math.trunc((hit.amount * change) / 100) }
  }
})

// ref: status.cpp:8786-8789, 8814-8817, 10937-10950: the defending element and its level (vals: level, element index).
registerStatus('Elementalchange', {
  modify(status, self) {
    const element = ELEMENTS[status.vals?.[1] ?? 0]
    if (element !== undefined) self.element = element
    self.elementLevel = Math.max(1, Math.min(4, status.vals?.[0] ?? 1))
  }
})

// ref: status.cpp:8786-8787, 8814-8815: Undead, level 1.
registerStatus('Changeundead', { modify(_status, self) { self.element = 'Undead'; self.elementLevel = 1 } })

// ref: status.cpp:11757-11764: cast time +20% per level (1 to 5); read by castMsOf (skills/pipeline.ts).
registerStatus('Slowcast', { start(ctx) { return [20 * (1 + ((ctx.status.level - 1) % 5))] } })

// ref: status.cpp:11751-11756: Heal is worth 20% less per level (1 to 5); read by healAmount (skills/acolyte.ts).
registerStatus('Criticalwound', { start(ctx) { return [20 * (1 + ((ctx.status.level - 1) % 5))] } })

// ref: status.cpp:11483-11486: Coma sends the fighter to 1 HP at once and does not stay; SP goes to 1 only without
// val2. Its one source here, Dark Blessing, passes val2 = skill level (darkblessing.cpp:13), so SP is kept.
registerStatus('Coma', {
  started(ctx) {
    ctx.self.hp = Math.min(ctx.self.hp, 1)
  }
})
