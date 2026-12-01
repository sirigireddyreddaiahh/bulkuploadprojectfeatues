export type DemandMasterOption = { code: string; name: string }

export type DemandBulkMasterOptions = {
  teamRoles?: DemandMasterOption[]
  additionalResourceTypes?: DemandMasterOption[]
  expenseTypes?: DemandMasterOption[]
  orgIds?: DemandMasterOption[]
}

export type DemandBulkWorkPackage = {
  id: string
  name: string
  type: string
}

export type DemandBulkRow = {
  sourceRow: number
  demandType: string
  workPackageId: string
  workPackageName: string
  workPackageType: string
  type: 'team' | 'additional' | 'expense'
  resourceId: string
  resourceDisplay?: string
  deliveryServiceOrg: string
  deliveryOrgDisplay?: string
  workItem: string
  plannedEffort: string
  billingControlCategory: string
  quantity: string
  expenseCost: string
  expenseRevenue: string
  costPerHour?: string
  costCurrency?: string
  revenuePerHour?: string
  revenueCurrency?: string
  rateWarning?: string
  skills?: string
  unitOfMeasure?: string
  status?: string
  reason?: string
  error?: string
}

const normalizeKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

export function resolveMasterOption(
  rawValue: string,
  options?: DemandMasterOption[],
): { code: string; display: string; matched: boolean } {
  const trimmed = rawValue.trim()
  if (!trimmed) return { code: '', display: '', matched: false }
  if (!options?.length) return { code: trimmed, display: trimmed, matched: true }

  const normalized = normalizeKey(trimmed)
  const trailingCode = trimmed.includes(' - ') ? normalizeKey(trimmed.split(' - ').at(-1) || '') : ''
  const leadingName = trimmed.includes(' - ') ? normalizeKey(trimmed.slice(0, trimmed.lastIndexOf(' - '))) : ''

  const match = options.find((option) => {
    const code = normalizeKey(option.code || '')
    const name = normalizeKey(option.name || '')
    return (
      (code && (code === normalized || (trailingCode && code === trailingCode))) ||
      (name && (name === normalized || (leadingName && name === leadingName)))
    )
  })

  if (!match) return { code: trimmed, display: trimmed, matched: false }

  const cleanCode = match.code.trim()
  const cleanName = match.name.trim()
  const display = cleanName && cleanCode && normalizeKey(cleanName) !== normalizeKey(cleanCode)
    ? `${cleanName} (${cleanCode})`
    : cleanCode || cleanName
  return { code: cleanCode, display, matched: true }
}

