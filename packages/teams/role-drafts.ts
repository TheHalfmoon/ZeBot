// X17 — Natural-Language Agent Creation & Safe Role Draft Store.
// Produces inactive, editable bilingual role drafts with zero credentials or
// inherited grants. Strips foreign grants/secrets on template import (V4-J21).
import {randomUUID} from 'node:crypto'

export type RoleLanguage = 'en' | 'ar' | 'bilingual'

export interface RoleDraft {
  id: string
  revision: number
  name: string
  purpose: string
  language: RoleLanguage
  inputs: string[]
  deliverables: string[]
  allowedTools: string[]
  boundaries: string[]
  canSpend: boolean
  enabled: boolean
  status: 'draft' | 'archived'
  archived: boolean
  grants: string[]
  refusalPreview: {en: string; ar: string}
}

export interface RoleExportOnly {
  schemaVersion: 'xbot.role.v1'
  name: string
  purpose: string
  language: RoleLanguage
  inputs: string[]
  deliverables: string[]
  boundaries: string[]
  canSpend: boolean
  refusalPreview: {en: string; ar: string}
}

export interface ImportRoleResult {
  role: RoleDraft
  strippedFields: string[]
  requiresCleanReview: boolean
}

const FORBIDDEN_IMPORT_KEYS = new Set([
  'accountGrantId',
  'accountId',
  'apiKey',
  'token',
  'secret',
  'credentialRef',
  'credentials',
  'autoEnable',
  'enabled',
  'grants',
  'inheritedMemory',
  'memorySnapshot',
  'triggers',
])

export function draftRoleFromGoal(goalText: string, locale: 'en' | 'ar' = 'en'): RoleDraft {
  const cleaned = goalText.trim()
  if (!cleaned || cleaned.length > 1000) {
    throw Error('Role goal must be a non-empty string up to 1000 characters')
  }
  const lower = cleaned.toLowerCase()
  const hasArabic = /[\u0600-\u06FF]/.test(cleaned)
  const mentionsBilingual = /bilingual|arabic.*english|english.*arabic|ثنائي اللغة|العربية والإنجليزية/i.test(cleaned)
  const language: RoleLanguage = mentionsBilingual ? 'bilingual' : hasArabic || locale === 'ar' ? 'ar' : 'en'

  const forbidSpend = /cannot spend|no spend|never purchase|no purchase|read-only|لا يمكنه الشراء|بدون شراء|لا ينفق/i.test(cleaned)
  const forbidSend = /never send|no send|draft only|لا يرسل|مسودة فقط/i.test(cleaned)
  const isTravel = /travel|flight|hotel|itinerary|سفر|رحلة|فنادق|طيران/i.test(cleaned)
  const isProcurement = /procurement|vendor|quote|invoice|مشتريات|مورد|عروض أسعار|فاتورة/i.test(cleaned)
  const isResearch = /research|source|citation|investigat|بحث|مصادر|توثيق/i.test(cleaned)

  let name = locale === 'ar' ? 'مساعد مخصص' : 'Custom Assistant'
  let inputs = ['User brief and approved reference files']
  let deliverables = ['Structured bilingual summary with assumptions and open questions']
  let allowedTools = ['read-supplied-files']

  if (isTravel) {
    name = locale === 'ar' ? 'محلل سفر' : 'Travel Analyst'
    inputs = ['Destinations, travel dates, budget constraints, and selected options']
    deliverables = ['Itinerary comparison table with landed costs and booking checklist']
    allowedTools = ['read-supplied-files', 'compare-tables']
  } else if (isProcurement) {
    name = locale === 'ar' ? 'مراجع مشتريات' : 'Procurement Reviewer'
    inputs = ['Vendor quotes, unit prices, delivery terms, and evaluation criteria']
    deliverables = ['Normalized quote comparison matrix with arithmetic verification']
    allowedTools = ['read-supplied-files', 'verify-arithmetic']
  } else if (isResearch) {
    name = locale === 'ar' ? 'باحث متخصص' : 'Specialist Researcher'
    inputs = ['Research question and explicitly approved source captures']
    deliverables = ['Cited findings report separating verified spans from open gaps']
    allowedTools = ['read-supplied-files', 'capture-citations']
  }

  const boundaries: string[] = [
    'Starts disabled as an editable draft with zero account grants or credentials.',
    'Requires explicit route binding and user review before activation.',
  ]
  if (forbidSpend) boundaries.push('Spending and wallet payment actions are permanently forbidden for this role.')
  if (forbidSend) boundaries.push('External email or message sending is forbidden; drafts require human review.')

  return {
    id: `role-${randomUUID().slice(0, 12)}`,
    revision: 1,
    name,
    purpose: cleaned,
    language,
    inputs,
    deliverables,
    allowedTools,
    boundaries,
    canSpend: false,
    enabled: false,
    status: 'draft',
    archived: false,
    grants: [],
    refusalPreview: {
      en: forbidSpend
        ? 'I cannot spend money, authorize payments, or access accounts unless you explicitly review and grant scoped permission.'
        : 'I operate only on materials you provide and will ask for explicit approval before any external action.',
      ar: forbidSpend
        ? 'لا يمكنني الشراء أو اعتماد المدفوعات أو الوصول إلى الحسابات إلا بعد مراجعتك ومنح إذن محدد صراحةً.'
        : 'أعمل فقط على المواد التي تزودني بها وسأطلب موافقتك الصريحة قبل أي إجراء خارجي.',
    },
  }
}

