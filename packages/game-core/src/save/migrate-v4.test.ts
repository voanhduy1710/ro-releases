import { expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { unpackText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'

/**
 * Real version 4 saves, written by the code of release 0.2.2 (tag v0.2.2) on 2026-12-25: a Knight farming on
 * pay_dun00, alone after 1 minute (seed 1), and with a Lif after 10 minutes (seed 1), when its rates are measured.
 */
const VERSION_4_SAVES = {
  alone:
    'H4sIAAAAAAAAA41V227jNhD9Fz0bBknd/ZYFUmSRBhusC/RhsShoiZZZU6JKUbHTIP/eM5TlS/eCjYGAM+QMZ3jOHL1FL8oN2nbRKllElbHV/mmIVhnD3yJyXbP20qtoxRdRp47+Y43Nt6jaSScrr1y0Eouol86/TiutKhxO3hfRoLzXXROOq2P/ecpCSWtnb0y1GZto5d2oECaryo6dp6h/VYesODEY65GH44LBWycbhL5hKas9pUdUuDdcpXn4X0crWi4i7VX7ERYXDC04tdUdopG0ko56+fIV4VpcgsRVkIh/FhRfguLrm3gW/yDoHWFjR2+s6jvn7IHcPE/ZVzQ+ertWxnweDXXyBa5eUdvUn5et+uRqIHW6/AzABMelaSyBFI5j/UjrRnWIg/UkjYK9kxoWPd8rbMK1ssbCxZH2b7uhuE43O4+zGzmo39WLMkSIsHuyYli0eX/so1XOwRzsBSNJCDBwJhQ2eCRO4ZGNnqJeNLAVWGgCGbfX6jg5zLifiqDoZ4t9wrzAkWGvjZk9ojw5wgU8AXQUpP4Zdd+qiTnStdTRBKajZh5kdwKKHk86pxVselrZtjZadaMxeBs0EJcp3YAVL+luFDMOgVs4vBm1qZ+NxLQEAlJBhNRcUMAmGDOMJ1gcQXHYqRC416GYQZntQ/9BGXvAZq9cFcqPGQF+e5S4dUWxlHFQaU5NTf5a6vI7qQcAcpWMmPydZOtvk4kfJsODOIVJrQBo4DHpA9Ud9ZzuCg49zSs8M3WxvKVuq9rNRHmiNRJ56RrlnyTAQY7Xv+qxYwwHvT2gCnJBx8AkW0kfJO3mFOZFg37QlHO9W+IGVIouhrrdd0F8lLvzJIJECqLW7J1pctC9WnunJPoDcUGPR7l1ctIwGoxq3ziEEMMiB6ULnbZKDqPD4IfcNCWy7Y0iQ7CYlVC3wKJn5R7sGGYU+piCELxcsiwXguVZViYxWMkZx0bC8mVW5ozBF8c8oznkLMaLcpEsWcGzEr+kFAKCxBFNnE6WZZGmIi6YwC/Pw06BnXyZi7RMsxyl5EnGM2r92F+VM8kMzT3uFkWOsgqcLfM4pakM4iGyRJTLhPEkhbdI0qB5g6oveeAgaT87wjdA+t2lc3gCMmuoHGnoMkczKUerSJoKVkwYTM/oxu7TSIN4Xv953gtZ6IV5EhckMt7p/uYeDHFXD3dbwDtDTgg2ZBB3q9F/mK1Jm0g1t9IMQJqEJNAJ7zQ1NgvTqelLt1dtYhkUfOzAnyAjbqYEtJpWcfj8wu6lrv+wVx9kavuGnGPnrDGqfjwrYuBMOnMkmykBek0UiEn0umpnQ8OnnPcvugbPpw9r4GX92//f7leePHz4qe84RlQCMoFgJ+ZTqvAJ3NjhpKjv/wHrhw0JfwgAAA==',
  withHomunculus:
    'H4sIAAAAAAAAA41W227bRhD9Fz4bwl64y6XeEiCBgyRIEBXoQxAUa3Ilsaa47JKUnRr5954ZipbUukH8YO1trufMDJ+yY0hDE7tsnd9kVRur+49DtraC/m6y1O02ox9DtpY3WRcex3c1bp+yau+Tr8aQsrW6yXqfxu/zqgkVHuc/brIhjGPT7fh5eOy/zFpIaZ3i1TbcTbtsPaYpQMxXVZy6kaT+Dh204sXQxhF6JAwMY0x+B9EnLH11z+qNKEjXTWakzNaafhW7Y2TOnluBc/wWat4XCgK4L0WJPQIvpcjWhn41LkosNDTQhXbQSE8NRAo6MTiR8JRjZfsNtON/na1peZM1Yzi8w04qAWMpbJsOHsO/yifK39dvEG9gYBFSF0JK/0wI7i1C+tKStAj7RaEfEJs6AjbUr1KKD3QsCyO+IdnTGDehbb9MLUXyFUd9oFQ/QWj0h/Ap1aDHyfgz6DMFzkFjCXbgOdbvab0LHeSw++jbgP3eN9gRZN+xJwSq2EYcUR7/jHck1zW7/Yi3d34IH8IxtMRCvj3tNHZ0+eax54ALx7e8NYUsiByenccCug3e+10zCx4bUEph0RC34EAdHueDdrqf/SDpzxH3RDWHJ8N907bLCZGCD9iAzIEeCYW/pqY/hJmwPh0oqBnPRPHc+u6EFeXPp9QE7Cm7/nCI2bqb2hbpQQS6NGSBQivJNpyZBqYXHt9NTVt/bj2qlHlPDhFYi0MMD28WJE/IJELjYR9Y8L5hZ4bQbm/716GND7jsQ6rYfS0I8+unRK8LlhkhwaZFNQX5a6rLF1QPAORCGZH5BWWb/ypT/6sMCUkBDaICoExlakvkd9ZTGvbxMHXV1E6M4EnyQ7M9c3fetDPdwCe0LfxqrAghq+wMkANrDv7xdjnDenM6vmagLBcKKqIyc5DPmISaVkxDTb1r5qGl6HDdHHxFLZU75H7qdtxqqQEuHFwQfyYo/D3G9kgE2/p2CDDdNkfERZ117t63rOjVyC2eezx6Q38fQr8ZY9+TaNbFtzHWSCe1OGSwmXscUriUO2fzstwP4XA3twlqBcj86NMujB89sgId3/+op04IPBzjA2CjIwwchBwrP/LsuXqFHtMgVwj/GaYtFROmCRlGHG86HhJLKFRFVIvL6VJXD00fNmMKHpmlSIfw3m+TXzJyh/mxSxChkswSJhJHegh+mBKa5Zym0yQc/KFvA51Iq5QB7AzE55Bu48TNDVAZxnJllVAmz6UqihJNSgqJC1OWK2G0znFoRWHQr6XQNJcgUWrjBKZVkSupoVuKwgJS51a51qLU2mlVGrKKG8wfpVbSFdJKocrc5apQFP9jf+HO3J+pYSKIXOZ6JZwy2irwDra56ypXlm5lZZlbY7Qpc02onwsFvfVfGmXhnFo5g9+ysLkmu+f3G07S2XqcOIdLxurgxz32YkXGrJV5aYRFRnhGDaE+G8MBjf/nAy4Vkr48YVZsMJVo5q0KpQutnLXGYfAaNFHCn8yhL0zdp4mq5Hn9+/Mda2E3ZZHTrBhT01/ZQVV39fBqC2otdCP27GhDjaaaxtfLbh4klIRTEVLXZypzN7nGhRIBV41CDpyVLscIYGDEyokS0KocsAsjuPFeA7PoEiuhQKeyMA6Bg1+W5tJ5UjErxUrL0ikN4uUGdqTCl8zMS7FS0jprrHXOgHFWod/NzIRUITW4XNjCSC01CxEzX9B3gvCM3QVoWPL3w9ShEnmCpaviwucCb5H+AtZ739S/xcsHhORVrU9dim0b6vfnbui7ah8ZoJPAm2NToyfMH4vMzPrtgjW+shR9Mv0KRfhjliJDcrXLbSHg46lLzI33ApgLm1c1oJVyJHeuAYtilICfStsV1qDjEsh3cTjN/R//AKZNW16dCwAA'
}

it.each(Object.entries(VERSION_4_SAVES))('a save of release 0.2.2 loads as the current version and loses nothing: %s', (name, text) => {
  const unpacked = unpackText(text)
  if ('error' in unpacked) throw new Error(unpacked.detail)
  const old = JSON.parse(unpacked.text)
  expect(old.version).toBe(4)
  expect(old.parties.p1.background?.rates?.homunculusSample?.c1 !== undefined).toBe(name === 'withHomunculus')
  const loaded = parseSave(text)
  if ('error' in loaded) throw new Error(loaded.detail)
  expect(loaded).toEqual({ state: { ...old, version: CURRENT_SAVE_VERSION } })
  expect(parseSave(serializeSave(loaded.state))).toEqual(loaded)
  expect(advance(loaded.state, loadTestData(), 60_000, [], { collectEvents: false }).state.clockMs).toBe(old.clockMs + 60_000)
})
