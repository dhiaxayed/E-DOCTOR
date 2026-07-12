export interface SchedulingConfig {
  timeZone: string
  startTime: string
  endTime: string
  slotDurationMinutes: number
  openWeekdays: number[]
}

export type AvailabilityStatus = "open" | "closed" | "fully_booked" | "past"

export interface AvailabilityResult {
  status: AvailabilityStatus
  availableTimes: string[]
}

export type SlotValidationCode = "closed_day" | "outside_hours" | "in_past"

export interface SlotValidationResult {
  valid: boolean
  code?: SlotValidationCode
  message?: string
}

const DEFAULT_CONFIG: SchedulingConfig = {
  timeZone: "Europe/Paris",
  startTime: "09:00",
  endTime: "18:00",
  slotDurationMinutes: 60,
  openWeekdays: [1, 2, 3, 4, 5, 6],
}

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/

function parseWeekdays(value?: string | null) {
  if (!value) {
    return DEFAULT_CONFIG.openWeekdays
  }

  const parsed = value
    .split(/[, ]+/)
    .map((entry) => Number(entry))
    .filter((entry) => Number.isInteger(entry) && entry >= 0 && entry <= 6)

  if (parsed.length === 0) {
    return DEFAULT_CONFIG.openWeekdays
  }

  return Array.from(new Set(parsed)).sort((a, b) => a - b)
}

function normalizeTime(value: string | undefined, fallback: string) {
  if (!value || !TIME_REGEX.test(value)) {
    return fallback
  }
  return value
}

export function getSchedulingConfig(): SchedulingConfig {
  const durationFromEnv = Number(process.env.APPOINTMENT_DURATION_MINUTES)
  const slotDurationMinutes =
    Number.isFinite(durationFromEnv) && durationFromEnv > 0 ? durationFromEnv : DEFAULT_CONFIG.slotDurationMinutes

  return {
    timeZone: process.env.APPOINTMENT_TIMEZONE ?? DEFAULT_CONFIG.timeZone,
    startTime: normalizeTime(process.env.APPOINTMENT_START_TIME, DEFAULT_CONFIG.startTime),
    endTime: normalizeTime(process.env.APPOINTMENT_END_TIME, DEFAULT_CONFIG.endTime),
    slotDurationMinutes,
    openWeekdays: parseWeekdays(process.env.APPOINTMENT_WEEKDAYS),
  }
}

export function parseTimeToMinutes(time: string) {
  if (!TIME_REGEX.test(time)) {
    return null
  }

  const [hours, minutes] = time.split(":").map(Number)
  return hours * 60 + minutes
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${String(hours).padStart(2, "0")}:${String(remainingMinutes).padStart(2, "0")}`
}

function getWeekdayIndex(date: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  })
  const label = formatter.format(new Date(`${date}T12:00:00`))
  const mapping: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  }

  return mapping[label] ?? new Date(`${date}T12:00:00`).getDay()
}

export function getCurrentDateTimeInTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date())

  const lookup = parts.reduce<Record<string, string>>((acc, part) => {
    acc[part.type] = part.value
    return acc
  }, {})

  return {
    date: `${lookup.year}-${lookup.month}-${lookup.day}`,
    time: `${lookup.hour}:${lookup.minute}`,
  }
}

export function isWeekdayOpen(date: string, config = getSchedulingConfig()) {
  if (!config.openWeekdays.length) {
    return false
  }

  const weekday = getWeekdayIndex(date, config.timeZone)
  return config.openWeekdays.includes(weekday)
}

export function getTimeSlotsForDate(date: string, config = getSchedulingConfig()) {
  const startMinutes = parseTimeToMinutes(config.startTime)
  const endMinutes = parseTimeToMinutes(config.endTime)

  if (startMinutes === null || endMinutes === null || startMinutes >= endMinutes) {
    return []
  }

  const duration = Math.max(config.slotDurationMinutes, 1)
  const slots: string[] = []

  for (let minutes = startMinutes; minutes + duration <= endMinutes; minutes += duration) {
    slots.push(formatMinutes(minutes))
  }

  return slots
}

export function isSlotInPast(date: string, time: string, config = getSchedulingConfig()) {
  const now = getCurrentDateTimeInTimeZone(config.timeZone)

  if (date < now.date) {
    return true
  }

  if (date === now.date && time <= now.time) {
    return true
  }

  return false
}

export function validateSlot(date: string, time: string, config = getSchedulingConfig()): SlotValidationResult {
  if (!isWeekdayOpen(date, config)) {
    return {
      valid: false,
      code: "closed_day",
      message: "Le cabinet est fermé à cette date. Merci de choisir un autre jour.",
    }
  }

  if (isSlotInPast(date, time, config)) {
    return {
      valid: false,
      code: "in_past",
      message: "Ce créneau est déjà passé. Merci de choisir une date future.",
    }
  }

  const slots = getTimeSlotsForDate(date, config)
  if (!slots.includes(time)) {
    return {
      valid: false,
      code: "outside_hours",
      message: `Les consultations sont disponibles entre ${config.startTime} et ${config.endTime}.`,
    }
  }

  return { valid: true }
}

export function getAvailabilityForDate(
  date: string,
  takenTimes: string[],
  config = getSchedulingConfig()
): AvailabilityResult {
  if (!isWeekdayOpen(date, config)) {
    return { status: "closed", availableTimes: [] }
  }

  const now = getCurrentDateTimeInTimeZone(config.timeZone)
  if (date < now.date) {
    return { status: "past", availableTimes: [] }
  }

  const dailySlots = getTimeSlotsForDate(date, config)
  const availableTimes = dailySlots.filter((time) => !takenTimes.includes(time))
  const filteredTimes =
    date === now.date ? availableTimes.filter((time) => time > now.time) : availableTimes

  if (filteredTimes.length === 0) {
    return { status: "fully_booked", availableTimes: [] }
  }

  return { status: "open", availableTimes: filteredTimes }
}
