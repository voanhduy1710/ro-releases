/**
 * Ids of the skills the rules name outside their own handler (passives read by the damage and stat rules, and
 * the skill every new character starts with). They are the ids of reference/db/pre-re/skill_db.yml, as imported
 * into `skills.json`; `skills/skills.test.ts` checks each against the data.
 */
export const SKILL = {
  NV_BASIC: 1,
  SM_SWORD: 2,
  SM_TWOHAND: 3,
  SM_RECOVERY: 4,
  SM_BASH: 5,
  SM_PROVOKE: 6,
  SM_MAGNUM: 7,
  SM_ENDURE: 8,
  MG_SRECOVERY: 9,
  MG_NAPALMBEAT: 11,
  MG_SOULSTRIKE: 13,
  MG_COLDBOLT: 14,
  MG_FIREBALL: 17,
  MG_FIREBOLT: 19,
  MG_LIGHTNINGBOLT: 20,
  MG_THUNDERSTORM: 21,
  AL_DP: 22,
  AL_DEMONBANE: 23,
  AL_HEAL: 28,
  AL_INCAGI: 29,
  AL_ANGELUS: 33,
  AL_BLESSING: 34,
  MC_INCCARRY: 36,
  MC_DISCOUNT: 37,
  MC_OVERCHARGE: 38,
  MC_MAMMONITE: 42,
  AC_OWL: 43,
  AC_VULTURE: 44,
  AC_CONCENTRATION: 45,
  AC_DOUBLE: 46,
  AC_SHOWER: 47,
  TF_DOUBLE: 48,
  TF_MISS: 49,
  TF_POISON: 52,
  NV_FIRSTAID: 142,
  AL_HOLYLIGHT: 156,
  WS_WEAPONREFINE: 477
} as const
