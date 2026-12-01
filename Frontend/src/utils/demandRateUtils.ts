import type { DemandBulkRow } from './demandBulkUtils'

export type ResolvedCostRate = {
  costPerHour: number | string | null
  currency?: string
} | null

export type ResolvedRevenueRate = {
  rate: number
  currency?: string
} | null

export function isBillableCategory(billingControlCategory?: string): boolean {
  return !String(billingControlCategory || '').toLowerCase().includes('non')
}

export function demandCostLookupKey(params: {
  workPackageId: string
  resourceId: string
  deliveryServiceOrg: string
  workItem?: string
}): string {
  return [
    params.workPackageId.trim().toUpperCase(),
    params.resourceId.trim().toUpperCase(),
    params.deliveryServiceOrg.trim().toUpperCase(),
    (params.workItem || '').trim().toUpperCase(),
  ].join('|')
}

function roundMoney(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return String(Math.round(value * 100) / 100)
}

export function applyResolvedRatesToBulkRow(
  row: DemandBulkRow,
  outcome: {
    costRate?: ResolvedCostRate
    revenueRate?: ResolvedRevenueRate
    costLookupFailed?: boolean
    revenueLookupFailed?: boolean
  },
): DemandBulkRow {
  if (row.error || row.type === 'expense') {
    return row
  }

  const quantity = row.type === 'team' ? Number(row.plannedEffort) : Number(row.quantity)
  const units = Number.isFinite(quantity) && quantity > 0 ? quantity : 0
  const billable = isBillableCategory(row.billingControlCategory)
  const warnings: string[] = []

  let costPerHour: string
  let costCurrency = row.costCurrency || ''
  let expenseCost: string

  if (outcome.costLookupFailed) {
    costPerHour = '0'
    expenseCost = '0'
    warnings.push('SAP cost rate lookup failed (cost set to 0)')
  } else if (outcome.costRate && outcome.costRate.costPerHour != null && Number.isFinite(Number(outcome.costRate.costPerHour)) && Number(outcome.costRate.costPerHour) > 0) {
    const rate = Number(outcome.costRate.costPerHour)
    costPerHour = String(rate)
    costCurrency = outcome.costRate.currency || costCurrency
    expenseCost = roundMoney(rate * units)
  } else {
    costPerHour = '0'
    expenseCost = '0'
    warnings.push('No SAP cost rate found (cost set to 0)')
  }

  let revenuePerHour: string
  let revenueCurrency = row.revenueCurrency || ''
  let expenseRevenue: string

  if (row.type === 'team' && !billable) {
    revenuePerHour = '0'
    expenseRevenue = '0'
  } else if (outcome.revenueLookupFailed) {
    revenuePerHour = '0'
    expenseRevenue = '0'
    warnings.push('SAP revenue rate lookup failed (revenue set to 0)')
  } else if (outcome.revenueRate && Number.isFinite(Number(outcome.revenueRate.rate))) {
    const rate = Number(outcome.revenueRate.rate)
    revenuePerHour = String(rate)
    revenueCurrency = outcome.revenueRate.currency || revenueCurrency
    expenseRevenue = roundMoney(rate * units)
  } else {
    revenuePerHour = '0'
    expenseRevenue = '0'
    warnings.push('No SAP revenue rate found (revenue set to 0)')
  }

  return {
    ...row,
    costPerHour,
    costCurrency,
    expenseCost,
    revenuePerHour,
    revenueCurrency,
    expenseRevenue,
    rateWarning: warnings.join('; '),
  }
}

export function buildRateLookupWarnings(params: {
  label: string
  deliveryOrg?: string
  type: 'team' | 'additional' | 'expense'
  billable: boolean
  costStatus: 'found' | 'missing' | 'failed'
  revenueStatus: 'found' | 'missing' | 'failed' | 'not_applicable'
}): string[] {
  if (params.type === 'expense') return []
  const target = params.deliveryOrg ? `${params.label} (${params.deliveryOrg})` : params.label
  const warnings: string[] = []

  if (params.costStatus === 'failed') {
    warnings.push(`SAP cost rate lookup failed for ${target}; cost defaulted to 0.`)
  } else if (params.costStatus === 'missing') {
    warnings.push(`No SAP cost rate found for ${target}; cost defaulted to 0.`)
  }

  if (params.revenueStatus === 'failed') {
    warnings.push(`SAP revenue rate lookup failed for ${target}; revenue defaulted to 0.`)
  } else if (params.revenueStatus === 'missing' && (params.type === 'additional' || params.billable)) {
    warnings.push(`No SAP revenue rate found for ${target}; revenue defaulted to 0.`)
  }

  return warnings
}
