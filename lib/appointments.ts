import { randomUUID } from "crypto"
import { access, mkdir, writeFile } from "fs/promises"
import path from "path"
import ExcelJS from "exceljs"
import { AuditAction, AppointmentStatus as PrismaAppointmentStatus, Prisma, type PrismaClient } from "@prisma/client"

export const AppointmentStatus = {
  pending_confirmation: "pending_confirmation",
  scheduled: "scheduled",
  confirmed: "confirmed",
  cancelled: "cancelled",
  final_validated: "final_validated",
} as const

export type AppointmentStatus = (typeof AppointmentStatus)[keyof typeof AppointmentStatus]

import { getPrismaClient, isPrismaConfigured } from "./prisma"
import { validateSlot } from "./scheduling"

export interface AppointmentSlot {
  date: string
  time: string
}

export interface AppointmentRecord {
  id: string
  patientName: string
  contactPhone?: string | null
  contactEmail?: string | null
  reason?: string | null
  notes?: string | null
  source?: string | null
  slot: AppointmentSlot
  status: AppointmentStatus
  requiresFinalConfirmation: boolean
  createdAt: string
  updatedAt: string
  calendarEventId?: string | null
}

export interface AppointmentAuditRecord {
  id: string
  appointmentId: string
  action: AuditAction
  actor?: string
  note?: string
  payload?: Record<string, unknown>
  createdAt: string
}

export class AppointmentConflictError extends Error {
  constructor(public slot: AppointmentSlot) {
    super(`Le créneau ${slot.date} ${slot.time} est déjà occupé.`)
    this.name = "AppointmentConflictError"
  }
}

export class AppointmentValidationError extends Error {
  constructor(message: string, public code: string) {
    super(message)
    this.name = "AppointmentValidationError"
  }
}

export class AppointmentTransitionError extends Error {
  constructor(
    public from: AppointmentStatus,
    public to: AppointmentStatus
  ) {
    super("Cette action n'est pas autorisée pour l'état actuel de la demande.")
    this.name = "AppointmentTransitionError"
  }
}

export interface AppointmentInput {
  patientName: string
  contactPhone?: string
  contactEmail?: string
  reason?: string
  notes?: string
  slot: AppointmentSlot
}

export interface CreateAppointmentOptions {
  actor?: string
  source?: "assistant" | "secretariat"
}

export interface UpdateAppointmentOptions {
  actor?: string
  notes?: string
  calendarEventId?: string | null
}

type ExcelEventRow = {
  eventId: string
  appointmentId: string
  action: AuditAction
  actor: string | null
  patientName: string
  contactPhone: string | null
  contactEmail: string | null
  reason: string | null
  notes: string | null
  slotDate: string
  slotTime: string
  status: AppointmentStatus
  requiresFinalConfirmation: boolean
  calendarEventId: string | null
  payloadJson: string
  createdAt: string
}

const EXCEL_FILE_PATH = process.env.APPOINTMENTS_EXCEL_PATH
  ? path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.APPOINTMENTS_EXCEL_PATH)
  : path.join(/* turbopackIgnore: true */ process.cwd(), "data", "appointments.xlsx")
const EXCEL_TEMPLATE_PATH = process.env.APPOINTMENTS_TEMPLATE_PATH
  ? path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.APPOINTMENTS_TEMPLATE_PATH)
  : path.join(/* turbopackIgnore: true */ process.cwd(), "data", "templates", "appointments-dashboard-template.xlsx")

const EVENTS_SHEET_NAME = "appointments_events"
const AUDITS_SHEET_NAME = "appointments_audits"
const SUMMARY_SHEET_NAME = "synthese"
const CURRENT_PLANNING_SHEET_NAME = "planning-courant"
const MONTH_SHEET_PREFIX = "planning-"
const WEEKLY_DASHBOARD_SHEET_NAME = "synthese-hebdo"
const CHART_DATA_SHEET_NAME = "chart-data"
const OBSOLETE_DERIVED_SHEET_NAMES = ["dashboard-weekly"] as const
const ARCHIVE_DIR_PATH = process.env.APPOINTMENTS_ARCHIVE_DIR
  ? path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.APPOINTMENTS_ARCHIVE_DIR)
  : path.join(/* turbopackIgnore: true */ process.cwd(), "data", "archives")
const ARCHIVE_RETENTION_MONTHS = Math.max(Number(process.env.APPOINTMENTS_ARCHIVE_RETENTION_MONTHS ?? 3), 1)
const ARCHIVE_ROTATION_ENABLED = process.env.APPOINTMENTS_ARCHIVE_ROTATION !== "false"

const EVENT_HEADERS = [
  "eventId",
  "appointmentId",
  "action",
  "actor",
  "patientName",
  "contactPhone",
  "contactEmail",
  "reason",
  "notes",
  "slotDate",
  "slotTime",
  "status",
  "requiresFinalConfirmation",
  "calendarEventId",
  "payloadJson",
  "createdAt",
] as const

const AUDIT_HEADERS = ["id", "appointmentId", "action", "actor", "note", "payload", "createdAt"] as const

const PLANNING_HEADERS = [
  "Date",
  "Heure",
  "Patient",
  "Téléphone",
  "Email",
  "Statut",
  "Action recommandée",
  "Motif",
  "Source",
  "Dernière mise à jour",
] as const

const MONTH_HEADERS = PLANNING_HEADERS

const WEEKLY_DASHBOARD_HEADERS = [
  "Semaine",
  "Nouvelles demandes",
  "RDV validés",
  "Annulés",
  "Taux de validation",
  "Évolution",
  "Volume",
] as const

const FINAL_VALIDATION_MARKER = "[FINAL_VALIDATED]"

const ACTIVE_STATUSES = new Set<AppointmentStatus>([
  AppointmentStatus.pending_confirmation,
  AppointmentStatus.confirmed,
  AppointmentStatus.scheduled,
  AppointmentStatus.final_validated,
])

const STATUS_DISPLAY_LABELS: Record<AppointmentStatus, string> = {
  pending_confirmation: "Nouvelle demande à rappeler",
  confirmed: "Patient contacté",
  scheduled: "Inscrit dans l'agenda",
  final_validated: "RDV validé définitivement",
  cancelled: "Annulé",
}

const STATUS_ACCENT_COLORS: Record<AppointmentStatus, string> = {
  pending_confirmation: "FFF59E0B",
  confirmed: "FF2563EB",
  scheduled: "FF7C3AED",
  final_validated: "FF059669",
  cancelled: "FFDC2626",
}

const STATUS_FILL_COLORS: Record<AppointmentStatus, string> = {
  pending_confirmation: "FFFFF7ED",
  confirmed: "FFEFF6FF",
  scheduled: "FFF5F3FF",
  final_validated: "FFECFDF5",
  cancelled: "FFFEF2F2",
}

const ALLOWED_STATUS_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending_confirmation: [AppointmentStatus.confirmed, AppointmentStatus.cancelled],
  confirmed: [AppointmentStatus.scheduled, AppointmentStatus.final_validated, AppointmentStatus.cancelled],
  scheduled: [AppointmentStatus.final_validated, AppointmentStatus.cancelled],
  final_validated: [AppointmentStatus.pending_confirmation],
  cancelled: [AppointmentStatus.pending_confirmation],
}

let excelQueue = Promise.resolve()
let prismaDisabledUntil = 0

const PRISMA_RETRY_COOLDOWN_MS = Math.max(Number(process.env.PRISMA_RETRY_COOLDOWN_MS ?? 120000), 30000)
const FORCE_EXCEL_STORAGE = true

export function getAppointmentWorkbookPath() {
  return EXCEL_FILE_PATH
}

function canAttemptPrisma() {
  if (FORCE_EXCEL_STORAGE) {
    return false
  }

  return isPrismaConfigured && Date.now() >= prismaDisabledUntil
}

