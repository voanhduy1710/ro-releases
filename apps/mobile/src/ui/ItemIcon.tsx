import { assetIndex } from '../data/asset-index.ts'
import { IconBox } from './IconBox.tsx'

interface Props {
  itemId: number
  name: string
  /** How many are held; shown as "×n" in the corner when given. */
  amount?: number | undefined
  scale?: number | undefined
  dimmed?: boolean | undefined
}

/** An item's 24 × 24 icon from the client's art. Without art it shows the item's name in a grey box. */
export function ItemIcon({ itemId, name, amount, scale, dimmed }: Props) {
  return <IconBox source={assetIndex.itemIcon(itemId)} name={name} badge={amount !== undefined ? `×${amount}` : undefined} scale={scale} dimmed={dimmed} />
}
