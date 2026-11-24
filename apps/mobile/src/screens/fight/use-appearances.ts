import { useMemo } from 'react'
import type { Gender } from '../../data/asset-lookup.ts'
import { useGame } from '../../store/use-game.ts'

/** What it takes to draw a character: which body, which head. */
export interface Appearance {
  id: string
  job: string
  gender: Gender
  hairStyle: number
  hairColor: number
  clothesColor: number
}

/**
 * The look of each member of a party. The store changes every frame, so the screen asks for one string that only
 * changes when someone's job, sex, hair or dye does, and re-renders on that alone.
 */
export function useAppearances(memberIds: readonly string[]): Appearance[] {
  const key = useGame((store) =>
    memberIds
      .flatMap((id) => {
        const character = store.state.characters[id]
        return character === undefined
          ? []
          : [`${id}|${character.job}|${character.gender}|${character.hair.style}|${character.hair.color}|${character.clothesColor ?? 0}`]
      })
      .join(',')
  )
  return useMemo(
    () =>
      key === ''
        ? []
        : key.split(',').map((part) => {
            const [id = '', job = '', gender = 'Male', hair = '1', hairColor = '0', clothesColor = '0'] = part.split('|')
            return { id, job, gender: gender === 'Female' ? 'Female' : 'Male', hairStyle: Number(hair), hairColor: Number(hairColor), clothesColor: Number(clothesColor) }
          }),
    [key]
  )
}
