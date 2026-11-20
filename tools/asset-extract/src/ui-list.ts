/** How a piece is used when a window is built from several pieces. */
export type UiTile =
  /** Draw once at its own size. */
  | 'none'
  /** Corner of a frame: draw once, never stretch. */
  | 'corner'
  /** Stretch (or repeat) sideways to fill the width between two caps. */
  | 'stretch-x'
  /** Stretch (or repeat) downwards to fill the height between two caps. */
  | 'stretch-y'
  /** Repeat in both directions to fill the inside. */
  | 'fill'

export interface UiWanted {
  /** File name written (without .png) and the key in the manifest. */
  name: string
  /** Folder under `data\texture\유저인터페이스\`; empty for the top level. */
  folder: string
  /** The client's file name without `.bmp`. */
  file: string
  /** Which window this belongs to, for the viewer and the UI kit. */
  group: string
  role: string
  tile: UiTile
}

type Row = readonly [file: string, role: string, tile: UiTile]

const BASIC = 'basic_interface'

/** Rows for one folder; `prefix` keeps names from two folders apart (the top level has a second `btn_ok`). */
function rows(group: string, folder: string, prefix: string, list: readonly Row[]): UiWanted[] {
  return list.map(([file, role, tile]) => ({ name: prefix + file, folder, file, group, role, tile }))
}

/** A button drawn from three slices: left cap, middle (stretches) and right cap. */
function threePart(state: string): Row[] {
  return [
    [`btn_${state}_left`, `button-${state}-left`, 'none'],
    [`btn_${state}_mid`, `button-${state}-mid`, 'stretch-x'],
    [`btn_${state}_right`, `button-${state}-right`, 'none']
  ]
}

/** Gauge slices: left cap, middle (1 px wide, stretches) and right cap. */
function gauge(file: string, group: string): Row[] {
  return [
    [`${file}_left`, `${group}-left`, 'none'],
    [`${file}_mid`, `${group}-mid`, 'stretch-x'],
    [`${file}_right`, `${group}-right`, 'none']
  ]
}

const frame: Row[] = [
  ['sysbox_lu', 'frame-corner-top-left', 'corner'],
  ['sysbox_mu', 'frame-edge-top', 'stretch-x'],
  ['sysbox_ru', 'frame-corner-top-right', 'corner'],
  ['sysbox_lm', 'frame-edge-left', 'stretch-y'],
  ['sysbox_bg', 'frame-fill', 'fill'],
  ['sysbox_rm', 'frame-edge-right', 'stretch-y'],
  ['sysbox_ld', 'frame-corner-bottom-left', 'corner'],
  ['sysbox_md', 'frame-edge-bottom', 'stretch-x'],
  ['sysbox_rd', 'frame-corner-bottom-right', 'corner'],
  ['sysboxs_lu', 'small-frame-corner-top-left', 'corner'],
  ['sysboxs_ru', 'small-frame-corner-top-right', 'corner'],
  ['sysboxs_ld', 'small-frame-corner-bottom-left', 'corner'],
  ['sysboxs_rd', 'small-frame-corner-bottom-right', 'corner'],
  ['win_msgbox', 'dialog-background-with-title', 'none'],
  ['win_msgbox1', 'dialog-background-with-title-tall', 'none']
]

const windows: Row[] = [
  ['titlebar_left', 'titlebar-left', 'none'],
  ['titlebar_mid', 'titlebar-mid', 'stretch-x'],
  ['titlebar_right', 'titlebar-right', 'none'],
  ['titlebar_left2', 'titlebar-active-left', 'none'],
  ['titlebar_mid2', 'titlebar-active-mid', 'stretch-x'],
  ['titlebar_right2', 'titlebar-active-right', 'none'],
  ['titlebar_fix', 'titlebar-whole-280', 'none'],
  ['basewin_bg', 'window-background-280x120', 'none'],
  ['basewin_bg2', 'window-background-220x135', 'none'],
  ['basewin_mini', 'window-background-mini-280x34', 'none'],
  ['sys_close_a', 'titlebar-close-button', 'none'],
  ['sys_close_b', 'titlebar-close-button-over', 'none'],
  ['sys_close_c', 'titlebar-close-button-pressed', 'none'],
  ['sys_base_off', 'titlebar-button-round', 'none'],
  ['sys_base_on', 'titlebar-button-round-on', 'none'],
  ['sys_mini_off', 'titlebar-minimise-button', 'none'],
  ['sys_mini_on', 'titlebar-minimise-button-on', 'none']
]

