/** Source: Task list.md, release records 2026-11-30 and 2026-12-01. Keep notes with the release in the repo. */
export const RELEASE_NOTES = [
  { version: '0.2.2', date: '2026-12-02', notes: [
    'Settings rebuilt in Ragnarok Online style: version and update check, Connect, Save/Load, Save Online/Load Online, Load Backup, legal pages (draft), this changelog and display options. Debug only in test builds.',
    'RO-style buttons and window title bars everywhere; new LogOn window for the online account (with a keep-signed-in tick).',
    'Boss hunts moved to Fight; refine and cards moved to Storage.',
    'Storage tabs (Usable, Equipment, Ammo, Pets, Misc, Premium), smaller search, select a whole stack and sell many at once with one confirmation; the shop no longer lists cards.',
    'Items tabs (Usable, Weapon, Armor, Card, Premium, Misc) with multi-select and a tighter layout.',
    'Fix: skills are now tracked per caster.',
    'Deleting a character also removes its party when nobody is left (unpaid loot goes to storage first); old saves are cleaned when loaded.',
    'Hard reset in More: type RESET; your save is backed up first and Load Backup brings it back; the online save is not touched.'
  ] },
  { version: '0.2.1', date: '2026-12-01', notes: [
    'Online accounts and shared phone/exe saves enabled through Supabase, with explicit conflict choices.',
    'Experience and drop rates supplied by the owner’s server (5× at release).',
    'Windows installer long-path fixes and slime application icons.'
  ] },
  { version: '0.2.0', date: '2026-11-30', notes: [
    'Android and Windows release: characters, parties, automated combat, shared storage and job progression.',
    'Refining, cards, MVP hunts and companion systems.',
    'Local saves, backups and updates; online saving disabled in this release.',
    'Changing a party’s destination during combat requires confirmation and loses the current fight.'
  ] }
] as const