function isPrismaConnectionFailure(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
  return (
    message.includes("postgresql connection") ||
    message.includes("error in postgresql connection") ||
    message.includes("connection") ||
    message.includes("closed") ||
    message.includes("p1001") ||
    message.includes("can't reach database")
  )
}

function registerPrismaFailure(error: unknown) {
  prismaDisabledUntil = Date.now() + PRISMA_RETRY_COOLDOWN_MS
  console.warn(
    `Prisma indisponible. Bascule temporaire vers Excel pendant ${Math.floor(PRISMA_RETRY_COOLDOWN_MS / 1000)}s.`,
    error
  )
}

export function getAppointmentArchiveDirectoryPath() {
  return ARCHIVE_DIR_PATH
}

function slotDateToDate(slotDate: string) {
  return new Date(`${slotDate}T00:00:00.000Z`)
}

function normalizeText(value?: string | null) {
  if (!value) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeStatus(status: string): AppointmentStatus {
  if (Object.values(AppointmentStatus).includes(status as AppointmentStatus)) {
    return status as AppointmentStatus
  }
  return AppointmentStatus.pending_confirmation
}

function assertAllowedStatusTransition(from: AppointmentStatus, to: AppointmentStatus) {
  if (from === to) {
    return
  }

  if (!ALLOWED_STATUS_TRANSITIONS[from]?.includes(to)) {
    throw new AppointmentTransitionError(from, to)
  }
}

function toPrismaStatus(status: AppointmentStatus): PrismaAppointmentStatus {
  if (status === AppointmentStatus.final_validated) {
    return PrismaAppointmentStatus.scheduled
  }

  return status as PrismaAppointmentStatus
}

function fromPrismaStatus(status: PrismaAppointmentStatus): AppointmentStatus {
  if (status === PrismaAppointmentStatus.cancelled) {
    return AppointmentStatus.cancelled
  }
  if (status === PrismaAppointmentStatus.confirmed) {
    return AppointmentStatus.confirmed
  }
  if (status === PrismaAppointmentStatus.scheduled) {
    return AppointmentStatus.scheduled
  }
  return AppointmentStatus.pending_confirmation
}

function parseBoolean(value: unknown) {
  if (typeof value === "boolean") {
    return value
  }
  if (typeof value === "number") {
    return value === 1
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase()
    return normalized === "true" || normalized === "1" || normalized === "yes"
  }
  return false
}

function parseDateString(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
  }

  if (typeof value === "number") {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30))
    const date = new Date(excelEpoch.getTime() + value * 24 * 60 * 60 * 1000)
    return date.toISOString().slice(0, 10)
  }

  const text = String(value ?? "").trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text
  }

  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10)
  }

  return ""
}

function parseIsoDate(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString()
  }

  const text = String(value ?? "").trim()
  if (!text) {
    return new Date().toISOString()
  }

  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString()
  }

  return new Date().toISOString()
}

function deserializePayload(payload: string | null | undefined) {
  if (!payload) {
    return undefined
  }

  try {
    return JSON.parse(payload) as Record<string, unknown>
  } catch {
    return undefined
  }
}

function serializePayload(payload?: Record<string, unknown>) {
  if (!payload) {
    return ""
  }

  try {
    return JSON.stringify(payload)
  } catch {
    return "{}"
  }
}

function sourceFromEvent(event: ExcelEventRow) {
  const payload = deserializePayload(event.payloadJson)
  const source = payload?.source

  if (typeof source === "string" && source.trim()) {
    return source.trim()
  }

  if (event.actor === "secretariat") {
    return "secretariat"
  }

  if (event.actor === "assistant") {
    return "assistant"
  }

  return undefined
}

function sourceDisplayLabel(source?: string | null) {
  if (source === "secretariat") {
    return "Secrétariat"
  }

  return "Assistante virtuelle"
}

function toRecord(appointment: {
  id: string
  patientName: string
  contactPhone: string | null
  contactEmail: string | null
  reason: string | null
  notes: string | null
  slotDate: Date
  slotTime: string
  status: PrismaAppointmentStatus
  requiresFinalConfirmation: boolean
  calendarEventId: string | null
  createdAt: Date
  updatedAt: Date
}): AppointmentRecord {
  const hasFinalMarker = Boolean(appointment.notes?.includes(FINAL_VALIDATION_MARKER))
  const derivedStatus: AppointmentStatus =
    appointment.status === PrismaAppointmentStatus.scheduled && hasFinalMarker
      ? AppointmentStatus.final_validated
      : fromPrismaStatus(appointment.status)

  return {
    id: appointment.id,
    patientName: appointment.patientName,
    contactPhone: appointment.contactPhone ?? undefined,
    contactEmail: appointment.contactEmail ?? undefined,
    reason: appointment.reason ?? undefined,
    notes: appointment.notes ?? undefined,
    slot: {
      date: appointment.slotDate.toISOString().slice(0, 10),
      time: appointment.slotTime,
    },
    status: derivedStatus,
    requiresFinalConfirmation: appointment.requiresFinalConfirmation,
    calendarEventId: appointment.calendarEventId ?? undefined,
    createdAt: appointment.createdAt.toISOString(),
    updatedAt: appointment.updatedAt.toISOString(),
  }
}

function withFinalValidationMarker(notes: string | null | undefined, isFinalValidated: boolean) {
  const clean = (notes ?? "").replace(FINAL_VALIDATION_MARKER, "").trim()
  if (!isFinalValidated) {
    return clean || null
  }
  return `${FINAL_VALIDATION_MARKER} ${clean}`.trim()
}

function recordToEventRow(
  appointment: AppointmentRecord,
  action: AuditAction,
  actor?: string,
  payload?: Record<string, unknown>
): ExcelEventRow {
  return {
    eventId: randomUUID(),
    appointmentId: appointment.id,
    action,
    actor: normalizeText(actor),
    patientName: appointment.patientName,
    contactPhone: normalizeText(appointment.contactPhone ?? null),
    contactEmail: normalizeText(appointment.contactEmail ?? null),
    reason: normalizeText(appointment.reason ?? null),
    notes: normalizeText(appointment.notes ?? null),
    slotDate: appointment.slot.date,
    slotTime: appointment.slot.time,
    status: appointment.status,
    requiresFinalConfirmation: appointment.requiresFinalConfirmation,
    calendarEventId: normalizeText(appointment.calendarEventId ?? null),
    payloadJson: serializePayload(payload),
    createdAt: new Date().toISOString(),
  }
}

function eventRowToRecord(event: ExcelEventRow): AppointmentRecord {
  return {
    id: event.appointmentId,
    patientName: event.patientName,
    contactPhone: event.contactPhone ?? undefined,
    contactEmail: event.contactEmail ?? undefined,
    reason: event.reason ?? undefined,
    notes: event.notes ?? undefined,
    source: sourceFromEvent(event),
    slot: {
      date: event.slotDate,
      time: event.slotTime,
    },
    status: event.status,
    requiresFinalConfirmation: event.requiresFinalConfirmation,
    calendarEventId: event.calendarEventId ?? undefined,
    createdAt: event.createdAt,
    updatedAt: event.createdAt,
  }
}

function mapEventRow(row: ExcelJS.Row): ExcelEventRow | null {
  const appointmentId = String(row.getCell(2).value ?? "").trim()
  const patientName = String(row.getCell(5).value ?? "").trim()
  const slotDate = parseDateString(row.getCell(10).value)
  const slotTime = String(row.getCell(11).value ?? "").trim()

  if (!appointmentId || !patientName || !slotDate || !slotTime) {
    return null
  }

  const actionRaw = String(row.getCell(3).value ?? "").trim()
  const action = Object.values(AuditAction).includes(actionRaw as AuditAction)
    ? (actionRaw as AuditAction)
    : AuditAction.STATUS_UPDATED

  return {
    eventId: String(row.getCell(1).value ?? randomUUID()).trim(),
    appointmentId,
    action,
    actor: normalizeText(String(row.getCell(4).value ?? "")),
    patientName,
    contactPhone: normalizeText(String(row.getCell(6).value ?? "")),
    contactEmail: normalizeText(String(row.getCell(7).value ?? "")),
    reason: normalizeText(String(row.getCell(8).value ?? "")),
    notes: normalizeText(String(row.getCell(9).value ?? "")),
    slotDate,
    slotTime,
    status: normalizeStatus(String(row.getCell(12).value ?? "")),
    requiresFinalConfirmation: parseBoolean(row.getCell(13).value),
    calendarEventId: normalizeText(String(row.getCell(14).value ?? "")),
    payloadJson: String(row.getCell(15).value ?? ""),
    createdAt: parseIsoDate(row.getCell(16).value),
  }
}