const buttons: Row[] = [
  ...threePart('out'),
  ...threePart('over'),
  ...threePart('press'),
  ...threePart('disable'),
  ['btn_abil_off', 'plus-tab-button', 'none'],
  ['btn_abil_on', 'plus-tab-button-on', 'none'],
  ['btn_abil_dis', 'plus-tab-button-disabled', 'none'],
  ['btn_ok', 'ok-button-korean-label', 'none'],
  ['btn_ok_a', 'ok-button-korean-label-over', 'none'],
  ['btn_ok_b', 'ok-button-korean-label-pressed', 'none'],
  ['btn_close', 'close-button-korean-label', 'none'],
  ['btn_close_a', 'close-button-korean-label-over', 'none'],
  ['btn_close_b', 'close-button-korean-label-pressed', 'none'],
  ['btn_back', 'back-button-korean-label', 'none'],
  ['btn_deposit', 'deposit-button-korean-label', 'none'],
  ['btn_withdraw', 'withdraw-button-korean-label', 'none'],
  ['mesbtn_01', 'small-icon-button-search', 'none'],
  ['mesbtn_03', 'small-icon-button-help', 'none']
]

const rootButtons: Row[] = [
  ['btn_ok', 'ok-button-korean-label', 'none'],
  ['btn_ok_a', 'ok-button-korean-label-over', 'none'],
  ['btn_ok_b', 'ok-button-korean-label-pressed', 'none'],
  ['btn_ok_dis', 'ok-button-korean-label-disabled', 'none'],
  ['btn_cancel', 'cancel-button-korean-label', 'none'],
  ['btn_cancel_a', 'cancel-button-korean-label-over', 'none'],
  ['btn_cancel_b', 'cancel-button-korean-label-pressed', 'none'],
  ['btn_close', 'close-button-korean-label', 'none'],
  ['btn_close_a', 'close-button-korean-label-over', 'none'],
  ['btn_close_b', 'close-button-korean-label-pressed', 'none']
]

const tabs: Row[] = [
  ['tab_l', 'tab-left', 'none'],
  ['tab_m', 'tab-mid', 'stretch-x'],
  ['tab_r', 'tab-right', 'none'],
  ['tab_a_l', 'tab-active-left', 'none'],
  ['tab_a_m', 'tab-active-mid', 'stretch-x'],
  ['tab_a_r', 'tab-active-right', 'none'],
  // The English-labelled window buttons of the basic info window: status, equip, skill, items, job, option.
  ...['status', 'equip', 'skill', 'items', 'job', 'option'].flatMap((name): Row[] => [
    [`btn_${name}_off`, `window-tab-${name}`, 'none'],
    [`btn_${name}_on`, `window-tab-${name}-selected`, 'none'],
    [`btn_${name}_dis`, `window-tab-${name}-disabled`, 'none']
  ])
]

const scrollBars: Row[] = [
  ['scroll0up', 'scroll-arrow-up', 'none'],
  ['scroll0down', 'scroll-arrow-down', 'none'],
  ['scroll0mid', 'scroll-track', 'stretch-y'],
  ['scroll0bar_up', 'scroll-thumb-top', 'none'],
  ['scroll0bar_mid', 'scroll-thumb-mid', 'stretch-y'],
  ['scroll0bar_down', 'scroll-thumb-bottom', 'none'],
  ['scroll1left', 'hscroll-arrow-left', 'none'],
  ['scroll1right', 'hscroll-arrow-right', 'none'],
  ['scroll1mid', 'hscroll-track', 'stretch-x'],
  ['scroll1bar_left', 'hscroll-thumb-left', 'none'],
  ['scroll1bar_mid', 'hscroll-thumb-mid', 'stretch-x'],
  ['scroll1bar_right', 'hscroll-thumb-right', 'none'],
  ['checkbox_0', 'checkbox-off', 'none'],
  ['checkbox_1', 'checkbox-on', 'none'],
  ['radiobtn_off', 'radio-off', 'none'],
  ['radiobtn_on', 'radio-on', 'none'],
  ['sysbox_arr_l', 'arrow-left-small', 'none'],
  ['sysbox_arr_r', 'arrow-right-small', 'none']
]

