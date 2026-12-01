/// <reference types="node" />
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDemandBulkRows, resolveMasterOption, type DemandBulkMasterOptions, type DemandBulkWorkPackage } from './demandBulkUtils'

const masterOptions: DemandBulkMasterOptions = {
  teamRoles: [
    { code: 'T001', name: 'Resource-Time' },
    { code: 'T002', name: 'Sr Tech Architect' },
    { code: 'T003', name: 'Technical Architect' },
  ],
  additionalResourceTypes: [
    { code: 'P001', name: 'Server' },
    { code: 'U005', name: 'License' },
  ],
  expenseTypes: [
    { code: 'E001', name: 'Accommodation' },
    { code: 'E002', name: 'Airfare' },
  ],
  orgIds: [
    { code: 'IN101', name: 'ICS-IN|Fiserv' },
    { code: 'IN103', name: 'ICS-IN|Healthcare' },
  ],
}

const workPackages: DemandBulkWorkPackage[] = [
  { id: 'DEV2065.1.1', name: 'DAY25Test006', type: 'R' },
]

const header = [
  'Demand Type *',
  'Resource/Service/Expense Type *',
  'Delivery Organization *',
  'Work Item',
  'Effort (Planned)',
  'Billing Control Category *',
  'Quantity *',
  'Cost',
  'Revenue',
  'Work Package ID *',
  'Skills',
  'Unit of Measure',
]

test('resolveMasterOption maps display names, SAP codes, and Name - Code strings to SAP codes', () => {
  assert.deepEqual(resolveMasterOption('Resource-Time', masterOptions.teamRoles), {
    code: 'T001',
    display: 'Resource-Time (T001)',
    matched: true,
  })
  assert.deepEqual(resolveMasterOption('T002', masterOptions.teamRoles), {
    code: 'T002',
    display: 'Sr Tech Architect (T002)',
    matched: true,
  })
  assert.deepEqual(resolveMasterOption('ICS-IN|Fiserv - IN101', masterOptions.orgIds), {
    code: 'IN101',
    display: 'ICS-IN|Fiserv (IN101)',
    matched: true,
  })
  assert.equal(resolveMasterOption('Invalid Org Name', masterOptions.orgIds).matched, false)
})

test('BUG-01 & BUG-02: Role and Expense rows with blank Quantity and Display Names pass validation and resolve to SAP codes', () => {
  const { rows } = parseDemandBulkRows(
    [
      header,
      ['Role', 'Resource-Time', 'ICS-IN|Fiserv', '', '20', 'Billable', '', '', '', 'DEV2065.1.1', 'Java', ''],
      ['Additional Resource', 'Server', 'ICS-IN|Healthcare', '', '', 'Billable', '2', '', '', 'DEV2065.1.1', '', 'AU'],
      ['Expense', 'Airfare', '', '', '', 'Billable', '', '1000', '0', 'DEV2065.1.1', '', ''],
    ],
    workPackages,
    masterOptions,
  )

  assert.equal(rows.length, 3)
  assert.equal(rows[0].error, undefined)
  assert.equal(rows[0].resourceId, 'T001')
  assert.equal(rows[0].deliveryServiceOrg, 'IN101')
  assert.equal(rows[0].skills, 'Java')

  assert.equal(rows[1].error, undefined)
  assert.equal(rows[1].resourceId, 'P001')
  assert.equal(rows[1].deliveryServiceOrg, 'IN103')
  assert.equal(rows[1].unitOfMeasure, 'AU')

  assert.equal(rows[2].error, undefined)
  assert.equal(rows[2].resourceId, 'E002')
  assert.equal(rows[2].deliveryServiceOrg, '')
})

test('rejects unknown Display Names / Delivery Orgs in Preview before SAP batch call', () => {
  const { rows } = parseDemandBulkRows(
    [
      header,
      ['Role', 'NonExistentRole', 'IN101', '', '10', 'Billable', '', '', '', 'DEV2065.1.1'],
      ['Role', 'T001', 'FakeOrgName', '', '10', 'Billable', '', '', '', 'DEV2065.1.1'],
      ['Additional Resource', 'P001', 'IN101', '', '', 'Billable', '', '', '', 'DEV2065.1.1'],
      ['Expense', 'Airfare', '', '', '', 'Billable', '', '500', '0', 'DEV2065.1.1'],
      ['Expense', 'E002', '', '', '', 'Billable', '', '750', '0', 'DEV2065.1.1'],
    ],
    workPackages,
    masterOptions,
  )

  assert.match(rows[0].error || '', /Unknown Role/)
  assert.match(rows[1].error || '', /Unknown Delivery Organization/)
  assert.match(rows[2].error || '', /Quantity must be greater than zero/)
  assert.equal(rows[3].error, undefined)
  assert.match(rows[4].error || '', /Duplicate Expense "E002"/)
})
