import { useRouter, useSegments } from 'expo-router'

/**
 * Opens a page of the tab shell from anywhere. A page over the tabs must not `push` or `replace` to one: that puts a
 * second set of all five tabs on the stack, which stays and keeps drawing. `dismissTo` goes back to the tabs that are
 * there, or takes this page's place when there are none. With a tab in front it does nothing, so there it is a `push`,
 * which only changes the tab.
 */
export function useOpenTab(): (route: string) => void {
  const router = useRouter()
  const inTabs = useSegments()[0] === '(tabs)'
  return (route) => (inTabs ? router.push(route) : router.dismissTo(route))
}