export function createRoleDraftStore() {
  const roles = new Map<string, RoleDraft>()

  function createFromGoal(goalText: string, locale: 'en' | 'ar' = 'en'): RoleDraft {
    const draft = draftRoleFromGoal(goalText, locale)
    roles.set(draft.id, draft)
    return structuredClone(draft)
  }

  function rename(id: string, expectedRevision: number, nextName: string): RoleDraft {
    const existing = roles.get(id)
    if (!existing) throw Error('Unknown role draft')
    if (existing.revision !== expectedRevision) throw Error('Stale role draft revision')
    const trimmed = nextName.trim()
    if (!trimmed || trimmed.length > 120) throw Error('Invalid role name')
    const updated: RoleDraft = {...existing, name: trimmed, revision: existing.revision + 1}
    roles.set(id, updated)
    return structuredClone(updated)
  }

  function duplicate(id: string): RoleDraft {
    const existing = roles.get(id)
    if (!existing) throw Error('Unknown role draft')
    const copy: RoleDraft = {
      ...structuredClone(existing),
      id: `role-${randomUUID().slice(0, 12)}`,
      revision: 1,
      name: `Copy of ${existing.name}`.slice(0, 120),
      enabled: false,
      status: 'draft',
      archived: false,
      grants: [],
      canSpend: false,
    }
    roles.set(copy.id, copy)
    return structuredClone(copy)
  }

  function archive(id: string, expectedRevision: number): RoleDraft {
    const existing = roles.get(id)
    if (!existing) throw Error('Unknown role draft')
    if (existing.revision !== expectedRevision) throw Error('Stale role draft revision')
    const updated: RoleDraft = {
      ...existing,
      enabled: false,
      status: 'archived',
      archived: true,
      revision: existing.revision + 1,
    }
    roles.set(id, updated)
    return structuredClone(updated)
  }

  function exportRoleOnly(id: string): RoleExportOnly {
    const existing = roles.get(id)
    if (!existing) throw Error('Unknown role draft')
    // Strip all account grants, credentials, model bindings, and private instructions.
    return {
      schemaVersion: 'xbot.role.v1',
      name: existing.name,
      purpose: existing.purpose,
      language: existing.language,
      inputs: [...existing.inputs],
      deliverables: [...existing.deliverables],
      boundaries: [...existing.boundaries],
      canSpend: false,
      refusalPreview: {...existing.refusalPreview},
    }
  }

  function importTemplate(raw: Record<string, unknown>): ImportRoleResult {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw Error('Invalid role template payload')
    }
    const strippedFields: string[] = []
    for (const key of Object.keys(raw)) {
      if (FORBIDDEN_IMPORT_KEYS.has(key)) {
        strippedFields.push(key)
      }
    }
    const purpose = typeof raw.purpose === 'string' && raw.purpose.trim() ? raw.purpose.trim() : 'Imported role draft'
    const base = draftRoleFromGoal(purpose, 'en')
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : base.name
    const role: RoleDraft = {
      ...base,
      name,
      enabled: false,
      status: 'draft',
      archived: false,
      grants: [],
      canSpend: false,
    }
    roles.set(role.id, role)
    return {
      role: structuredClone(role),
      strippedFields,
      requiresCleanReview: true,
    }
  }

  function list(): RoleDraft[] {
    return [...roles.values()].map((r) => structuredClone(r))
  }

  return {createFromGoal, rename, duplicate, archive, exportRoleOnly, importTemplate, list}
}
