import { useState } from 'react'
import { colors } from '../../ui/theme.ts'
import { Pressable, View } from 'react-native'
import type { OnlineSave } from '../../online/online-save.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'

export type LoginMode = 'signIn' | 'signUp'

/** The server's own minimum (Supabase Auth's default); a shorter one is said here before any request. */
export const MIN_PASSWORD = 6

interface Props {
  /** Which form is open; null: closed. */
  mode: LoginMode | null
  online: OnlineSave
  onClose: () => void
  /** Switches between "Sign in" and "Create an account" without closing. */
  onMode: (mode: LoginMode) => void
}

/**
 * Sign in to the online save, or make an account, with email and password. A refusal stays in the dialog in plain
 * words; the game keeps running whatever happens here. No password reset in the app (the owner's dashboard).
 */
export function LoginDialog({ mode, online, onClose, onMode }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [keep, setKeep] = useState(true)
  const signUp = mode === 'signUp'

  const close = (): void => {
    setPassword('')
    setRepeat('')
    setRefusal(null)
    setInfo(null)
    onClose()
  }
  const switchTo = (next: LoginMode): void => {
    setRefusal(null)
    setInfo(null)
    setRepeat('')
    onMode(next)
  }
  const submit = async (): Promise<void> => {
    setRefusal(null)
    setInfo(null)
    if (signUp) {
      if (password.length < MIN_PASSWORD) return setRefusal(`The password needs at least ${MIN_PASSWORD} characters.`)
      if (password !== repeat) return setRefusal('The two passwords are not the same.')
    }
    setBusy(true)
    const result = signUp ? await online.signUp(email, password, keep) : await online.signIn(email, password, keep)
    setBusy(false)
    if (!result.ok) return setRefusal(result.message)
    if ('confirmEmail' in result && result.confirmEmail === true) {
      setPassword('')
      setRepeat('')
      setInfo('Account made. Open the link in the email the server sent you, then sign in.')
      onMode('signIn')
      return
    }
    close()
  }
  const ready = email.trim().length > 0 && password.length > 0 && (!signUp || repeat.length > 0) && !busy
  const action = signUp ? 'Create account' : 'login'

  return (
    <Popup
      visible={mode !== null}
      variant="b"
      title={signUp ? 'LogOn · Create account' : 'LogOn'}
      onRequestClose={() => { if (!busy) close() }}
      buttons={[
        { label: 'exit', onPress: close, disabled: busy },
        { label: busy ? (signUp ? 'Creating…' : 'Signing in…') : action, onPress: () => void submit(), disabled: !ready }
      ]}
    >
      <View style={{ gap: 8 }}>
        <Text kind="small" tone="muted">
          {signUp
            ? 'Your save is kept online under this email; only you can see it. Use the same email and password on the phone and the exe.'
            : 'The same email and password on the phone and the exe share one save.'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text kind="heading" style={{ width: 72, color: colors.loginLabel }}>ID (email)</Text>
          <View style={{ flex: 1 }}><TextField testID="login-email" accessibilityLabel="Email" kind="email" value={email} onChangeText={setEmail} placeholder="Email" /></View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text kind="heading" style={{ width: 72, color: colors.loginLabel }}>Password</Text>
          <View style={{ flex: 1 }}>
        <TextField
          testID="login-password"
          accessibilityLabel="Password"
          kind="password"
          value={password}
          onChangeText={setPassword}
          placeholder={signUp ? `Password (at least ${MIN_PASSWORD} characters)` : 'Password'}
          {...(!signUp && ready && { onSubmitEditing: () => void submit() })}
        />
          </View>
        </View>
        <Pressable accessibilityRole="checkbox" accessibilityLabel="Keep signed in" accessibilityState={{ checked: keep, disabled: busy }} aria-checked={keep} disabled={busy} onPress={() => setKeep(!keep)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 }}>
          <View style={{ width: 16, height: 16, borderWidth: 1, borderColor: colors.loginBoxBorder, borderRadius: 1, backgroundColor: colors.loginBoxBg, alignItems: 'center', justifyContent: 'center' }}><Text kind="small">{keep ? '✓' : ''}</Text></View>
          <Text kind="small">keep · stay signed in on this device</Text>
        </Pressable>
        {signUp ? (
          <TextField
            testID="login-repeat"
            accessibilityLabel="Password again"
            kind="password"
            value={repeat}
            onChangeText={setRepeat}
            placeholder="Password again"
            {...(ready && { onSubmitEditing: () => void submit() })}
          />
        ) : null}
        {refusal !== null ? (
          <View testID="login-refusal">
            <Text tone="bad">{refusal}</Text>
          </View>
        ) : null}
        {info !== null ? (
          <View testID="login-info">
            <Text tone="good">{info}</Text>
          </View>
        ) : null}
        <Button
          variant="b"
          label={signUp ? 'Have an account? Sign in' : 'No account yet? Create one'}
          onPress={() => switchTo(signUp ? 'signIn' : 'signUp')}
          disabled={busy}
          testID="login-switch"
        />
      </View>
    </Popup>
  )
}