const basicScroll: Row[] = [
  ['dialscr_up', 'dialog-scroll-up', 'none'],
  ['dialscr_down', 'dialog-scroll-down', 'none'],
  ['scrollbar', 'scrollbar-horizontal-whole', 'none'],
  ['arw_up', 'arrow-up', 'none'],
  ['arw_down', 'arrow-down', 'none'],
  ['arw_left', 'arrow-left', 'none'],
  ['arw_right', 'arrow-right', 'none'],
  ['folder_c', 'folder-closed', 'none'],
  ['folder_o', 'folder-open', 'none']
]

const gauges: Row[] = [
  ['gze_bg', 'gauge-track-whole-85', 'none'],
  ['gze_bg1', 'gauge-track-whole-135', 'none'],
  ...gauge('gze_bg', 'gauge-track'),
  ...gauge('gzeblue', 'gauge-fill-blue'),
  ...gauge('gzered', 'gauge-fill-red')
]

const statusIcons: Row[] = [
  ['ico_confusion', 'status-icon-confusion', 'none'],
  ['ico_curse', 'status-icon-curse', 'none'],
  ['ico_frozen', 'status-icon-frozen', 'none'],
  ['ico_poison', 'status-icon-poison', 'none'],
  ['ico_silence', 'status-icon-silence', 'none'],
  ['ico_stone', 'status-icon-stone', 'none'],
  ['grp_leader', 'party-leader', 'none'],
  ['grp_online', 'party-online', 'none'],
  ['grp_offline', 'party-offline', 'none'],
  ['lv_up_on', 'level-up-badge', 'none']
]

const statusWindow: Row[] = [
  ['statwin_bg', 'status-window-background-stats', 'none'],
  ['statwin1_bg', 'status-window-background-alignment', 'none'],
  ['statwin2_bg', 'status-window-background-kills', 'none'],
  ['optwin0_bg', 'option-window-background', 'none'],
  ['chatwin0_bg', 'chat-window-background', 'none']
]

const equipmentWindow: Row[] = [
  ['equipwin_bg', 'equipment-window-background-with-labels', 'none'],
  ['equipwin_bg2', 'equipment-window-background-with-accessory-slots', 'none'],
  ['equipwin_bg3', 'equipment-window-strip', 'none'],
  ['equipwin_costume', 'equipment-window-background-costume', 'none'],
  ['equipwin_special', 'equipment-window-background-special', 'none']
]

const itemWindow: Row[] = [
  ['itemwin_left', 'item-window-edge-left', 'none'],
  ['itemwin_mid', 'item-window-fill', 'fill'],
  ['itemwin_right', 'item-window-edge-right', 'none'],
  ['itemwin_mid_pink', 'item-window-fill-highlight', 'fill'],
  ['quickslot', 'quick-slot-bar', 'none'],
  ['shortitem_bg', 'shortcut-bar-nine-slots', 'none'],
  ['collection_bg', 'collection-window-background', 'none']
]

const skillTree: Row[] = [
  ['skill_up_a', 'skill-raise-button', 'none'],
  ['skill_up_b', 'skill-raise-button-over', 'none'],
  ['skill_up_c', 'skill-raise-button-pressed', 'none'],
  ['skill_upbar_left', 'skill-list-top-left', 'none'],
  ['skill_upbar_mid', 'skill-list-top-mid', 'stretch-x'],
  ['skill_upbar_right', 'skill-list-top-right', 'none'],
  ['skill_botbar_left', 'skill-list-bottom-left', 'none'],
  ['skill_botbar_mid', 'skill-list-bottom-mid', 'stretch-x'],
  ['skill_botbar_right', 'skill-list-bottom-right', 'none'],
  ['no_skill', 'empty-skill-icon', 'none'],
  ['stickon', 'page-arrow-back', 'none'],
  ['stickoff', 'page-arrow-forward', 'none']
]

