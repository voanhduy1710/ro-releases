import { Redirect } from 'expo-router'

/** The app opens on the Fight tab. */
export default function Start() {
  return <Redirect href="/fight" />
}
