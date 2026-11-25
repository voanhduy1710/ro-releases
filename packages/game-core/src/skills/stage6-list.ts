/** Skills not skipped but built in stage 6: they need companions, refining or item groups. `aegisName`s of `skills.json`. */
export const stage6Skills: string[] = [
  'AM_CALLHOMUN', // Call Homunculus
  'AM_RESURRECTHOMUN', // Resurrect Homunculus
  'AM_BIOETHICS', // Bioethics
  // Built in Task 5 (skills/homunculus.ts): Call Homunculus and Bioethics as passive gates, Resurrect Homunculus.
  // Not built: the two plant summons need a new kind of short-lived fighter on the players' side (a monster that
  // fights for the party, with its own HP and attack from mobs.json) and the supply shop's bottles; left for later.
  'AM_CANNIBALIZE', // Summon Flora
  'AM_SPHEREMINE', // Summon Marine Sphere
  'WS_WEAPONREFINE', // Weapon Refine
  'BS_FINDINGORE', // Ore Discovery
]
