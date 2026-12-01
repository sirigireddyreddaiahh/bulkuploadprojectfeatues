/// <reference types="node" />
import test from 'node:test'
import assert from 'node:assert/strict'
import type { DemandBulkRow } from './demandBulkUtils'
import {
  applyResolvedRatesToBulkRow,
  buildRateLookupWarnings,
  demandCostLookupKey,
  isBillableCategory,
} from './demandRateUtils'

const baseRow = (overrides: Partial<DemandBulkRow>): DemandBulkRow => ({
  sourceRow: 2,
  demandType: 'Role',
  workPackageId: 'DEV2065.1.1',
  workPackageName: 'DAY25Test006',
  workPackageType: 'resource',
  type: 'team',
  resourceId: 'T002',
  resourceDisplay: 'Sr Tech Architect (T002)',
  deliveryServiceOrg: 'IN101',
  deliveryOrgDisplay: 'ICS-IN|Fiserv (IN101)',
  workItem: '',
  plannedEffort: '100',
  billingControlCategory: 'Billable',
  quantity: '',
  expenseCost: '',
  expenseRevenue: '',
  ...overrides,
})

test('BUG-03: billable Role computes SAP cost and revenue totals with no warnings', () => {
  const updated = applyResolvedRatesToBulkRow(baseRow({}), {
    costRate: { costPerHour: 6000, currency: 'INR' },
    revenueRate: { rate: 8000, currency: 'INR' },
  })
  assert.equal(updated.costPerHour, '6000')
  assert.equal(updated.expenseCost, '600000')
  assert.equal(updated.revenuePerHour, '8000')
  assert.equal(updated.expenseRevenue, '800000')
  assert.equal(updated.rateWarning, '')
})

test('BUG-03: non-billable Role sets revenue to 0 without revenue warning', () => {
  assert.equal(isBillableCategory('Non-Billable'), false)
  assert.equal(isBillableCategory('Billable'), true)
  const updated = applyResolvedRatesToBulkRow(
    baseRow({ billingControlCategory: 'Non-Billable', plannedEffort: '50' }),
    {
      costRate: { costPerHour: 2000, currency: 'INR' },
      revenueRate: null,
    },
  )
  assert.equal(updated.expenseCost, '100000')
  assert.equal(updated.expenseRevenue, '0')
  assert.equal(updated.rateWarning, '')
})

test('BUG-03: Additional Resource with missing SAP cost rate sets cost to 0 and flags explicit warning', () => {
  const updated = applyResolvedRatesToBulkRow(
    baseRow({
      demandType: 'Additional Resource',
      type: 'additional',
      resourceId: 'P001',
      plannedEffort: '',
      quantity: '3',
    }),
    {
      costRate: { costPerHour: null, currency: 'INR' },
      revenueRate: { rate: 120000, currency: 'INR' },
    },
  )
  assert.equal(updated.expenseCost, '0')
  assert.equal(updated.expenseRevenue, '360000')
  assert.match(updated.rateWarning || '', /No SAP cost rate found/i)
})

test('BUG-03: failed SAP rate lookups produce explicit warnings instead of silent zeros', () => {
  const updated = applyResolvedRatesToBulkRow(baseRow({}), {
    costLookupFailed: true,
    revenueLookupFailed: true,
  })
  assert.equal(updated.expenseCost, '0')
  assert.equal(updated.expenseRevenue, '0')
  assert.match(updated.rateWarning || '', /SAP cost rate lookup failed/i)
  assert.match(updated.rateWarning || '', /SAP revenue rate lookup failed/i)
})

test('Expense rows preserve Excel cost and revenue without SAP rate warnings', () => {
  const exp = baseRow({
    demandType: 'Expense',
    type: 'expense',
    resourceId: 'E002',
    deliveryServiceOrg: '',
    plannedEffort: '',
    expenseCost: '1500',
    expenseRevenue: '2000',
  })
  const updated = applyResolvedRatesToBulkRow(exp, { costLookupFailed: true, revenueLookupFailed: true })
  assert.equal(updated.expenseCost, '1500')
  assert.equal(updated.expenseRevenue, '2000')
  assert.equal(updated.rateWarning, undefined)
})

test('demandCostLookupKey normalizes keys and buildRateLookupWarnings formats Work Package warnings', () => {
  assert.equal(
    demandCostLookupKey({ workPackageId: ' dev2065.1.1 ', resourceId: 't002', deliveryServiceOrg: 'in101', workItem: ' z001 ' }),
    'DEV2065.1.1|T002|IN101|Z001',
  )
  const warnings = buildRateLookupWarnings({
    label: 'Server',
    deliveryOrg: 'IN101',
    type: 'additional',
    billable: true,
    costStatus: 'missing',
    revenueStatus: 'failed',
  })
  assert.equal(warnings.length, 2)
  assert.match(warnings[0], /No SAP cost rate found for Server \(IN101\)/)
  assert.match(warnings[1], /SAP revenue rate lookup failed for Server \(IN101\)/)
})
