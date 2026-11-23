import { AwaySummary } from '../screens/away/AwaySummary.tsx'

/**
 * "While you were away", mounted once by the root layout. Since stage 4 Task 7 it is the away summary screen
 * (`screens/away/AwaySummary.tsx`): progress while time away is made up, then what each party did.
 */
export function AwayDialog() {
  return <AwaySummary />
}