/** The Korean-labelled vertical tabs of the item window (all, healing, weapon, armour, card, misc …). */
const itemTabs: Row[] = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((n): Row[] => [
  [`tab_item_0${n}`, `inventory-side-tab-${n}`, 'none']
])

const inventory: Row[] = [
  ['btn_array_out', 'sort-button-korean-label', 'none'],
  ['btn_array_over', 'sort-button-korean-label-over', 'none'],
  ['btn_array_press', 'sort-button-korean-label-pressed', 'none'],
  ['btn_search_out', 'search-button', 'none'],
  ['btn_search_over', 'search-button-over', 'none'],
  ['btn_search_press', 'search-button-pressed', 'none'],
  ['bt_sort', 'sort-icon-button', 'none'],
  ['bt_sort_over', 'sort-icon-button-over', 'none'],
  ['bt_sort_press', 'sort-icon-button-pressed', 'none'],
  ['icon_weight', 'weight-icon', 'none'],
  ['icon_num', 'item-count-icon', 'none'],
  ['item_compare_on', 'compare-icon-on', 'none'],
  ['item_compare_off', 'compare-icon-off', 'none']
]

const equipPreview: Row[] = [
  ['bg_mounting', 'character-preview-background-small', 'none'],
  ['bg_mounting2', 'character-preview-background', 'none'],
  ['chr_arrow_rotate_l_out', 'turn-left-arrow', 'none'],
  ['chr_arrow_rotate_r_out', 'turn-right-arrow', 'none']
]

const shortcut: Row[] = [
  ['btn_plus_normal', 'plus-button', 'none'],
  ['btn_plus_press', 'plus-button-pressed', 'none'],
  ['btn_plus_disable', 'plus-button-disabled', 'none'],
  ['btn_minus_normal', 'minus-button', 'none'],
  ['btn_minus_press', 'minus-button-pressed', 'none']
]

const comboBox: Row[] = [
  ['combobox_blue0', 'dropdown-background', 'none']
]

/** The 32 × 34 menu icons of the client's button column (battle, party, status, equipment …), normal and pressed. */
const menuIcons: Row[] = [
  'battle', 'party', 'status', 'equip', 'item', 'map', 'option', 'skill', 'shop', 'bank', 'quest', 'tip'
].flatMap((name): Row[] => [
  [`bt_${name}`, `menu-icon-${name}`, 'none'],
  [`bt_${name}_press`, `menu-icon-${name}-pressed`, 'none']
])

/** Every piece `pnpm assets:extract ui` looks for. A piece the client lacks goes to the gap report. */
export const uiWanted: readonly UiWanted[] = [
  ...rows('frame', '', '', [...frame, ['bg_search', 'search-box-background', 'none']]),
  ...rows('window', BASIC, '', windows),
  ...rows('button', BASIC, '', buttons),
  ...rows('button', '', 'root_', rootButtons),
  ...rows('tab', BASIC, '', tabs),
  ...rows('scroll', '', '', scrollBars),
  ...rows('scroll', BASIC, '', basicScroll),
  ...rows('gauge', BASIC, '', gauges),
  ...rows('status', BASIC, '', statusIcons),
  ...rows('status', BASIC, '', statusWindow),
  ...rows('equipment', BASIC, '', equipmentWindow),
  ...rows('item-window', BASIC, '', itemWindow),
  ...rows('skills', BASIC, '', skillTree),
  ...rows('inventory', BASIC, '', itemTabs),
  ...rows('inventory', 'inventory', 'inventory_', inventory),
  ...rows('equipment', 'equip_preview', 'equip_preview_', equipPreview),
  ...rows('shortcut', 'shortcut', 'shortcut_', shortcut),
  ...rows('frame', BASIC, '', comboBox),
  ...rows('menu-icon', 'menu_icon', 'menu_', menuIcons)
]
