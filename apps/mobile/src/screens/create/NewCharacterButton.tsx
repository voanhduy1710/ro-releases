import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { slotsFull } from './create-form.ts'

interface Props {
  /** The button's text; "New character" by default. */
  label?: string
  minWidth?: number
}

/**
 * The way into character creation, to be mounted wherever a screen offers it (the Character tab, the Fight header).
 * With every slot used it says so in a popup instead of opening the screen.
 */
export function NewCharacterButton({ label = 'New character', minWidth }: Props) {
  const router = useRouter()
  const used = useGame((store) => Object.keys(store.state.characters).length)
  const slots = useGame((store) => store.state.account.slots)
  const [full, setFull] = useState(false)
  const open = (): void => {
    if (slotsFull(used, slots)) setFull(true)
    else router.push('/create')
  }
  return (
    <>
      <Button label={label} onPress={open} testID="new-character" {...(minWidth !== undefined && { minWidth })} />
      <Popup visible={full} title="No free slot" onRequestClose={() => setFull(false)} buttons={[{ label: 'OK', onPress: () => setFull(false) }]}>
        <Text kind="body">All {slots} character slots are used.</Text>
      </Popup>
    </>
  )
}