function mapAuditRow(row: ExcelJS.Row): AppointmentAuditRecord | null {
  const id = String(row.getCell(1).value ?? "").trim()
  const appointmentId = String(row.getCell(2).value ?? "").trim()
  const actionRaw = String(row.getCell(3).value ?? "").trim()

  if (!id || !appointmentId || !actionRaw) {
    return null
  }

  const action = Object.values(AuditAction).includes(actionRaw as AuditAction)
    ? (actionRaw as AuditAction)
    : AuditAction.STATUS_UPDATED

  return {
    id,
    appointmentId,
    action,
    actor: normalizeText(String(row.getCell(4).value ?? "")) ?? undefined,
    note: normalizeText(String(row.getCell(5).value ?? "")) ?? undefined,
    payload: deserializePayload(normalizeText(String(row.getCell(6).value ?? "")) ?? undefined),
    createdAt: parseIsoDate(row.getCell(7).value),
  }
}

function isMonthPlanningSheetName(sheetName: string) {
  return /^planning-\d{4}-\d{2}$/.test(sheetName)
}

function timestampToken() {
  const now = new Date()
  const yyyy = String(now.getUTCFullYear())
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(now.getUTCDate()).padStart(2, "0")
  const hh = String(now.getUTCHours()).padStart(2, "0")
  const min = String(now.getUTCMinutes()).padStart(2, "0")
  const ss = String(now.getUTCSeconds()).padStart(2, "0")
  return `${yyyy}${mm}${dd}-${hh}${min}${ss}`
}

function getCutoffMonthDate(referenceDate = new Date()) {
  const monthStart = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 1))
  monthStart.setUTCMonth(monthStart.getUTCMonth() - ARCHIVE_RETENTION_MONTHS)
  return monthStart
}

function isOlderThanCutoff(slotDate: string, cutoffMonth: Date) {
  const [yearText, monthText] = slotDate.split("-")
  const year = Number(yearText)
  const month = Number(monthText)

  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return false
  }

  const slotMonth = new Date(Date.UTC(year, month - 1, 1))
  return slotMonth < cutoffMonth
}

function mapEventsWithRowNumbers(eventsSheet: ExcelJS.Worksheet) {
  const indexed: Array<{ rowNumber: number; event: ExcelEventRow }> = []

  eventsSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      return
    }
    const event = mapEventRow(row)
    if (event) {
      indexed.push({ rowNumber, event })
    }
  })

  return indexed
}

function mapAuditsWithRowNumbers(auditsSheet: ExcelJS.Worksheet) {
  const indexed: Array<{ rowNumber: number; audit: AppointmentAuditRecord }> = []

  auditsSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      return
    }
    const audit = mapAuditRow(row)
    if (audit) {
      indexed.push({ rowNumber, audit })
    }
  })

  return indexed
}

async function writeMonthlyArchiveWorkbook(
  monthKey: string,
  monthEvents: ExcelEventRow[],
  monthAudits: AppointmentAuditRecord[]
) {
  await mkdir(ARCHIVE_DIR_PATH, { recursive: true })

  const workbook = new ExcelJS.Workbook()
  const eventsSheet = workbook.addWorksheet(EVENTS_SHEET_NAME)
  ensureSheetHeaders(eventsSheet, EVENT_HEADERS)

  for (const event of monthEvents) {
    appendEventRow(eventsSheet, event)
  }

  const auditsSheet = workbook.addWorksheet(AUDITS_SHEET_NAME)
  ensureSheetHeaders(auditsSheet, AUDIT_HEADERS)

  for (const audit of monthAudits) {
    const row = auditsSheet.addRow([
      audit.id,
      audit.appointmentId,
      audit.action,
      audit.actor ?? "",
      audit.note ?? "",
      serializePayload(audit.payload),
      audit.createdAt,
    ])
    applyBodyRowStyle(row, row.number)
  }

  rebuildVisibleWorkbookSheets(workbook, monthEvents)

  const filename = `registre-archive-${monthKey}-${timestampToken()}.xlsx`
  const fullPath = path.join(ARCHIVE_DIR_PATH, filename)
  await workbook.xlsx.writeFile(fullPath)
}

async function applyAutomaticArchiveRotation(
  workbook: ExcelJS.Workbook,
  eventsSheet: ExcelJS.Worksheet,
  auditsSheet: ExcelJS.Worksheet
) {
  if (!ARCHIVE_ROTATION_ENABLED) {
    return
  }

  const cutoffMonth = getCutoffMonthDate()
  const eventRows = mapEventsWithRowNumbers(eventsSheet)
  const archiveEventRows = eventRows.filter(({ event }) => isOlderThanCutoff(event.slotDate, cutoffMonth))

  if (archiveEventRows.length === 0) {
    return
  }

  const groupedByMonth = new Map<string, ExcelEventRow[]>()
  for (const { event } of archiveEventRows) {
    const key = event.slotDate.slice(0, 7)
    const bucket = groupedByMonth.get(key) ?? []
    bucket.push(event)
    groupedByMonth.set(key, bucket)
  }

  const auditsWithRows = mapAuditsWithRowNumbers(auditsSheet)

  for (const [monthKey, monthEvents] of groupedByMonth) {
    const ids = new Set(monthEvents.map((event) => event.appointmentId))
    const monthAudits = auditsWithRows
      .map(({ audit }) => audit)
      .filter((audit) => ids.has(audit.appointmentId))
    await writeMonthlyArchiveWorkbook(monthKey, monthEvents, monthAudits)
  }

  const rowNumbersToDelete = archiveEventRows.map((entry) => entry.rowNumber).sort((a, b) => b - a)
  for (const rowNumber of rowNumbersToDelete) {
    eventsSheet.spliceRows(rowNumber, 1)
  }

  const archivedAppointmentIds = new Set(archiveEventRows.map(({ event }) => event.appointmentId))
  const auditRowsToDelete = auditsWithRows
    .filter(({ audit }) => archivedAppointmentIds.has(audit.appointmentId))
    .map(({ rowNumber }) => rowNumber)
    .sort((a, b) => b - a)

  for (const rowNumber of auditRowsToDelete) {
    auditsSheet.spliceRows(rowNumber, 1)
  }

  for (const sheet of workbook.worksheets) {
    if (!isMonthPlanningSheetName(sheet.name)) {
      continue
    }
    const monthKey = sheet.name.slice(MONTH_SHEET_PREFIX.length)
    const marker = `${monthKey}-01`
    if (isOlderThanCutoff(marker, cutoffMonth)) {
      workbook.removeWorksheet(sheet.id)
    }
  }

  appendAuditRow(
    auditsSheet,
    "system-rotation",
    AuditAction.STATUS_UPDATED,
    "system",
    "Archivage automatique mensuel exécuté",
    {
      archivedRows: archiveEventRows.length,
      retentionMonths: ARCHIVE_RETENTION_MONTHS,
    }
  )
}

