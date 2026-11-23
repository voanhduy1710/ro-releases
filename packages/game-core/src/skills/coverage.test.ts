import {describe,expect,it} from 'vitest'
import {loadTestData} from '../data/test-data.ts'
import {skillCoverage} from './coverage.ts'
import './all.ts'

describe('job skill coverage contract',()=>{
  it('reports missing skills by reference name and rejects overlap',()=>{
    const data=loadTestData()
    expect(skillCoverage(data,['Champion'],{},[])).toContain('CH_CHAINCRUSH: missing implementation')
    expect(skillCoverage(data,['Novice'],{NV_BASIC:{}},[])).toContain('NV_BASIC: overlapping implementation/skip/stage6')
    expect(skillCoverage(data,['not-a-job'],{},[])).toEqual(['not-a-job: missing skill tree'])
  })
  // Enabled with each completed job line; canonical skip/stage6 modules remain owned by parallel-claude.
  it('Swordman: all four jobs covered exactly once',()=>{
    expect(skillCoverage(loadTestData(),['Knight','Lord_Knight','Crusader','Paladin'],{KN_ONEHAND:{},SM_MOVINGRECOVERY:{}},[])).toEqual([])
  })
  it('Mage: all four jobs covered exactly once',()=>{
    expect(skillCoverage(loadTestData(),['Wizard','High_Wizard','Sage','Professor'],{WZ_ICEWALL:{},WZ_ESTIMATION:{},SA_CASTCANCEL:{},SA_ABRACADABRA:{},SA_CREATECON:{},PF_SOULBURN:{}},[])).toEqual([])
  })
  it.todo('Archer: all six jobs covered exactly once')
  it.todo('Acolyte: all four jobs covered exactly once')
  it.todo('Merchant: all four jobs covered exactly once')
  it.todo('Thief: all four jobs covered exactly once')
})
