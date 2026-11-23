import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { tally, writeSprite, type ExtractContext } from './write-sprite.ts'

const BODY_DIR = 'data\\sprite\\인간족\\몸통\\'
const HEAD_DIR = 'data\\sprite\\인간족\\머리통\\'

type Gender = 'm' | 'f'
/** The client's folder and file suffix for each gender. */
const GENDER_NAME: Record<Gender, string> = { m: '남', f: '여' }

interface Job {
  /** rAthena's job name. A trailing `2` is the mounted (Peco Peco) form, as in rAthena. */
  name: string
  /** The client's file name for the body sprite, without the gender suffix. */
  sprite: string
  /** Client palette filename stem, when it differs from the body SPR stem. */
  palette?: string
  /** Set for jobs that exist for one gender only. */
  only?: Gender
}

/** Novice, 1st jobs, 2nd jobs and transcendent 2nd jobs. The names are fixed inside the client program. */
export const JOBS: readonly Job[] = [
  { name: 'Novice', sprite: '초보자' },
  { name: 'Swordman', sprite: '검사' },
  { name: 'Mage', sprite: '마법사' },
  { name: 'Archer', sprite: '궁수' },
  { name: 'Acolyte', sprite: '성직자' },
  { name: 'Merchant', sprite: '상인' },
  { name: 'Thief', sprite: '도둑' },
  { name: 'Knight', sprite: '기사' },
  { name: 'Priest', sprite: '프리스트' },
  { name: 'Wizard', sprite: '위저드' },
  { name: 'Blacksmith', sprite: '제철공' },
  { name: 'Hunter', sprite: '헌터' },
  { name: 'Assassin', sprite: '어세신' },
  { name: 'Crusader', sprite: '크루세이더' },
  { name: 'Monk', sprite: '몽크' },
  { name: 'Sage', sprite: '세이지' },
  { name: 'Rogue', sprite: '로그' },
  { name: 'Alchemist', sprite: '연금술사' },
  { name: 'Bard', sprite: '바드', only: 'm' },
  { name: 'Dancer', sprite: '무희', only: 'f' },
  { name: 'Knight2', sprite: '페코페코_기사' },
  { name: 'Crusader2', sprite: '신페코크루세이더' },
  { name: 'Lord_Knight', sprite: '로드나이트' },
  { name: 'High_Priest', sprite: '하이프리', palette: '하이프리스트' },
  { name: 'High_Wizard', sprite: '하이위저드' },
  { name: 'Whitesmith', sprite: '화이트스미스' },
  { name: 'Sniper', sprite: '스나이퍼' },
  { name: 'Assassin_Cross', sprite: '어쌔신크로스', palette: '어세신크로스' },
  { name: 'Paladin', sprite: '팔라딘' },
  { name: 'Champion', sprite: '챔피온' },
  { name: 'Professor', sprite: '프로페서' },
  { name: 'Stalker', sprite: '스토커' },
  { name: 'Creator', sprite: '크리에이터' },
  { name: 'Clown', sprite: '클라운', only: 'm' },
  { name: 'Gypsy', sprite: '집시', only: 'f' },
  { name: 'Lord_Knight2', sprite: '로드페코' },
  { name: 'Paladin2', sprite: '페코팔라딘' }
]

/** Transcendent Novice and 1st jobs look exactly like the normal ones: the client uses the same sprite files. */
export const SAME_LOOK: Readonly<Record<string, string>> = {
  Novice_High: 'Novice',
  Swordman_High: 'Swordman',
  Mage_High: 'Mage',
  Archer_High: 'Archer',
  Acolyte_High: 'Acolyte',
  Merchant_High: 'Merchant',
  Thief_High: 'Thief'
}

interface SpriteFiles {
  json: string
  image: string
}

/**
 * Writes `players/<job>_<m|f>` for every body and `players/head_<style>_<m|f>` for every head style in the client.
 * Bodies and heads stay separate sheets; each frame carries the anchor that joins them.
 */
export function extractPlayers(context: ExtractContext): SectionResult {
  const started = Date.now()
  const bodies: Record<string, SpriteFiles & { job: string; gender: Gender }> = {}
  const heads: Record<string, SpriteFiles & { style: number; gender: Gender }> = {}
  const gaps: Gap[] = []
  const warnings: string[] = []
  const versions: Record<string, number> = {}
  let wanted = 0

  const extract = (path: string, kind: 'body' | 'head', name: string): SpriteFiles | undefined => {
    wanted++
    if (!context.grf.has(`${path}.spr`) || !context.grf.has(`${path}.act`)) {
      gaps.push({ name, reason: `not in the client: ${path}` })
      return undefined
    }
    try {
      const written = writeSprite(context, path, kind, 'players', name)
      tally(versions, written.versions)
      warnings.push(...written.warnings)
      return { json: written.json, image: written.image }
    } catch (error) {
      gaps.push({ name, reason: `sprite could not be decoded: ${(error as Error).message}` })
      return undefined
    }
  }

  for (const gender of ['m', 'f'] as const) {
    const suffix = GENDER_NAME[gender]
    for (const job of JOBS) {
      if (job.only && job.only !== gender) continue
      const files = extract(`${BODY_DIR}${suffix}\\${job.sprite}_${suffix}`, 'body', `${job.name}_${gender}`)
      if (files) bodies[`${job.name}_${gender}`] = { job: job.name, gender, ...files }
    }
    for (const [alias, job] of Object.entries(SAME_LOOK)) {
      const same = bodies[`${job}_${gender}`]
      if (same) bodies[`${alias}_${gender}`] = { ...same, job: alias }
    }
    for (const style of headStyles(context, suffix)) {
      const files = extract(`${HEAD_DIR}${suffix}\\${style}_${suffix}`, 'head', `head_${style}_${gender}`)
      if (files) heads[`${style}_${gender}`] = { style, gender, ...files }
    }
  }

  const found = wanted - gaps.length
  return {
    manifest: { bodies, heads },
    report: {
      wantedFrom: 'job list in players.ts; head styles 1 to the highest number in the client',
      wanted,
      found,
      coverage: coverage(found, wanted),
      seconds: (Date.now() - started) / 1000,
      gaps,
      warnings,
      versions
    }
  }
}

/** Style numbers 1 … highest present, so a hole in the client's numbering shows up as a gap. */
function headStyles(context: ExtractContext, genderName: string): number[] {
  const pattern = new RegExp(`^${HEAD_DIR.replaceAll('\\', '\\\\')}${genderName}\\\\(\\d+)_${genderName}\\.spr$`, 'i')
  let highest = 0
  for (const name of context.grf.list()) {
    const match = pattern.exec(name)
    if (match) highest = Math.max(highest, Number(match[1]))
  }
  return Array.from({ length: highest }, (_, index) => index + 1)
}