export async function exportTimestampedArchiveSnapshot() {
  await mkdir(ARCHIVE_DIR_PATH, { recursive: true })

  return withExcelLock(async () => {
    const { workbook, eventsSheet } = await loadWorkbook()
    const events = mapEventsWithRowNumbers(eventsSheet).map(({ event }) => event)
    rebuildVisibleWorkbookSheets(workbook, events)
    const filename = `registre-sauvegarde-${timestampToken()}.xlsx`
    const fullPath = path.join(ARCHIVE_DIR_PATH, filename)

    const arrayBuffer = await workbook.xlsx.writeBuffer()
    const buffer = Buffer.from(arrayBuffer)
    await writeFile(fullPath, buffer)

    return {
      filename,
      fullPath,
      buffer,
    }
  })
}

export async function exportSharedWorkbookSnapshot() {
  return withExcelLock(async () => {
    const { workbook, eventsSheet } = await loadWorkbook()
    const events = mapEventsWithRowNumbers(eventsSheet).map(({ event }) => event)
    rebuildVisibleWorkbookSheets(workbook, events)

    await workbook.xlsx.writeFile(EXCEL_FILE_PATH)
    const arrayBuffer = await workbook.xlsx.writeBuffer()
    return Buffer.from(arrayBuffer)
  })
}

function styleHeaderRow(sheet: ExcelJS.Worksheet, width = 22) {
  const headerRow = sheet.getRow(1)
  headerRow.height = 28
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Calibri", size: 11 }
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1F2937" },
  }
  headerRow.alignment = { vertical: "middle", horizontal: "center" }
  headerRow.border = {
    top: { style: "thin", color: { argb: "FF94A3B8" } },
    bottom: { style: "thin", color: { argb: "FF94A3B8" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }]
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: Math.max(sheet.columnCount, 1) },
  }

  for (let i = 1; i <= sheet.columnCount; i += 1) {
    sheet.getColumn(i).width = width
  }
}

function ensureSheetHeaders(sheet: ExcelJS.Worksheet, headers: readonly string[], width = 22) {
  if (sheet.rowCount === 0) {
    sheet.addRow([...headers])
  } else {
    const headerRow = sheet.getRow(1)
    for (let i = 0; i < headers.length; i += 1) {
      headerRow.getCell(i + 1).value = headers[i]
    }

    if (sheet.columnCount > headers.length) {
      sheet.spliceColumns(headers.length + 1, sheet.columnCount - headers.length)
    }
  }

  styleHeaderRow(sheet, width)
}

function applyBodyRowStyle(row: ExcelJS.Row, index: number) {
  row.height = 28
  row.font = { name: "Calibri", size: 11, color: { argb: "FF0F172A" } }
  row.alignment = { vertical: "middle", horizontal: "left", wrapText: true }
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: index % 2 === 0 ? "FFF8FAFC" : "FFFFFFFF" },
  }
  row.eachCell((cell) => {
    cell.border = {
      top: { style: "hair", color: { argb: "FFE2E8F0" } },
      bottom: { style: "hair", color: { argb: "FFE2E8F0" } },
      left: { style: "hair", color: { argb: "FFE2E8F0" } },
      right: { style: "hair", color: { argb: "FFE2E8F0" } },
    }
  })
}

function applyStatusStyle(cell: ExcelJS.Cell, status: AppointmentStatus) {
  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: STATUS_FILL_COLORS[status] ?? "FFFFFFFF" },
  }
  cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: STATUS_ACCENT_COLORS[status] ?? "FF0F172A" } }
  cell.alignment = { vertical: "middle", horizontal: "center" }
}

function statusFromSheetValue(value: string) {
  if (Object.values(AppointmentStatus).includes(value as AppointmentStatus)) {
    return value as AppointmentStatus
  }

  const match = Object.entries(STATUS_DISPLAY_LABELS).find(([, label]) => label === value)
  return match?.[0] as AppointmentStatus | undefined
}

function styleExistingBodyRows(sheet: ExcelJS.Worksheet, statusColumn?: number) {
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber)
    applyBodyRowStyle(row, rowNumber)
    if (statusColumn) {
      const statusValue = String(row.getCell(statusColumn).value ?? "")
      const status = statusFromSheetValue(statusValue)
      if (status) {
        applyStatusStyle(row.getCell(statusColumn), status)
      }
    }
  }

  switch (sheet.name) {
    case EVENTS_SHEET_NAME:
      sheet.getColumn(1).width = 42
      sheet.getColumn(2).width = 42
      sheet.getColumn(5).width = 28
      sheet.getColumn(8).width = 34
      sheet.getColumn(9).width = 34
      sheet.getColumn(15).width = 46
      break
    case AUDITS_SHEET_NAME:
      sheet.getColumn(1).width = 42
      sheet.getColumn(2).width = 42
      sheet.getColumn(5).width = 36
      sheet.getColumn(6).width = 46
      break
    default:
      if (sheet.name === CURRENT_PLANNING_SHEET_NAME || isMonthPlanningSheetName(sheet.name)) {
        sheet.getColumn(1).width = 13
        sheet.getColumn(2).width = 9
        sheet.getColumn(3).width = 28
        sheet.getColumn(4).width = 18
        sheet.getColumn(5).width = 28
        sheet.getColumn(6).width = 28
        sheet.getColumn(7).width = 34
        sheet.getColumn(8).width = 42
        sheet.getColumn(9).width = 18
        sheet.getColumn(10).width = 22
      }
  }

}

async function ensureExcelFolderExists() {
  await mkdir(path.dirname(EXCEL_FILE_PATH), { recursive: true })
}

async function templateExists() {
  try {
    await access(EXCEL_TEMPLATE_PATH)
    return true
  } catch {
    return false
  }
}

async function loadWorkbook() {
  await ensureExcelFolderExists()
  const workbook = new ExcelJS.Workbook()

  try {
    await workbook.xlsx.readFile(EXCEL_FILE_PATH)
  } catch {
    if (await templateExists()) {
      await workbook.xlsx.readFile(EXCEL_TEMPLATE_PATH)
    }
  }

  let eventsSheet = workbook.getWorksheet(EVENTS_SHEET_NAME)
  if (!eventsSheet) {
    eventsSheet = workbook.addWorksheet(EVENTS_SHEET_NAME)
  }
  ensureSheetHeaders(eventsSheet, EVENT_HEADERS)
  styleExistingBodyRows(eventsSheet, 12)
  eventsSheet.state = "veryHidden"

  let auditsSheet = workbook.getWorksheet(AUDITS_SHEET_NAME)
  if (!auditsSheet) {
    auditsSheet = workbook.addWorksheet(AUDITS_SHEET_NAME)
  }
  ensureSheetHeaders(auditsSheet, AUDIT_HEADERS)
  styleExistingBodyRows(auditsSheet)
  auditsSheet.state = "veryHidden"

  let currentPlanningSheet = workbook.getWorksheet(CURRENT_PLANNING_SHEET_NAME)
  if (!currentPlanningSheet) {
    currentPlanningSheet = workbook.addWorksheet(CURRENT_PLANNING_SHEET_NAME)
  }
  ensureSheetHeaders(currentPlanningSheet, PLANNING_HEADERS)
  styleExistingBodyRows(currentPlanningSheet, 6)
  currentPlanningSheet.state = "visible"

  for (const sheet of workbook.worksheets) {
    if (isMonthPlanningSheetName(sheet.name)) {
      ensureSheetHeaders(sheet, MONTH_HEADERS)
      styleExistingBodyRows(sheet, 6)
      sheet.state = "visible"
    }
  }

  const chartDataSheet = workbook.getWorksheet(CHART_DATA_SHEET_NAME)
  if (chartDataSheet) {
    chartDataSheet.state = "veryHidden"
  }

  const dashboardSheet = workbook.getWorksheet(WEEKLY_DASHBOARD_SHEET_NAME)
  if (dashboardSheet) {
    dashboardSheet.state = "visible"
  }

  for (const sheetName of OBSOLETE_DERIVED_SHEET_NAMES) {
    const sheet = workbook.getWorksheet(sheetName)
    if (sheet) {
      sheet.state = "veryHidden"
    }
  }

  return { workbook, eventsSheet, auditsSheet }
}

