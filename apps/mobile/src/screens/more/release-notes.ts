/** Source: Task list.md, release records 2026-11-30 and 2026-12-01. Keep notes with the release in the repo. */
export const RELEASE_NOTES = [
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
