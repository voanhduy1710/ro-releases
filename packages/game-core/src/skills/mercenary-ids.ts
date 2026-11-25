/**
 * Ids of the mercenary skills (skills.json, 8201-8240) and the statuses each cure ends, kept apart from their handlers
 * (skills/mercenary.ts) so the mercenary's turn can read them without loading the handlers.
 */

export const MERCENARY_SKILL = {
  MS_BASH: 8201,
  MS_MAGNUM: 8202,
  MS_BOWLINGBASH: 8203,
  MS_PARRYING: 8204,
  MS_REFLECTSHIELD: 8205,
  MS_BERSERK: 8206,
  MA_DOUBLE: 8207,
  MA_SHOWER: 8208,
  MA_SKIDTRAP: 8209,
  MA_LANDMINE: 8210,
  MA_SANDMAN: 8211,
  MA_FREEZINGTRAP: 8212,
  MA_REMOVETRAP: 8213,
  MA_CHARGEARROW: 8214,
  MA_SHARPSHOOTING: 8215,
  ML_PIERCE: 8216,
  ML_BRANDISH: 8217,
  ML_SPIRALPIERCE: 8218,
  ML_DEFENDER: 8219,
  ML_AUTOGUARD: 8220,
  ML_DEVOTION: 8221,
  MER_MAGNIFICAT: 8222,
  MER_QUICKEN: 8223,
  MER_SIGHT: 8224,
  MER_CRASH: 8225,
  MER_REGAIN: 8226,
  MER_TENDER: 8227,
  MER_BENEDICTION: 8228,
  MER_RECUPERATE: 8229,
  MER_MENTALCURE: 8230,
  MER_COMPRESS: 8231,
  MER_PROVOKE: 8232,
  MER_AUTOBERSERK: 8233,
  MER_DECAGI: 8234,
  MER_SCAPEGOAT: 8235,
  MER_LEXDIVINA: 8236,
  MER_ESTIMATION: 8237,
  MER_KYRIE: 8238,
  MER_BLESSING: 8239,
  MER_INCAGI: 8240
} as const

const M = MERCENARY_SKILL

/**
 * The cures: each ends its statuses on the one it is aimed at, itself or its owner (Support, NoTargetEnemy). Stone
 * is the stone itself; one still turning to stone (`StoneWait`) is a status of its own and stays.
 */
export const MERCENARY_CURES: Readonly<Record<number, readonly string[]>> = {
  // mercenary_regain.cpp:12-14
  [M.MER_REGAIN]: ['Sleep', 'Stun'],
  // mercenary_tender.cpp:12-14
  [M.MER_TENDER]: ['Freeze', 'Stone'],
  // mercenary_benediction.cpp:12-14
  [M.MER_BENEDICTION]: ['Curse', 'Blind'],
  // mercenary_recuperate.cpp:12-15
  [M.MER_RECUPERATE]: ['Poison', 'Dpoison', 'Silence'],
  // mercenary_mentalcure.cpp:12-13
  [M.MER_MENTALCURE]: ['Confusion'],
  // mercenary_compress.cpp:12-13
  [M.MER_COMPRESS]: ['Bleeding']
}