function ensurePlanningSheet(workbook: ExcelJS.Workbook, sheetName: string) {
  let sheet = workbook.getWorksheet(sheetName)
  if (!sheet) {
    sheet = workbook.addWorksheet(sheetName)
  }
  ensureSheetHeaders(sheet, PLANNING_HEADERS)
  sheet.state = "visible"

  return sheet
}

function resetPlanningSheet(sheet: ExcelJS.Worksheet) {
  if (sheet.rowCount > 0) {
    sheet.spliceRows(1, sheet.rowCount)
  }
  ensureSheetHeaders(sheet, PLANNING_HEADERS)
}

function appendEventRow(eventsSheet: ExcelJS.Worksheet, eventRow: ExcelEventRow) {
  const row = eventsSheet.addRow([
    eventRow.eventId,
    eventRow.appointmentId,
    eventRow.action,
    eventRow.actor ?? "",
    eventRow.patientName,
    eventRow.contactPhone ?? "",
    eventRow.contactEmail ?? "",
    eventRow.reason ?? "",
    eventRow.notes ?? "",
    eventRow.slotDate,
    eventRow.slotTime,
    eventRow.status,
    eventRow.requiresFinalConfirmation,
    eventRow.calendarEventId ?? "",
    eventRow.payloadJson,
    eventRow.createdAt,
  ])
  applyBodyRowStyle(row, row.number)
  applyStatusStyle(row.getCell(12), eventRow.status)
}

function appendAuditRow(
  auditsSheet: ExcelJS.Worksheet,
  appointmentId: string,
  action: AuditAction,
  actor?: string,
  note?: string,
  payload?: Record<string, unknown>
) {
  const row = auditsSheet.addRow([
    randomUUID(),
    appointmentId,
    action,
    normalizeText(actor) ?? "",
    normalizeText(note) ?? "",
    serializePayload(payload),
    new Date().toISOString(),
  ])
  applyBodyRowStyle(row, row.number)
}

function statusDisplayLabel(status: AppointmentStatus) {
  return STATUS_DISPLAY_LABELS[status]
}

function recommendedActionLabel(status: AppointmentStatus) {
  const labels: Record<AppointmentStatus, string> = {
    pending_confirmation: "Rappeler le patient",
    confirmed: "Inscrire dans l'agenda ou valider après appel",
    scheduled: "Valider définitivement après appel",
    final_validated: "Aucune action requise",
    cancelled: "Réouvrir seulement si la demande reprend",
  }

  return labels[status]
}

function dateValueFromIsoDate(value: string) {
  const [year, month, day] = value.split("-")
  if (!year || !month || !day) {
    return value
  }

  return `${day}/${month}/${year}`
}

function dateValueFromIsoDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("fr-FR")
}

function appendPlanningRow(sheet: ExcelJS.Worksheet, appointment: AppointmentRecord) {
  const row = sheet.addRow([
    dateValueFromIsoDate(appointment.slot.date),
    appointment.slot.time,
    appointment.patientName,
    appointment.contactPhone ?? "",
    appointment.contactEmail ?? "",
    statusDisplayLabel(appointment.status),
    recommendedActionLabel(appointment.status),
    appointment.reason ?? "",
    sourceDisplayLabel(appointment.source),
    dateValueFromIsoDateTime(appointment.updatedAt),
  ])
  applyBodyRowStyle(row, row.number)
  applyStatusStyle(row.getCell(6), appointment.status)
}

function sortAppointmentsForPlanning(appointments: AppointmentRecord[]) {
  return [...appointments].sort((a, b) =>
    `${a.slot.date}-${a.slot.time}-${a.patientName}`.localeCompare(`${b.slot.date}-${b.slot.time}-${b.patientName}`)
  )
}

function rebuildPlanningSheet(workbook: ExcelJS.Workbook, sheetName: string, appointments: AppointmentRecord[]) {
  const sheet = ensurePlanningSheet(workbook, sheetName)
  resetPlanningSheet(sheet)

  for (const appointment of sortAppointmentsForPlanning(appointments)) {
    appendPlanningRow(sheet, appointment)
  }

  styleExistingBodyRows(sheet, 6)
}

function rebuildVisibleWorkbookSheets(workbook: ExcelJS.Workbook, events: ExcelEventRow[]) {
  const currentAppointments = buildCurrentRecords(events)
  const metrics = buildWeeklyMetrics(events)

  for (const sheetName of [
    SUMMARY_SHEET_NAME,
    CURRENT_PLANNING_SHEET_NAME,
    WEEKLY_DASHBOARD_SHEET_NAME,
    CHART_DATA_SHEET_NAME,
    ...OBSOLETE_DERIVED_SHEET_NAMES,
  ]) {
    removeWorksheetIfExists(workbook, sheetName)
  }

  for (const sheet of [...workbook.worksheets]) {
    if (isMonthPlanningSheetName(sheet.name)) {
      workbook.removeWorksheet(sheet.id)
    }
  }

  rebuildSummarySheet(workbook, currentAppointments, metrics)
  rebuildPlanningSheet(workbook, CURRENT_PLANNING_SHEET_NAME, currentAppointments)

  for (const sheet of [...workbook.worksheets]) {
    if (isMonthPlanningSheetName(sheet.name)) {
      workbook.removeWorksheet(sheet.id)
    }
  }

  const byMonth = new Map<string, AppointmentRecord[]>()
  for (const appointment of currentAppointments) {
    const monthKey = appointment.slot.date.slice(0, 7)
    const bucket = byMonth.get(monthKey) ?? []
    bucket.push(appointment)
    byMonth.set(monthKey, bucket)
  }

  for (const [monthKey, monthAppointments] of Array.from(byMonth.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    rebuildPlanningSheet(workbook, `${MONTH_SHEET_PREFIX}${monthKey}`, monthAppointments)
  }

  rebuildWeeklyDashboardSheet(workbook, events)

  const eventsSheet = workbook.getWorksheet(EVENTS_SHEET_NAME)
  if (eventsSheet) {
    eventsSheet.state = "veryHidden"
  }

  const auditsSheet = workbook.getWorksheet(AUDITS_SHEET_NAME)
  if (auditsSheet) {
    auditsSheet.state = "veryHidden"
  }

  const chartDataSheet = workbook.getWorksheet(CHART_DATA_SHEET_NAME)
  if (chartDataSheet) {
    chartDataSheet.state = "veryHidden"
  }
}

function buildCurrentRecords(events: ExcelEventRow[]) {
  const byId = new Map<string, AppointmentRecord>()

  for (const event of events) {
    const previous = byId.get(event.appointmentId)
    const next = eventRowToRecord(event)

    if (previous) {
      next.createdAt = previous.createdAt
      next.source = next.source ?? previous.source
    }

    byId.set(event.appointmentId, next)
  }

  return Array.from(byId.values())
}

function getWeekStart(dateIso: string) {
  const date = new Date(`${dateIso}T00:00:00Z`)
  const day = date.getUTCDay()
  const delta = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

type WeeklyMetric = {
  weekStart: string
  newRequests: number
  finalValidated: number
  cancelled: number
}

function buildWeeklyMetrics(events: ExcelEventRow[]): WeeklyMetric[] {
  const byWeek = new Map<string, WeeklyMetric>()

  for (const event of events) {
    const weekStart = getWeekStart(event.slotDate)
    const metric =
      byWeek.get(weekStart) ??
      {
        weekStart,
        newRequests: 0,
        finalValidated: 0,
        cancelled: 0,
      }

    if (event.action === AuditAction.CREATED) {
      metric.newRequests += 1
    }
    if (event.action === AuditAction.STATUS_UPDATED && event.status === AppointmentStatus.final_validated) {
      metric.finalValidated += 1
    }
    if (event.action === AuditAction.CANCELLED) {
      metric.cancelled += 1
    }

    byWeek.set(weekStart, metric)
  }

  return Array.from(byWeek.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart))
}

function removeWorksheetIfExists(workbook: ExcelJS.Workbook, sheetName: string) {
  const sheet = workbook.getWorksheet(sheetName)
  if (sheet) {
    workbook.removeWorksheet(sheet.id)
  }
}

function recreateWorksheet(workbook: ExcelJS.Workbook, sheetName: string) {
  removeWorksheetIfExists(workbook, sheetName)
  return workbook.addWorksheet(sheetName)
}

function barText(value: number, max: number, width = 18) {
  if (value <= 0 || max <= 0) {
    return ""
  }

  return "█".repeat(Math.max(Math.round((value / max) * width), 1))
}

function countAppointmentsByStatus(appointments: AppointmentRecord[]) {
  return appointments.reduce<Record<AppointmentStatus, number>>(
    (acc, appointment) => {
      acc[appointment.status] += 1
      return acc
    },
    {
      pending_confirmation: 0,
      confirmed: 0,
      scheduled: 0,
      final_validated: 0,
      cancelled: 0,
    }
  )
}

function styleMergedTitle(sheet: ExcelJS.Worksheet, range: string, value: string) {
  sheet.mergeCells(range)
  const cell = sheet.getCell(range.split(":")[0])
  cell.value = value
  cell.font = { bold: true, size: 18, name: "Calibri", color: { argb: "FFFFFFFF" } }
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } }
  cell.alignment = { vertical: "middle", horizontal: "left" }
}

