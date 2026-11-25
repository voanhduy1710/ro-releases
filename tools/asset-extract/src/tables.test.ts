import { describe, expect, it } from 'vitest'
import { parseSkillDescriptions } from './tables.ts'

describe('parseSkillDescriptions', () => {
  it('reads the client table shape, drops the name, the max level line and colour codes', () => {
    const text = `SKILL_DESCRIPT = {
	[SKID.SM_BASH] = {
		"Bash",
		"MAX Lv : 10",
		"Type:^000099 Active ^000000",
		-- a comment with "quotes"
		"^777777Hit a target with a \\"strong\\" blow. {braces} stay^000000",
		"",
	},
	[SKID.NV_BASIC] = { "Basic Skill", "Max Level: 9 ", "[Lv 1]: Enables Trading" }
}`
    expect(parseSkillDescriptions(text)).toEqual({
      SM_BASH: ['Type: Active', 'Hit a target with a "strong" blow. {braces} stay'],
      NV_BASIC: ['[Lv 1]: Enables Trading']
    })
  })

  it('skips block comments and reads decimal and \r escapes', () => {
    const text = `SKILL_DESCRIPT = {
	--[[ [SKID.OLD] = { "Old", "gone" }, ]]
	[SKID.AL_HEAL] = { "Heal", --[==[ "not this" ]==] "A\\065B", "x\\ry" }
}`
    expect(parseSkillDescriptions(text)).toEqual({ AL_HEAL: ['AAB', 'x y'] })
  })
})
