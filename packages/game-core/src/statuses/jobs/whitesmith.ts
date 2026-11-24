import { registerStatus } from '../registry.ts'
import { breakEquip } from '../gear-break.ts'

/**
 * Meltdown (status.cpp:11626-11628): val2 = 100 × level per 10000 to break the target's weapon, val3 = 70 × level its
 * armour, rolled one after the other on every weapon hit that lands (skill.cpp:1431-1452), except Cart Termination
 * and Tomahawk. It also lets the holder break monster gear at all (skill.cpp:1950, statuses/gear-break.ts).
 */
registerStatus('Meltdown', {
  start({ status }) { return [100 * status.level, 70 * status.level] },
  onAttackLanded({ step, self, status }, hit) {
    if (hit.kind !== 'weapon' || hit.skillId === 485 || hit.skillId === 337) return
    const target = step.enc.monsters.find((f) => f.id === hit.targetId) ?? step.enc.players.find((f) => f.id === hit.targetId)
    if (target === undefined) return
    breakEquip(step, self, target, ['weapon'], status.vals?.[0] ?? 100 * status.level)
    breakEquip(step, self, target, ['armor'], status.vals?.[1] ?? 70 * status.level)
  }
})

/**
 * Cart Boost (status.cpp:8153-8154): walking speed + 20%, kept as the gear bonus of that name for when walking
 * counts; Cart Termination needs it (skill data).
 */
registerStatus('Cartboost', { bonuses: () => [{ kind: 'moveSpeedPercent', percent: 20 }] })
