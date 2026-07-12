import { google } from "googleapis"

import type { AppointmentRecord } from "@/lib/appointments"

const CALENDAR_ID = process.env.GOOGLE_CALENDAR_ID
const SERVICE_ACCOUNT_EMAIL = process.env.GOOGLE_CLIENT_EMAIL
const SERVICE_ACCOUNT_KEY = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n")
const TIMEZONE = process.env.APPOINTMENT_TIMEZONE ?? "Europe/Paris"
const DURATION_MINUTES = Number.isFinite(Number(process.env.APPOINTMENT_DURATION_MINUTES))
  ? Math.max(Number(process.env.APPOINTMENT_DURATION_MINUTES), 1)
  : 60

function isCalendarEnabled() {
  return Boolean(CALENDAR_ID && SERVICE_ACCOUNT_EMAIL && SERVICE_ACCOUNT_KEY)
}

function getCalendarClient() {
  if (!isCalendarEnabled()) {
    throw new Error("Google Calendar is not configured")
  }

  const auth = new google.auth.JWT({
    email: SERVICE_ACCOUNT_EMAIL,
    key: SERVICE_ACCOUNT_KEY,
    scopes: ["https://www.googleapis.com/auth/calendar"],
  })

  return google.calendar({ version: "v3", auth })
}

function computeEventTimes(slot: AppointmentRecord["slot"]) {
  const [year, month, day] = slot.date.split("-").map(Number)
  const [hour, minute] = slot.time.split(":").map(Number)
  const end = new Date(Date.UTC(year, month - 1, day, hour, minute + DURATION_MINUTES))
  const endDateTime = `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, "0")}-${String(
    end.getUTCDate()
  ).padStart(2, "0")}T${String(end.getUTCHours()).padStart(2, "0")}:${String(end.getUTCMinutes()).padStart(
    2,
    "0"
  )}:00`

  return {
    start: {
      dateTime: `${slot.date}T${slot.time}:00`,
      timeZone: TIMEZONE,
    },
    end: {
      dateTime: endDateTime,
      timeZone: TIMEZONE,
    },
  }
}

export interface CalendarSyncResult {
  eventId: string | null
  created: boolean
  updated: boolean
}

export async function upsertCalendarEvent(appointment: AppointmentRecord): Promise<CalendarSyncResult | null> {
  if (!isCalendarEnabled()) {
    return null
  }

  const calendar = getCalendarClient()
  const times = computeEventTimes(appointment.slot)

  const event = {
    summary: `RDV - ${appointment.patientName}`,
    description: [
      appointment.reason ? `Motif: ${appointment.reason}` : null,
      appointment.notes ? `Notes: ${appointment.notes}` : null,
      appointment.contactPhone ? `Téléphone: ${appointment.contactPhone}` : null,
      appointment.contactEmail ? `Email: ${appointment.contactEmail}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    start: times.start,
    end: times.end,
    attendees: [
      appointment.contactEmail
        ? {
            email: appointment.contactEmail,
            displayName: appointment.patientName,
          }
        : undefined,
    ].filter(Boolean) as Array<{ email: string; displayName: string }>,
  }

  if (appointment.calendarEventId) {
    const response = await calendar.events.patch({
      calendarId: CALENDAR_ID!,
      eventId: appointment.calendarEventId,
      requestBody: event,
    })

    return {
      eventId: response.data.id ?? appointment.calendarEventId,
      created: false,
      updated: true,
    }
  }

  const response = await calendar.events.insert({
    calendarId: CALENDAR_ID!,
    requestBody: event,
  })

  return {
    eventId: response.data.id ?? null,
    created: true,
    updated: false,
  }
}

export async function deleteCalendarEvent(eventId: string) {
  if (!isCalendarEnabled()) {
    return
  }

  const calendar = getCalendarClient()
  await calendar.events.delete({
    calendarId: CALENDAR_ID!,
    eventId,
  })
}

export function calendarStatus() {
  return {
    enabled: isCalendarEnabled(),
    calendarId: CALENDAR_ID,
  }
}