export function parseDemandBulkRows(
  values: Array<Array<string | number | Date>>,
  workPackages: DemandBulkWorkPackage[],
  masterOptions?: DemandBulkMasterOptions | null,
): { rows: DemandBulkRow[]; hasResults: boolean } {
  const headers = (values[0] || []).map((value) =>
    String(value).trim().toLowerCase().replace(/\s*\*\s*$/, ''),
  )
  const column = (...labels: string[]) => {
    for (const label of labels) {
      const idx = headers.indexOf(label.toLowerCase())
      if (idx >= 0) return idx
    }
    return -1
  }
  const value = (source: Array<string | number | Date>, ...labels: string[]) => {
    const index = column(...labels)
    return index < 0 ? '' : String(source[index] ?? '').trim()
  }

  const hasResults = column('status') >= 0
  const seenExpenseKeys = new Map<string, number>()

  const rows = values
    .slice(1)
    .map((source, index) => ({ source, sourceRow: index + 2 }))
    .filter(({ source }) =>
      source.some((cell, cellIndex) => cellIndex > 0 && cellIndex < 10 && String(cell).trim()),
    )
    .map(({ source, sourceRow }) => {
      const rawDemandType = value(source, 'Demand Type')
      const demandType = rawDemandType.toLowerCase()
      const validDemandType = ['role', 'additional resource', 'expense'].includes(demandType)
      const type: DemandBulkRow['type'] =
        demandType === 'role'
          ? 'team'
          : demandType === 'additional resource'
            ? 'additional'
            : 'expense'

      const workPackageId = value(source, 'Work Package ID')
      const workPackage = workPackages.find(
        (item) => item.id.trim().toUpperCase() === workPackageId.trim().toUpperCase(),
      )

      const rawResource = value(source, 'Resource/Service/Expense Type')
      const rawDeliveryOrg = value(source, 'Delivery Organization')
      const resourceCatalog =
        type === 'team'
          ? masterOptions?.teamRoles
          : type === 'additional'
            ? masterOptions?.additionalResourceTypes
            : masterOptions?.expenseTypes

      const resolvedResource = validDemandType
        ? resolveMasterOption(rawResource, resourceCatalog)
        : { code: rawResource, display: rawResource, matched: false }
      const resolvedOrg =
        type === 'expense'
          ? { code: '', display: '', matched: true }
          : resolveMasterOption(rawDeliveryOrg, masterOptions?.orgIds)

      const rawBilling = value(source, 'Billing Control Category')
      const billingNorm = rawBilling.toLowerCase().replace(/[\s_-]+/g, '')
      const billingValid =
        billingNorm === 'billable' ||
        billingNorm === 'nonbillable' ||
        billingNorm === 'nonbill'
      const normalizedBilling = billingNorm.startsWith('non')
        ? 'Non-Billable'
        : billingNorm === 'billable'
          ? 'Billable'
          : rawBilling

      const row: DemandBulkRow = {
        sourceRow,
        demandType: rawDemandType,
        workPackageId,
        workPackageName: workPackage?.name || '',
        workPackageType: workPackage?.type || '',
        type,
        resourceId: resolvedResource.code,
        resourceDisplay: resolvedResource.display || rawResource,
        deliveryServiceOrg: resolvedOrg.code,
        deliveryOrgDisplay: resolvedOrg.display || rawDeliveryOrg,
        workItem: value(source, 'Work Item'),
        plannedEffort: value(source, 'Effort (Planned)'),
        billingControlCategory: normalizedBilling,
        quantity: value(source, 'Quantity'),
        expenseCost: value(source, 'Cost'),
        expenseRevenue: value(source, 'Revenue'),
        skills: value(source, 'Skills'),
        unitOfMeasure: value(source, 'Unit of Measure', 'UOM', 'UoM'),
        status: hasResults ? value(source, 'Status') : '',
        reason: hasResults ? value(source, 'Reason') : '',
      }

      const quantity = Number(row.quantity)
      const plannedEffort = Number(row.plannedEffort)
      const hasResourceCatalog = Boolean(resourceCatalog?.length)
      const hasOrgCatalog = Boolean(masterOptions?.orgIds?.length)

      if (!workPackageId) {
        row.error = 'Work Package ID is required.'
      } else if (!workPackage) {
        row.error = `Work Package ID ${workPackageId} does not belong to this project.`
      } else if (!validDemandType) {
        row.error = 'Select Role, Additional Resource, or Expense.'
      } else if (!rawResource) {
        row.error = 'Resource/Service/Expense Type is required.'
      } else if (hasResourceCatalog && !resolvedResource.matched) {
        row.error = `Unknown ${rawDemandType} "${rawResource}". Use a valid SAP code or name.`
      } else if (!rawBilling) {
        row.error = 'Billing Control Category is required.'
      } else if (!billingValid) {
        row.error = `Billing Control Category "${rawBilling}" must be Billable or Non-Billable.`
      } else if (type === 'team' && (!row.plannedEffort || !Number.isFinite(plannedEffort) || plannedEffort <= 0)) {
        row.error = 'Effort (Planned) must be greater than zero for a Role.'
      } else if (type === 'additional' && (!row.quantity || !Number.isFinite(quantity) || quantity <= 0)) {
        row.error = 'Quantity must be greater than zero for an Additional Resource.'
      } else if ((type === 'team' || type === 'additional') && !rawDeliveryOrg) {
        row.error = 'Delivery Organization is required for this demand type.'
      } else if ((type === 'team' || type === 'additional') && hasOrgCatalog && !resolvedOrg.matched) {
        row.error = `Unknown Delivery Organization "${rawDeliveryOrg}". Use a valid SAP org code or name.`
      } else if (
        type === 'expense' &&
        ((row.expenseCost && (!Number.isFinite(Number(row.expenseCost)) || Number(row.expenseCost) < 0)) ||
          (row.expenseRevenue && (!Number.isFinite(Number(row.expenseRevenue)) || Number(row.expenseRevenue) < 0)))
      ) {
        row.error = 'Optional expense Cost and Revenue values must be zero or greater.'
      } else if (type === 'expense') {
        const expKey = `${workPackageId.toUpperCase()}|${row.resourceId.toUpperCase()}`
        const firstRow = seenExpenseKeys.get(expKey)
        if (firstRow) {
          row.error = `Duplicate Expense "${row.resourceId}" for ${workPackageId} (already on row ${firstRow}).`
        } else {
          seenExpenseKeys.set(expKey, sourceRow)
        }
      }

      return row
    })

  return { rows, hasResults }
}
