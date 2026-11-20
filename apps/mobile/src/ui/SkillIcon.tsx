import { assetIndex } from '../data/asset-index.ts'
import { IconBox } from './IconBox.tsx'

interface Props {
  /** The skill's AegisName, such as `SM_BASH`. */
  aegisName: string
  name: string
  scale?: number | undefined
  /** Greyed out: a skill the character cannot use yet. */
  dimmed?: boolean | undefined
}

/** A skill's 24 × 24 icon from the client's art. Without art it shows the skill's name in a grey box. */
export function SkillIcon({ aegisName, name, scale, dimmed }: Props) {
  return <IconBox source={assetIndex.skillIcon(aegisName)} name={name} scale={scale} dimmed={dimmed} />
}
