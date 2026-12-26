import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useGame } from '../store/use-game.ts'
import { TabBar, type TabBarItem } from '../ui/TabBar.tsx'
import { useSavingAlert } from './saving-alert.ts'
import { accountUnspent } from './character/points-view.ts'

/** The five tabs, in order; `key` is the route file's name in `app/(tabs)/`. Icons are the client's menu icons. */
const ITEMS: TabBarItem[] = [
  { key: 'fight', label: 'Fight', icon: 'battle' },
  { key: 'party', label: 'Party', icon: 'party' },
  { key: 'character', label: 'Character', icon: 'status' },
  { key: 'storage', label: 'Storage', icon: 'item' },
  { key: 'more', label: 'More', icon: 'option' }
]

/** The part of the navigator's props the bar uses. */
interface Props {
  state: { index: number; routes: { key: string; name: string }[] }
  /** Takes a route's `key`, not its name. */
  navigateToTab(routeKey: string): void
}

/** The bottom bar of the shell: the kit's tab bar, in the look of the Fight screen, above the phone's gesture area. */
export function ShellTabBar({ state, navigateToTab }: Props) {
  const insets = useSafeAreaInsets()
  const unspent = useGame((store) => accountUnspent(store.state))
  const alert = useSavingAlert()
  const items = ITEMS.map((item) => {
    if (item.key === 'character') return { ...item, badge: unspent, badgeTone: 'warn' as const }
    return item.key === 'more' ? { ...item, alert } : item
  })
  const active = state.routes[state.index]?.name ?? 'fight'
  const select = (name: string): void => {
    const route = state.routes.find((one) => one.name === name)
    if (route !== undefined) navigateToTab(route.key)
  }
  return <TabBar items={items} activeKey={active} onSelect={select} variant="a" bottomInset={insets.bottom} />
}
