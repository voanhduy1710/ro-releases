import type { ItemCombo } from '@ro-idle/game-data'
import { translateScript } from './item-script.ts'
import { percent } from './items.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import type { ScriptContext } from './script-values.ts'
import { list, loadYamlDb, rowSource, str } from './yaml-db.ts'

const COMBO_DB = 'db/item_combos.yml'

/** Set bonuses. A set that names an unknown item is left out and reported. */
export function importCombos(ref: Reference, report: Report, ctx: ScriptContext): ItemCombo[] {
  const combos: ItemCombo[] = []
  loadYamlDb(ref, COMBO_DB).rows.forEach((row, index) => {
    const file = rowSource(row)
    // Combos have no id in the reference; the report names them by position in the file.
    const label = `combo ${index + 1}`
    const sets: number[][] = []
    for (const entry of list(row, 'Combos')) {
      const names = (entry.Combo ?? []) as unknown[]
      const ids = names.map((name) => ctx.items.id(String(name)))
      if (ids.includes(null)) report.warn('combo-unknown-item', file, label, names.join(' + '))
      else sets.push(ids as number[])
    }
    if (sets.length === 0) return

    const script = str(row, 'Script', '').trim()
    const translation = translateScript(script, ctx)
    for (const statement of translation.untranslated) report.warn('combo-script-untranslated', file, label, statement)
    for (const { statement, reason } of translation.ignored) report.warn('combo-script-no-effect', file, label, `${statement} (${reason})`)
    combos.push({
      sets,
      script,
      effects: translation.effects,
      fullyTranslated: translation.untranslated.length === 0,
      hasInactiveEffects: translation.effects.some((e) => e.kind === 'timedBonus')
    })
  })

  const translated = combos.filter((c) => c.fullyTranslated).length
  report.figure('combos', combos.length)
  report.figure('comboScriptCoveragePercent', percent(translated, combos.length))
  return combos
}