function styleSectionHeader(row: ExcelJS.Row) {
  row.height = 24
  row.font = { bold: true, name: "Calibri", size: 11, color: { argb: "FFFFFFFF" } }
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF374151" } }
  row.alignment = { horizontal: "center", vertical: "middle", wrapText: true }
  row.eachCell((cell) => {
    cell.border = {
      top: { style: "thin", color: { argb: "FF9CA3AF" } },
      bottom: { style: "thin", color: { argb: "FF9CA3AF" } },
      left: { style: "thin", color: { argb: "FFD1D5DB" } },
      right: { style: "thin", color: { argb: "FFD1D5DB" } },
    }
  })
}

function appendWeeklyRows(sheet: ExcelJS.Worksheet, metrics: WeeklyMetric[]) {
  let previousConversion = 0
  const maxRequests = Math.max(...metrics.map((metric) => metric.newRequests), 1)

  for (const metric of metrics) {
    const conversion = metric.newRequests > 0 ? (metric.finalValidated / metric.newRequests) * 100 : 0
    const delta = conversion - previousConversion
    const row = sheet.addRow([
      metric.weekStart,
      metric.newRequests,
      metric.finalValidated,
      metric.cancelled,
      Number(conversion.toFixed(1)),
      Number(delta.toFixed(1)),
      barText(metric.newRequests, maxRequests),
    ])

    applyBodyRowStyle(row, row.number)
    row.getCell(5).numFmt = "0.0"
    row.getCell(6).numFmt = "+0.0;-0.0;0.0"
    row.getCell(7).font = { name: "Calibri", size: 11, color: { argb: "FF2563EB" } }
    previousConversion = conversion
  }

  if (metrics.length === 0) {
    const row = sheet.addRow(["Aucune donnée disponible", "", "", "", "", "", ""])
    applyBodyRowStyle(row, row.number)
    sheet.mergeCells(`A${row.number}:G${row.number}`)
    row.getCell(1).alignment = { horizontal: "center", vertical: "middle" }
  }
}

function rebuildChartDataSheet(workbook: ExcelJS.Workbook, metrics: WeeklyMetric[]) {
  const sheet = recreateWorksheet(workbook, CHART_DATA_SHEET_NAME)
  const headerRow = sheet.addRow([
    "Semaine",
    "Nouvelles demandes",
    "RDV validés",
    "Annulés",
    "Taux de validation",
    "Évolution",
  ])
  styleSectionHeader(headerRow)

  let previousConversion = 0
  for (const metric of metrics) {
    const conversion = metric.newRequests > 0 ? (metric.finalValidated / metric.newRequests) * 100 : 0
    const delta = conversion - previousConversion
    const row = sheet.addRow([
      metric.weekStart,
      metric.newRequests,
      metric.finalValidated,
      metric.cancelled,
      Number(conversion.toFixed(1)),
      Number(delta.toFixed(1)),
    ])

    applyBodyRowStyle(row, row.number)
    row.getCell(5).numFmt = "0.0"
    row.getCell(6).numFmt = "+0.0;-0.0;0.0"
    previousConversion = conversion
  }

  sheet.getColumn(1).width = 16
  sheet.getColumn(2).width = 22
  sheet.getColumn(3).width = 18
  sheet.getColumn(4).width = 14
  sheet.getColumn(5).width = 18
  sheet.getColumn(6).width = 14
  sheet.state = "veryHidden"
}

function rebuildSummarySheet(workbook: ExcelJS.Workbook, appointments: AppointmentRecord[], metrics: WeeklyMetric[]) {
  const sheet = recreateWorksheet(workbook, SUMMARY_SHEET_NAME)
  const stats = countAppointmentsByStatus(appointments)
  const active = appointments.filter((appointment) => ACTIVE_STATUSES.has(appointment.status)).length
  const total = appointments.length
  const validationRate = total > 0 ? (stats.final_validated / total) * 100 : 0
  const maxStatusCount = Math.max(...Object.values(stats), 1)

  styleMergedTitle(sheet, "A1:J1", "Registre du cabinet - synthèse opérationnelle")
  sheet.getRow(1).height = 34
  sheet.mergeCells("A2:J2")
  sheet.getCell("A2").value = `Dernière mise à jour : ${new Date().toLocaleString("fr-FR")}`
  sheet.getCell("A2").font = { name: "Calibri", size: 11, color: { argb: "FF4B5563" } }
  sheet.getCell("A2").alignment = { horizontal: "left" }

  const header = sheet.getRow(3)
  header.values = ["Pilotage", "Valeur", "Lecture secrétariat", "", "Répartition", "Volume", "Barre", "", "", ""]
  styleSectionHeader(header)

  const summaryRows = [
    ["Demandes à rappeler", stats.pending_confirmation, "Patients à contacter en priorité"],
    ["Demandes actives", active, "Demandes ouvertes hors annulation"],
    ["RDV validés définitivement", stats.final_validated, "Rendez-vous confirmés après appel"],
    ["Taux de validation", Number(validationRate.toFixed(1)), "Validés définitivement / total demandes"],
  ]

  for (const summaryRow of summaryRows) {
    const row = sheet.addRow(summaryRow)
    applyBodyRowStyle(row, row.number)
    row.getCell(2).font = { bold: true, name: "Calibri", size: 14, color: { argb: "FF111827" } }
    if (summaryRow[0] === "Taux de validation") {
      row.getCell(2).numFmt = "0.0"
    }
  }

  const statusEntries: Array<[AppointmentStatus, number]> = [
    [AppointmentStatus.pending_confirmation, stats.pending_confirmation],
    [AppointmentStatus.confirmed, stats.confirmed],
    [AppointmentStatus.scheduled, stats.scheduled],
    [AppointmentStatus.final_validated, stats.final_validated],
    [AppointmentStatus.cancelled, stats.cancelled],
  ]

  for (let i = 0; i < statusEntries.length; i += 1) {
    const [status, count] = statusEntries[i]
    const rowNumber = 4 + i
    sheet.getCell(rowNumber, 5).value = statusDisplayLabel(status)
    sheet.getCell(rowNumber, 6).value = count
    sheet.getCell(rowNumber, 7).value = barText(count, maxStatusCount)
    sheet.getCell(rowNumber, 5).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: STATUS_FILL_COLORS[status] },
    }
    sheet.getCell(rowNumber, 5).font = {
      bold: true,
      name: "Calibri",
      size: 11,
      color: { argb: STATUS_ACCENT_COLORS[status] },
    }
    sheet.getCell(rowNumber, 7).font = { name: "Calibri", size: 11, color: { argb: STATUS_ACCENT_COLORS[status] } }
  }

  sheet.addRow([])
  const weeklyHeader = sheet.addRow([
    "Semaine",
    "Nouvelles demandes",
    "RDV validés",
    "Annulés",
    "Taux de validation",
    "Évolution",
    "Volume",
  ])
  styleSectionHeader(weeklyHeader)
  appendWeeklyRows(sheet, metrics)

  sheet.views = [{ state: "frozen", ySplit: 3 }]
  sheet.getColumn(1).width = 24
  sheet.getColumn(2).width = 16
  sheet.getColumn(3).width = 38
  sheet.getColumn(4).width = 4
  sheet.getColumn(5).width = 30
  sheet.getColumn(6).width = 12
  sheet.getColumn(7).width = 24
  sheet.getColumn(8).width = 4
  sheet.getColumn(9).width = 4
  sheet.getColumn(10).width = 4
  sheet.properties.defaultRowHeight = 24
  sheet.state = "visible"
}

