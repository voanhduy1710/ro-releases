/** Source: Task list.md, release records 2026-11-30 and 2026-12-01. Keep notes with the release in the repo. */
export const RELEASE_NOTES = [
  { version: 'Next version', date: 'not released yet', notes: [
    'Fix: the game no longer stops saving when a Merchant or Blacksmith uses Mammonite in a party that is not on the screen.',
    'Phone and PC no longer drift apart without a word: when you come back to the game and the other device has saved online meanwhile, you are asked at once which game to keep. Until now this was asked only when the app was started.',
    'Fix: signing out on one device no longer signs out your other devices. Update all of them: a device with an older version still signs out the others.',
    'When the game is no longer saved online, a message says why, once, and a red mark stays on the More tab until it works again: you were signed out, the game is too large, there is no place on the server, the app is too old, or another device has saved.',
    'When the game cannot be saved on this device, the Fight page now says since when, and the More tab is marked until saving works again. “Export” works meanwhile: it gives you the running game as a text, or the last good save if the running game is broken.',
    'Time away now earns close to what watching earns for parties that use a lot of HP or SP: their rests, potions, deaths and trips to town are counted. Parties with no sit rule can earn much less while away than before, and their HP and SP may now go down while you are away. With many such parties the app may need a few seconds more to work out your time away.',
    'Fix: a party earned nothing for up to a day away when you left the game while it rested with a member under Fury or Berserk, or shortly after Asura Strike or Berserk.',
    'Fix: a party member who fell while you were away lies on the ground when you come back. It stood there with an empty HP bar.',
    'Fix: 55 finished skills could never be learned, because a skill they need is not in this version. Such a need now counts as met, and the skill page says so. Among them are the songs and dances, the Alchemist’s bombs and protections, Call Homunculus, Pneuma and Magnus Exorcismus.',
    'Fix: some buff rules never ended, and the character cast the buff all the time instead of fighting. This was so for Maximize Power, Fury, Mental Strength, Root, Counter Instinct, Stealth, Hindsight, Marionette Control and several songs with the condition “lacks status”. Your saved rules work without a change.',
    'Monsters aim their skills at the member they are fighting, as they do with their blows. Until now every aimed skill went at the first member of the party, so the order of the party decided who was hit; the Knight in front now also takes the spells of the monsters on him.',
    'Stolen items go straight into the storage like every other drop, with the message, the counters and auto-sell, also while you are away; Mug brings its zeny while you are away too. Until now they filled the thief’s bag until the thief became slow.',
    'Whenever you open your game, things in a thief’s bag that the thief has no use for move into the storage, also those you put there yourself. Nothing is sold, and healing items, ammunition and what the thief’s rules and skills need stay with the thief, stolen healing items too.',
    'Cards, gear and arrows with effects that this version does not have now say so: in the item window, in the shop, in the list of gear to wear, and before you put a card in for good. The note tells whether nothing works or which part does not.',
    'Fix: gear against petrifying works. Medusa, Munak, Argos and Gemini-S58 Card, Divine Cloth, Diabolus Armor and others promised resistance to being turned to stone, and it was never counted.',
    'Fix: weapons and armour that a reborn or deleted thief had stolen lay in the storage as a pile that could only be sold. They are now single pieces that can be worn, refined and carded.'
  ] },
  { version: '0.3.0', date: '2026-12-25', notes: [
    'Update every device you play on: the older versions cannot open a game saved by 0.3.0.',
    'Fight is the main screen: switch between parties, see your next goal and your earnings, and reach Map, Town, Rules and Bosses with one tap.',
    'Fights are now side by side: your party stands on the left and monsters come in from the right.',
    'Livelier fights: melee characters walk up to their monster, HP and SP bars over every party member, monster names, and a minimap.',
    'Background music for each map, and sounds for level ups, card drops, wipes and finished job changes, with switches and a volume control in More.',
    'Maps sorted nearest first, or grouped by area; tap a map to see its monsters, drops with their chances, and exp.',
    'Roam through several maps, queue several bosses, and send a party home with the Town button.',
    'Save a character’s gear as a loadout, and save whole parties. The game asks before a loadout replaces skill rules you changed.',
    'Spend many stat points at once with a preview; the job change page shows what you still need and where to farm it.',
    'Storage opens on recent finds, marks items a job change needs, and has a Sell loot button that keeps those items and your supplies.',
    'Time away is always counted in full, and Welcome back shows first what needs you.',
    'A character goes back to its party after a job change; new characters start with better healing and resting rules.',
    'Homunculi and mercenaries now fall about as often while you are away as when you watch.',
    'Fix: Refine and other pages could open empty in the Windows app on a busy or slow PC.',
    'Fix: a confirmation could open behind the window that asked for it in the Windows app.',
    'Fix: the game became slower each time you went from Storage to your carried items and back, until you restarted it.'
  ] },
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
