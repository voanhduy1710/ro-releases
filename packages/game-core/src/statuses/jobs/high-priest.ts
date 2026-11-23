import {registerStatus} from '../registry.ts'

// ref: battle.cpp:1818-1826 (non-RENEWAL battle_calc_damage): every hit taken is halved (two thirds on PvP maps, which
// this game has none of). After Lex Aeterna, before Kyrie (battle_status_block_damage runs later, battle.cpp:2060).
// Kyrie and Assumptio end each other on start (status.yml EndOnStart). The renewal DEF and heal bonuses are left out.
registerStatus('Assumptio',{
  priority:-30,
  beforeCellProtection:true,
  onDamageTaken(_ctx,hit){
    if(hit.amount<=0)return hit
    return {...hit,amount:Math.trunc(hit.amount/2)}
  }
})
