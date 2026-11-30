import { afterEach } from 'vitest'

// Many simulation tests are synchronous and take 20-80 s each. Vitest does not give the worker's event loop a turn
// between synchronous tests, so a file of them can block it for over a minute; the worker's RPC calls then time out
// ("Timeout calling onTaskUpdate", 60 s) and `pnpm test` fails although every test passed. One turn after each test
// keeps every block down to the longest single test (the longer ones yield between seeds themselves).
afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)))