function rebuildWeeklyDashboardSheet(workbook: ExcelJS.Workbook, events: ExcelEventRow[]) {
  const metrics = buildWeeklyMetrics(events)
  const sheet = recreateWorksheet(workbook, WEEKLY_DASHBOARD_SHEET_NAME)

  styleMergedTitle(sheet, "A1:G1", "Synthèse hebdomadaire")
  sheet.getRow(1).height = 32
  sheet.mergeCells("A2:G2")
  sheet.getCell("A2").value = `Demandes reçues, rendez-vous validés et annulations par semaine - mise à jour ${new Date().toLocaleString("fr-FR")}`
  sheet.getCell("A2").font = { size: 11, name: "Calibri", color: { argb: "FF4B5563" } }
  sheet.getRow(2).height = 22

  sheet.addRow([])
  const headerRow = sheet.addRow([...WEEKLY_DASHBOARD_HEADERS])
  styleSectionHeader(headerRow)
  appendWeeklyRows(sheet, metrics)

  sheet.views = [{ state: "frozen", ySplit: 4 }]
  sheet.getColumn(1).width = 16
  sheet.getColumn(2).width = 20
  sheet.getColumn(3).width = 16
  sheet.getColumn(4).width = 12
  sheet.getColumn(5).width = 18
  sheet.getColumn(6).width = 14
  sheet.getColumn(7).width = 28
  sheet.properties.defaultRowHeight = 24
  sheet.state = "visible"
  rebuildChartDataSheet(workbook, metrics)
}

async function withExcelLock<T>(fn: () => Promise<T>) {
  const task = excelQueue.then(() => fn())
  excelQueue = task.then(
    () => undefined,
    () => undefined
  )
  return task
}

async function readExcelEvents() {
  return withExcelLock(async () => {
    const { eventsSheet } = await loadWorkbook()
    const events: ExcelEventRow[] = []

    eventsSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return
      }
      const event = mapEventRow(row)
      if (event) {
        events.push(event)
      }
    })

    return events
  })
}

async function readExcelAudits(limit = 200) {
  return withExcelLock(async () => {
    const { auditsSheet } = await loadWorkbook()
    const audits: AppointmentAuditRecord[] = []

    auditsSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return
      }
      const parsed = mapAuditRow(row)
      if (parsed) {
        audits.push(parsed)
      }
    })

    return audits
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(limit, 1))
  })
}

function ensureNoConflictInRecords(records: AppointmentRecord[], slot: AppointmentSlot, excludeId?: string) {
  const conflict = records.some(
    (record) =>
      record.slot.date === slot.date &&
      record.slot.time === slot.time &&
      ACTIVE_STATUSES.has(record.status) &&
      (!excludeId || record.id !== excludeId)
  )

  if (conflict) {
    throw new AppointmentConflictError(slot)
  }
}

async function ensureNoConflict(prisma: PrismaClient, slot: AppointmentSlot, excludeId?: string) {
  const existing = await prisma.appointment.findFirst({
    where: {
      slotDate: slotDateToDate(slot.date),
      slotTime: slot.time,
      status: {
        not: PrismaAppointmentStatus.cancelled,
      },
      NOT: excludeId
        ? {
            id: excludeId,
          }
        : undefined,
    },
    select: { id: true },
  })

  if (existing) {
    throw new AppointmentConflictError(slot)
  }
}

async function recordAudit(
  prisma: PrismaClient,
  appointmentId: string,
  action: AuditAction,
  actor?: string,
  payload?: Record<string, unknown>,
  note?: string
) {
  await prisma.appointmentAudit.create({
    data: {
      appointmentId,
      action,
      actor,
      payload: payload as Prisma.InputJsonValue,
      note,
    },
  })
}

export async function listAppointments(): Promise<AppointmentRecord[]> {
  if (canAttemptPrisma()) {
    try {
      const prisma = getPrismaClient()
      const appointments = await prisma.appointment.findMany({
        orderBy: [
          { slotDate: "asc" },
          { slotTime: "asc" },
        ],
      })

      return appointments.map(toRecord)
    } catch (error) {
      if (!isPrismaConnectionFailure(error)) {
        throw error
      }
      registerPrismaFailure(error)
    }
  }

  const events = await readExcelEvents()
  const current = buildCurrentRecords(events)

  return current.sort((a, b) => `${a.slot.date}-${a.slot.time}`.localeCompare(`${b.slot.date}-${b.slot.time}`))
}

export async function listAppointmentsForDate(date: string): Promise<AppointmentRecord[]> {
  const appointments = await listAppointments()
  return appointments
    .filter((appointment) => appointment.slot.date === date)
    .sort((a, b) => a.slot.time.localeCompare(b.slot.time))
}

export async function listAppointmentAudits(limit = 200): Promise<AppointmentAuditRecord[]> {
  if (canAttemptPrisma()) {
    try {
      const prisma = getPrismaClient()
      const audits = await prisma.appointmentAudit.findMany({
        take: Math.max(limit, 1),
        orderBy: { createdAt: "desc" },
      })

      return audits.map((audit) => ({
        id: audit.id,
        appointmentId: audit.appointmentId,
        action: audit.action,
        actor: audit.actor ?? undefined,
        note: audit.note ?? undefined,
        payload: (audit.payload ?? undefined) as Record<string, unknown> | undefined,
        createdAt: audit.createdAt.toISOString(),
      }))
    } catch (error) {
      if (!isPrismaConnectionFailure(error)) {
        throw error
      }
      registerPrismaFailure(error)
    }
  }

  return readExcelAudits(limit)
}

