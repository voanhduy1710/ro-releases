import type { GameData } from './data/game-data.ts'
import type { Command, CommandResult } from './engine/command-types.ts'
import { invalid } from './engine/command-kit.ts'
import { equip, unequip } from './engine/command-gear.ts'
import { equipAmmo, setSkillRules } from './engine/command-rules.ts'
import { assignToParty } from './account/party-admin.ts'
import { WORN_ORDER } from './equipment/worn.ts'
import { skillRulesProblem } from './rules/skill-rules.ts'
import type { EquipmentPiece, GameState, SkillRule, WornSlot } from './state/types.ts'

export type Loadout = { name: string; equipment: Partial<Record<WornSlot, EquipmentPiece>>; ammo: number | null; rules?: SkillRule[] }
export type SavedParty = { name: string; members: { characterId: string; loadout?: string }[] }
export type PresetCommand =
  | { kind: 'saveLoadout'; characterId: string; name: string; includeRules?: boolean }
  /** `keepRules`: the skill rules of now stay, whatever the set holds. Left out: the set's rules replace them. */
  | { kind: 'applyLoadout'; characterId: string; name: string; keepRules?: boolean }
  | { kind: 'deleteLoadout'; characterId: string; name: string }
  | { kind: 'saveParty'; partyId: string; name: string; loadouts?: Record<string, string> }
  | { kind: 'applySavedParty'; partyId: string; name: string; keepRules?: boolean }
  | { kind: 'deleteSavedParty'; name: string }

const validName = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= 80
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/**
 * Puts on the very pieces of the set, by id: refining and cards change a piece and keep its id, so an improved piece is
 * still the saved one and goes on as it is now. Another copy of the item never takes the place of a piece that is gone.
 * What cannot be put on is reported in `notices`, and its place stays empty.
 */
export function applyLoadout(state: GameState, data: GameData, characterId: string, name: string, keepRules = false): CommandResult {
  const c = state.characters[characterId], l = c?.loadouts?.find(l => l.name === name)
  if (!c || !l) return invalid(state, 'name', `Loadout ${name} is missing for ${c?.name ?? characterId}.`)
  let next = state
  const notices: string[] = []
  for (const slot of WORN_ORDER) {
    if (next.characters[characterId]?.equipment[slot]) next = unequip(next, data, { kind: 'unequip', characterId, slot }).state
  }
  for (const slot of WORN_ORDER) {
    const wanted = l.equipment[slot]
    if (!wanted) continue
    const piece = next.account.storage.pieces[wanted.id]
    const found = piece !== undefined && piece.itemId === wanted.itemId
    const label = `${data.item(wanted.itemId)?.name ?? wanted.itemId} +${found ? piece.refine : wanted.refine} (${wanted.id})`
    if (!found) { notices.push(`Missing: ${label}.`); continue }
    const worn = equip(next, data, { kind: 'equip', characterId, pieceId: piece.id, slot })
    if (worn.error) notices.push(`${label}: ${worn.error.message}`)
    else next = worn.state
  }
  const ammo = equipAmmo(next, data, { kind: 'equipAmmo', characterId, itemId: l.ammo })
  if (ammo.error) notices.push(ammo.error.message); else next = ammo.state
  if (l.rules && !keepRules) {
    const rules = setSkillRules(next, data, { kind: 'setSkillRules', characterId, rules: copy(l.rules) })
    if (rules.error) notices.push(`Rules: ${rules.error.message}`); else next = rules.state
  }
  return { state: { ...next, characters: { ...next.characters, [characterId]: { ...next.characters[characterId]!, currentLoadout: name } } }, error: null, notices }
}

