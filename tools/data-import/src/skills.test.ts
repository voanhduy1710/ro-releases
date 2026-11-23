import {describe,expect,it} from 'vitest'
import {fixtureReference} from './test-fixture.ts'
import {importSkills} from './skills.ts'
import {Report} from './report.ts'
import {buildNameIndex} from './names.ts'

function imported(fields:string){return importSkills(fixtureReference({'db/skill_db.yml':`Header:\n  Type: SKILL_DB\n  Version: 4\nBody:\n  - Id: 1\n    Name: TEST_SKILL\n    MaxLevel: 3\n${fields}`}),new Report(),buildNameIndex([]))[0]!}
describe('reference parseNode server-level arrays',()=>{
  it('stores thirteen levels independently of the player maximum, preserving existing JSON fields',()=>{
    const skill=imported('    HitCount:\n      - Level: 1\n        Count: 1\n      - Level: 2\n        Count: 2\n      - Level: 3\n        Count: 3\n    Element: Fire\n')
    expect(skill.maxLevel).toBe(3)
    expect(skill.hitCount).toEqual(Array.from({length:13},(_,i)=>i+1))
    expect(skill.element).toEqual(Array(13).fill('Fire'))
  })
  it('recognizes an increasing period-two pattern and stops a decreasing series at one',()=>{
    const skill=imported('    Range:\n      - Level: 1\n        Size: 1\n      - Level: 2\n        Size: 1\n      - Level: 3\n        Size: 2\n      - Level: 4\n        Size: 2\n    Duration1:\n      - Level: 1\n        Time: 5\n      - Level: 2\n        Time: 3\n      - Level: 3\n        Time: 1\n')
    expect(skill.range).toEqual([1,1,2,2,3,3,4,4,5,5,6,6,7])
    expect(skill.duration1).toEqual([5,3,...Array(11).fill(1)])
  })
  it('fills non-linear lists from the final value, and leaves unlisted element levels Neutral',()=>{
    const skill=imported('    HitCount:\n      - Level: 1\n        Count: 1\n      - Level: 2\n        Count: 4\n      - Level: 3\n        Count: 2\n    Element:\n      - Level: 1\n        Element: Fire\n      - Level: 3\n        Element: Water\n')
    expect(skill.hitCount).toEqual([1,4,...Array(11).fill(2)])
    expect(skill.element).toEqual(['Fire','Neutral','Water',...Array(10).fill('Neutral')])
  })
})
