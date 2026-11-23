import { useState } from 'react'
import { View } from 'react-native'
import type { OnlineSave } from '../../online/online-save.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'

interface Props {
  visible: boolean
  online: OnlineSave
  onClose: () => void
}

/**
 * Sign in to the online save with email and password. A refusal stays in the dialog in plain words; the game keeps
 * running whatever happens here. There is no sign-up and no password reset in the app (the dashboard does those).
 */
export function LoginDialog({ visible, online, onClose }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const close = (): void => {
    setPassword('')
    setRefusal(null)
    onClose()
  }
  const signIn = async (): Promise<void> => {
    setBusy(true)
    const result = await online.signIn(email, password)
    setBusy(false)
    if (result.ok) close()
    else setRefusal(result.message)
  }
  const ready = email.trim().length > 0 && password.length > 0 && !busy

  return (
    <Popup
      visible={visible}
      variant="b"
      title="Sign in to online save"
      onRequestClose={close}
      buttons={[
        { label: 'Cancel', onPress: close },
        { label: 'Sign in', onPress: () => void signIn(), disabled: !ready }
      ]}
    >
      <View style={{ gap: 8 }}>
        <Text kind="small" tone="muted">
          The same email and password on the phone and the exe share one save.
        </Text>
        <TextField testID="login-email" accessibilityLabel="Email" kind="email" value={email} onChangeText={setEmail} placeholder="Email" />
        <TextField
          testID="login-password"
          accessibilityLabel="Password"
          kind="password"
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          {...(ready && { onSubmitEditing: () => void signIn() })}
        />
        {refusal !== null ? (
          <View testID="login-refusal">
            <Text tone="bad">{refusal}</Text>
          </View>
        ) : null}
      </View>
    </Popup>
  )
}
