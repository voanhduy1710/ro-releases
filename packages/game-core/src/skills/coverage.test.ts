import {describe,expect,it} from 'vitest'
import {loadTestData} from '../data/test-data.ts'
import {skillCoverage} from './coverage.ts'
import './all.ts'

describe('job skill coverage contract',()=>{
  it('reports missing skills by reference name and rejects overlap',()=>{
    const data=loadTestData()
    expect(skillCoverage(data,['Assassin_Cross'],{},[])).toContain('ASC_CDP: missing implementation')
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
  it('Archer: all six jobs covered exactly once',()=>{
    // Approved skip list entries in these trees.
    const skipped={HT_REMOVETRAP:{},HT_SPRINGTRAP:{},HT_TALKIEBOX:{},HT_POWER:{},BD_ADAPTATION:{},CG_MOONLIT:{},CG_HERMODE:{}}
    // Excluded with reason (opus-skills ruling, awaiting owner review): Arrow Crafting is not a fight skill; its
    // only role is the `unlockArrow` command (arrows.ts), which asks for a roster character who knows it; Pang Voice
    // is pre-renewal Confusion only (pangvoice.cpp:19-22), which only moves the walk target (unit.cpp:891, 985),
    // inert without a map; Ugly Dance only drains SP (hipshaker.cpp:17-22), which monsters never spend: their skill
    // lines carry no cost (mobskill_use, mob.cpp:4275-4503; the SP check is a player's, skill.cpp:8237). Loki's Veil
    // came back with Task 12's monster skills.
    const later=['AC_MAKINGARROW','BA_PANGVOICE','DC_UGLYDANCE']
    expect(skillCoverage(loadTestData(),['Hunter','Bard','Dancer','Sniper','Clown','Gypsy'],skipped,later)).toEqual([])
  })
  it('Acolyte: all four jobs covered exactly once',()=>{
    // Approved skip list entries in these trees.
    const skipped={AL_TELEPORT:{},AL_WARP:{},AL_HOLYWATER:{},MO_BODYRELOCATION:{},HP_BASILICA:{}}
    expect(skillCoverage(loadTestData(),['Priest','Monk','High_Priest','Champion'],skipped,[])).toEqual([])
  })
  it('Merchant: all four jobs covered exactly once',()=>{
    const skipped={MC_IDENTIFY:{},MC_VENDING:{},MC_CHANGECART:{},ALL_BUYING_STORE:{},MC_CARTDECORATE:{},
      BS_IRON:{},BS_STEEL:{},BS_ENCHANTEDSTONE:{},BS_ORIDEOCON:{},BS_DAGGER:{},BS_SWORD:{},BS_TWOHANDSWORD:{},BS_AXE:{},BS_MACE:{},BS_KNUCKLE:{},BS_SPEAR:{},
      BS_REPAIRWEAPON:{},BS_GREED:{},BS_ADRENALINE2:{},
      AM_PHARMACY:{},AM_TWILIGHT1:{},AM_TWILIGHT2:{},AM_TWILIGHT3:{},AM_BERSERKPITCHER:{},AM_REST:{},CR_CULTIVATION:{}}
    // WS_WEAPONREFINE is registered (gear/refine.ts); AM_CALLHOMUN, AM_RESURRECTHOMUN and AM_BIOETHICS too (skills/homunculus.ts).
    const stage6=['AM_CANNIBALIZE','AM_SPHEREMINE','BS_FINDINGORE']
    expect(skillCoverage(loadTestData(),['Blacksmith','Alchemist','Whitesmith','Creator'],skipped,stage6)).toEqual([])
  })
  it('Thief: all four jobs covered exactly once',()=>{
    expect(skillCoverage(loadTestData(),['Assassin','Rogue','Assassin_Cross','Stalker'],{TF_PICKSTONE:{},TF_BACKSLIDING:{},RG_TUNNELDRIVE:{},RG_GRAFFITI:{},RG_FLAGGRAFFITI:{},RG_CLEANER:{},RG_GANGSTER:{},HT_REMOVETRAP:{},ASC_CDP:{}},[])).toEqual([])
  })
})