/** Rules as text, with the fields of each object in one order, so that equal rules give equal text. */
const rulesText = (rules: SkillRule[]): string =>
  JSON.stringify(rules, (_, value: unknown) => (obj(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value))

/**
 * The characters whose skill rules the command would replace by other ones, for the question before it is sent. Tries
 * the command on the state and changes nothing, so members it could not move or dress are not named.
 */
export function presetRuleChanges(state: GameState, data: GameData, command: Extract<PresetCommand, { kind: 'applyLoadout' | 'applySavedParty' }>): string[] {
  const after = presetCommand(state, data, { ...command, keepRules: false }).state.characters
  return Object.values(state.characters).filter((c) => after[c.id] !== undefined && rulesText(after[c.id]!.skillRules) !== rulesText(c.skillRules)).map((c) => c.id)
}

export function presetCommand(state: GameState, data: GameData, cmd: PresetCommand): CommandResult {
  if (!validName(cmd.name)) return invalid(state, 'name', 'Use a name of 1–80 characters.')
  const name = cmd.name.trim()
  if (cmd.kind === 'applyLoadout') return applyLoadout(state, data, cmd.characterId, name, cmd.keepRules === true)
  if (cmd.kind === 'saveLoadout' || cmd.kind === 'deleteLoadout') {
    const c = state.characters[cmd.characterId]
    if (!c) return invalid(state, 'characterId', 'Character missing.')
    let loadouts = (c.loadouts ?? []).filter(l => l.name !== name)
    if (cmd.kind === 'saveLoadout') {
      if (loadouts.length >= 100) return invalid(state, 'name', 'Remove a loadout first (100 maximum).')
      const equipment: Loadout['equipment'] = {}
      for (const slot of WORN_ORDER) {
        const id = c.equipment[slot], piece = id ? state.account.storage.pieces[id] : undefined
        if (piece) equipment[slot] = copy(piece)
      }
      loadouts = [...loadouts, { name, equipment, ammo: c.ammo, ...(cmd.includeRules ? { rules: copy(c.skillRules) } : {}) }]
    }
    return { state: { ...state, characters: { ...state.characters, [c.id]: { ...c, loadouts, ...(cmd.kind === 'saveLoadout' ? { currentLoadout: name } : {}) } } }, error: null }
  }
  const saved = state.account.savedParties ?? []
  if (cmd.kind === 'deleteSavedParty') return { state: { ...state, account: { ...state.account, savedParties: saved.filter(p => p.name !== name) } }, error: null }
  const target = state.parties[cmd.partyId]
  if (!target) return invalid(state, 'partyId', 'Party missing.')
  if (cmd.kind === 'saveParty') {
    const rest = saved.filter(p => p.name !== name)
    if (rest.length >= 100) return invalid(state, 'name', 'Remove a saved party first (100 maximum).')
    const members = target.members.map(characterId => {
      const loadout = cmd.loadouts?.[characterId] ?? state.characters[characterId]?.currentLoadout
      return { characterId, ...(loadout ? { loadout } : {}) }
    })
    return { state: { ...state, account: { ...state.account, savedParties: [...rest, { name, members }] } }, error: null }
  }
  const wanted = saved.find(p => p.name === name)
  if (!wanted) return invalid(state, 'name', `Saved party ${name} is missing.`)
  let next = state
  const notices: string[] = []
  for (const m of wanted.members) {
    const result = assignToParty(next, data, { kind: 'assignToParty', characterId: m.characterId, partyId: target.id })
    if (result.error) { notices.push(result.error.message); continue }
    next = result.state
    if (m.loadout) {
      const dressed = applyLoadout(next, data, m.characterId, m.loadout, cmd.keepRules === true)
      if (dressed.error) notices.push(dressed.error.message)
      else { next = dressed.state; notices.push(...(dressed.notices ?? [])) }
    }
  }
  return { state: next, error: null, notices }
}

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export function presetFieldsProblem(raw: unknown): string | null {
  if (!obj(raw) || !obj(raw.account) || !obj(raw.characters)) return null
  const parties = raw.account.savedParties
  if (parties !== undefined && (!Array.isArray(parties) || parties.length > 100 || parties.some(p => !obj(p) || !validName(p.name) || !Array.isArray(p.members) || p.members.length > 12 || p.members.some(m => !obj(m) || typeof m.characterId !== 'string' || (m.loadout !== undefined && !validName(m.loadout)))))) return 'account.savedParties: invalid saved party'
  for (const c of Object.values(raw.characters)) {
    if (!obj(c)) continue
    if (c.currentLoadout !== undefined && !validName(c.currentLoadout)) return 'character.currentLoadout: invalid name'
    if (c.loadouts === undefined) continue
    if (!Array.isArray(c.loadouts) || c.loadouts.length > 100) return 'character.loadouts: invalid list'
    for (const l of c.loadouts) {
      if (!obj(l) || !validName(l.name) || !obj(l.equipment) || !(l.ammo === null || Number.isSafeInteger(l.ammo)) || (l.rules !== undefined && skillRulesProblem(l.rules) !== null)) return 'character.loadouts: invalid loadout'
      for (const [slot, p] of Object.entries(l.equipment)) {
        if (!WORN_ORDER.includes(slot as WornSlot) || !obj(p) || typeof p.id !== 'string' || !Number.isSafeInteger(p.itemId) || !Number.isSafeInteger(p.refine) || (p.refine as number) < 0 || (p.refine as number) > 10 || !Array.isArray(p.cards) || p.cards.some(id => !Number.isSafeInteger(id))) return 'character.loadouts: invalid piece'
      }
    }
  }
  return null
}
