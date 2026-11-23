import { registerStatus } from '../registry.ts'
import { endStatuses } from '../../fight/status-changes.ts'
import { breakEquip } from '../gear-break.ts'
import type { StatusContext, OutgoingHit } from '../registry.ts'

/** vals[0] is the reference val2: 1 when cast on oneself, 0 when received from a party member (status.cpp:11588-11607). */
const self = (vals: readonly number[] | undefined) => vals?.[0] ?? 1

// ref: status.cpp:11590-11603 (val3 = 300 on oneself, 200 from the party), 8433-8435 quicken family; 10337-10339
// weapon condition is checked by the skill (skills/second/blacksmith.ts).
registerStatus('Adrenaline', {
  start({ status }) { const own = self(status.vals); return [own, own === 1 ? 300 : 200] },
  aspdRate(status) { return { quicken: status.vals?.[1] ?? 300 } },
  fighter(status, fighter) {
    const rate = 1000 - (status.vals?.[1] ?? 300)
    fighter.attackMotionMs = Math.max(1, Math.trunc((fighter.attackMotionMs * rate) / 1000))
    fighter.attackDelayMs = Math.max(1, Math.trunc((fighter.attackDelayMs * rate) / 1000))
  }
})

// ref: battle.cpp:4151 (BDMG_NOSIZE): the weapon's size modifier is skipped, as the gear bonus does.
registerStatus('Weaponperfection', { bonuses: () => [{ kind: 'ignoreSizePenalty' }] })

/**
 * Over Thrust and Maximum Over Thrust put the attacker's own weapon at risk: + 0.1% each per weapon hit
 * (skill.cpp:1414-1428, pre-renewal; `equip_natural_break_rate: 0`, battle.conf:138). The two never coexist
 * (Overthrust fails under Maxoverthrust, which ends Overthrust on start: statuses.json).
 */
function selfBreak({ step, self: attacker }: StatusContext, hit: OutgoingHit): void {
  if (attacker.kind === 'player' && hit.kind === 'weapon') breakEquip(step, attacker, attacker, ['weapon'], 10)
}

// ref: status.cpp:11588-11597, pre-renewal val3 = 5 × level on oneself, 5 from the party; battle.cpp:4425-4426.
registerStatus('Overthrust', {
  priority: -20,
  start({ status }) { const own = self(status.vals); return [own, own === 1 ? 5 * status.level : 5] },
  weaponRatioBonus(status) { return status.vals?.[1] ?? 5 * status.level },
  onAttackLanded: selfBreak
})

// ref: status.cpp:11585-11586 (val2 = 20 × level); battle.cpp:4427-4428.
registerStatus('Maxoverthrust', {
  priority: -20,
  start({ status }) { return [20 * status.level] },
  weaponRatioBonus(status) { return status.vals?.[0] ?? 20 * status.level },
  onAttackLanded: selfBreak
})

// ref: status.cpp:10882-10891 (a player pays 1 SP every skill duration, a monster keeps it 10 s), 14171-14176
// (ends when 1 SP cannot be paid); battle.cpp:2566-2567 in combat/physical.ts.
registerStatus('Maximizepower', {
  tickMs: (status) => status.vals?.[0] ?? 0,
  tick({ step, self: fighter, name }) {
    if (fighter.sp < 1) endStatuses(step, fighter, [name])
    else fighter.sp -= 1
  }
})
