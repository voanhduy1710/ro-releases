import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { NoticeLine } from './notice.tsx'

interface Props {
  visible: boolean
  title: string
  /** What will happen, in plain words. */
  text: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** "Are you sure?" with the screen's message line inside, so a refusal shows up over the dimmed screen. */
export function ConfirmPopup({ visible, title, text, confirmLabel, onConfirm, onCancel }: Props) {
  return (
    <Popup
      visible={visible}
      title={title}
      onRequestClose={onCancel}
      buttons={[
        { label: 'Cancel', onPress: onCancel },
        { label: confirmLabel, onPress: onConfirm }
      ]}
    >
      <Text kind="body">{text}</Text>
      <NoticeLine />
    </Popup>
  )
}