export async function createAppointment(
  input: AppointmentInput,
  options: CreateAppointmentOptions = {}
): Promise<AppointmentRecord> {
  if (!input.contactEmail && !input.contactPhone) {
    throw new AppointmentValidationError(
      "Merci de fournir un numero de telephone ou une adresse e-mail.",
      "contact_missing"
    )
  }

  const validation = validateSlot(input.slot.date, input.slot.time)
  if (!validation.valid) {
    throw new AppointmentValidationError(
      validation.message ?? "Le créneau indiqué n'est pas disponible.",
      validation.code ?? "invalid_slot"
    )
  }

  if (canAttemptPrisma()) {
    try {
      const prisma = getPrismaClient()
      await ensureNoConflict(prisma, input.slot)

      const appointment = await prisma.appointment.create({
        data: {
          patientName: input.patientName,
          contactPhone: input.contactPhone,
          contactEmail: input.contactEmail,
          reason: input.reason,
          notes: input.notes,
          slotDate: slotDateToDate(input.slot.date),
          slotTime: input.slot.time,
          status: PrismaAppointmentStatus.pending_confirmation,
          requiresFinalConfirmation: true,
        },
      })

      await recordAudit(prisma, appointment.id, AuditAction.CREATED, options.actor, {
        slot: input.slot,
        source: options.source ?? "assistant",
      })

      return toRecord(appointment)
    } catch (error) {
      if (!isPrismaConnectionFailure(error)) {
        throw error
      }
      registerPrismaFailure(error)
    }
  }

  const cleanPatientName = input.patientName.trim()
  if (cleanPatientName.length < 2) {
    throw new AppointmentValidationError("Le nom du patient doit contenir au moins 2 caracteres.", "invalid_name")
  }

  const appointment: AppointmentRecord = {
    id: randomUUID(),
    patientName: cleanPatientName,
    contactPhone: normalizeText(input.contactPhone) ?? undefined,
    contactEmail: normalizeText(input.contactEmail) ?? undefined,
    reason: normalizeText(input.reason) ?? undefined,
    notes: normalizeText(input.notes) ?? undefined,
    source: options.source ?? "assistant",
    slot: {
      date: input.slot.date,
      time: input.slot.time,
    },
    status: AppointmentStatus.pending_confirmation,
    requiresFinalConfirmation: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    calendarEventId: undefined,
  }

  return withExcelLock(async () => {
    const { workbook, eventsSheet, auditsSheet } = await loadWorkbook()
    const existingEvents: ExcelEventRow[] = []

    eventsSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return
      }
      const event = mapEventRow(row)
      if (event) {
        existingEvents.push(event)
      }
    })

    const current = buildCurrentRecords(existingEvents)
    ensureNoConflictInRecords(current, appointment.slot)

    const eventRow = recordToEventRow(appointment, AuditAction.CREATED, options.actor, {
      slot: appointment.slot,
      source: appointment.source ?? "assistant",
    })

    appendEventRow(eventsSheet, eventRow)
    appendAuditRow(auditsSheet, appointment.id, AuditAction.CREATED, options.actor, undefined, {
      slot: appointment.slot,
      source: appointment.source ?? "assistant",
    })

    await applyAutomaticArchiveRotation(workbook, eventsSheet, auditsSheet)
    const liveEvents = mapEventsWithRowNumbers(eventsSheet).map(({ event }) => event)
    rebuildVisibleWorkbookSheets(workbook, liveEvents)

    await workbook.xlsx.writeFile(EXCEL_FILE_PATH)
    return appointment
  })
}

export async function updateAppointmentStatus(
  id: string,
  status: AppointmentStatus,
  options: UpdateAppointmentOptions = {}
) {
  if (canAttemptPrisma()) {
    try {
      const prisma = getPrismaClient()
      const appointment = await prisma.appointment.findUnique({ where: { id } })

      if (!appointment) {
        throw new Error("Appointment not found")
      }

      const currentRecord = toRecord(appointment)
      assertAllowedStatusTransition(currentRecord.status, status)

      if (status !== AppointmentStatus.cancelled) {
        await ensureNoConflict(
          prisma,
          { date: appointment.slotDate.toISOString().slice(0, 10), time: appointment.slotTime },
          appointment.id
        )
      }

      const updated = await prisma.appointment.update({
        where: { id },
        data: {
          status: toPrismaStatus(status),
          requiresFinalConfirmation: status === AppointmentStatus.pending_confirmation,
          notes: withFinalValidationMarker(
            options.notes ?? appointment.notes,
            status === AppointmentStatus.final_validated
          ),
          calendarEventId: options.calendarEventId ?? appointment.calendarEventId,
        },
      })

      let auditAction: AuditAction = AuditAction.STATUS_UPDATED
      if (status === AppointmentStatus.cancelled) {
        auditAction = AuditAction.CANCELLED
      } else if (status === AppointmentStatus.pending_confirmation) {
        auditAction = AuditAction.REOPENED
      }

      await recordAudit(prisma, updated.id, auditAction, options.actor, {
        previousStatus: appointment.status,
        newStatus: status,
        requestedStatus: status,
      })

      if (options.notes && options.notes !== appointment.notes) {
        await recordAudit(prisma, updated.id, AuditAction.NOTE_UPDATED, options.actor, undefined, options.notes)
      }

      return toRecord(updated)
    } catch (error) {
      if (!isPrismaConnectionFailure(error)) {
        throw error
      }
      registerPrismaFailure(error)
    }
  }

  return withExcelLock(async () => {
    const { workbook, eventsSheet, auditsSheet } = await loadWorkbook()
    const events: ExcelEventRow[] = []

    eventsSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return
      }
      const event = mapEventRow(row)
      if (event) {
        events.push(event)
      }
    })

    const current = buildCurrentRecords(events)
    const target = current.find((appointment) => appointment.id === id)
    if (!target) {
      throw new Error("Appointment not found")
    }

    assertAllowedStatusTransition(target.status, status)

    if (status !== AppointmentStatus.cancelled) {
      ensureNoConflictInRecords(current, target.slot, id)
    }

    const updated: AppointmentRecord = {
      ...target,
      status,
      requiresFinalConfirmation: status === AppointmentStatus.pending_confirmation,
      notes: options.notes ? normalizeText(options.notes) ?? undefined : target.notes,
      calendarEventId: options.calendarEventId !== undefined ? options.calendarEventId ?? undefined : target.calendarEventId,
      updatedAt: new Date().toISOString(),
    }

    const auditAction =
      status === AppointmentStatus.cancelled
        ? AuditAction.CANCELLED
        : status === AppointmentStatus.pending_confirmation
          ? AuditAction.REOPENED
          : AuditAction.STATUS_UPDATED

    const eventRow = recordToEventRow(updated, auditAction, options.actor, {
      previousStatus: target.status,
      newStatus: status,
    })

    appendEventRow(eventsSheet, eventRow)
    appendAuditRow(auditsSheet, updated.id, auditAction, options.actor, options.notes, {
      previousStatus: target.status,
      newStatus: status,
    })

    await applyAutomaticArchiveRotation(workbook, eventsSheet, auditsSheet)
    const liveEvents = mapEventsWithRowNumbers(eventsSheet).map(({ event }) => event)
    rebuildVisibleWorkbookSheets(workbook, liveEvents)

    await workbook.xlsx.writeFile(EXCEL_FILE_PATH)
    return updated
  })
}

export async function setCalendarEventId(id: string, calendarEventId: string | null, actor?: string) {
  if (canAttemptPrisma()) {
    try {
      const prisma = getPrismaClient()
      const appointment = await prisma.appointment.update({
        where: { id },
        data: {
          calendarEventId,
        },
      })

      await recordAudit(prisma, id, AuditAction.CALENDAR_SYNCED, actor, {
        calendarEventId,
      })

      return toRecord(appointment)
    } catch (error) {
      if (!isPrismaConnectionFailure(error)) {
        throw error
      }
      registerPrismaFailure(error)
    }
  }

  return withExcelLock(async () => {
    const { workbook, eventsSheet, auditsSheet } = await loadWorkbook()
    const events: ExcelEventRow[] = []

    eventsSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return
      }
      const event = mapEventRow(row)
      if (event) {
        events.push(event)
      }
    })

    const current = buildCurrentRecords(events)
    const target = current.find((appointment) => appointment.id === id)
    if (!target) {
      throw new Error("Appointment not found")
    }

    const updated: AppointmentRecord = {
      ...target,
      calendarEventId: calendarEventId ?? undefined,
      updatedAt: new Date().toISOString(),
    }

    const eventRow = recordToEventRow(updated, AuditAction.CALENDAR_SYNCED, actor, {
      calendarEventId,
    })

    appendEventRow(eventsSheet, eventRow)
    appendAuditRow(auditsSheet, updated.id, AuditAction.CALENDAR_SYNCED, actor, undefined, {
      calendarEventId,
    })

    await applyAutomaticArchiveRotation(workbook, eventsSheet, auditsSheet)
    const liveEvents = mapEventsWithRowNumbers(eventsSheet).map(({ event }) => event)
    rebuildVisibleWorkbookSheets(workbook, liveEvents)

    await workbook.xlsx.writeFile(EXCEL_FILE_PATH)
    return updated
  })
}
