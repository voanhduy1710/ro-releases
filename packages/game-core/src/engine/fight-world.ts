import type { GameData } from '../data/game-data.ts'
import type { FightWorld } from '../fight/world.ts'
import { giveZeny, putCharacter, takeZeny } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'
import {computeDerived} from '../derive/derived.ts'
import {toCombatant} from '../combat/combatant.ts'
import { statusEntry } from '../statuses/registry.ts'

/**
 * What a fight may read and change outside its encounter (`FightWorld`), over a game state that is being changed:
 * characters, what they carry and the purse are read from the draft and written to it.
 */
export function worldOver(draft: Draft, data: GameData): FightWorld {
  return {
    unequipRightHand(id){
      const character=draft.state.characters[id]
      if(character===undefined)return
      const equipment={...character.equipment},piece=equipment.rightHand
      delete equipment.rightHand
      if(piece!==undefined&&equipment.leftHand===piece)delete equipment.leftHand
      putCharacter(draft,{...character,equipment})
    },
    shield(id){
      const ch=draft.state.characters[id],pieceId=ch?.equipment.leftHand
      if(pieceId===undefined||pieceId===ch?.equipment.rightHand||statusEntry(ch?.statuses ?? {},'Stripshield')!==undefined||statusEntry(ch?.statuses ?? {},'BrokenShield')!==undefined)return null
      const piece=draft.state.account.storage.pieces[pieceId],item=piece===undefined?undefined:data.item(piece.itemId)
      return item?.type==='Armor'&&piece!==undefined?{weight:item.weight,refine:piece.refine}:null
    },
    weaponWeight(id){
      const pieceId=draft.state.characters[id]?.equipment.rightHand
      const piece=pieceId===undefined?undefined:draft.state.account.storage.pieces[pieceId]
      const item=piece===undefined?undefined:data.item(piece.itemId)
      return item?.type==='Weapon'?item.weight:0
    },
    character: (id) => draft.state.characters[id],
    zeny: () => draft.state.account.zeny,
    spendZeny: (amount) => takeZeny(draft, amount),
    takeCarried(characterId, itemId, amount) {
      const character = draft.state.characters[characterId]
      if (character === undefined) return
      const carried = { ...character.carried }
      const left = (carried[itemId] ?? 0) - amount
      if (left > 0) carried[itemId] = left
      else delete carried[itemId]
      putCharacter(draft, { ...character, carried })
    },
    giveCarried(characterId,itemId,amount){
      const character=draft.state.characters[characterId]
      if(character!==undefined&&amount>0)putCharacter(draft,{...character,carried:{...character.carried,[itemId]:(character.carried[itemId] ?? 0)+amount}})
    },
    giveZeny:(amount)=>{if(amount>0)giveZeny(draft,amount)},
    copySkill(characterId,copied){
      const character=draft.state.characters[characterId]
      if(character!==undefined)putCharacter(draft,{...character,copiedSkill:{skillId:copied.skillId,level:copied.level}})
    },
    loseBaseExp(characterId,amount){
      const character=draft.state.characters[characterId]
      if(character!==undefined&&amount>0)putCharacter(draft,{...character,baseExp:Math.max(0,character.baseExp-amount)})
    },
    rebuilt(fighter) {
      const character = draft.state.characters[fighter.id]
      if (character === undefined) return undefined
      // The fight's statuses are the true ones; the character follows, so its numbers are worked out from them.
      const current = character.statuses === fighter.statuses ? character : { ...character, statuses: fighter.statuses }
      if (current !== character) putCharacter(draft, current)
      if(fighter.casting!==undefined&&(fighter.skills?.[278] ?? 0)>0)return toCombatant(current,computeDerived(current,draft.state,data,fighter.skills![278]!))
      return playerFighter(current, draft.state, data)
    }
  }
}
