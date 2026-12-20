import { createFileRoute } from '@tanstack/react-router'

import { BillingStatements } from '@/features/middle-platform/bills'

export const Route = createFileRoute('/_authenticated/billing-statements')({
  component: BillingStatements,
})
