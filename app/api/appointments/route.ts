import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { z } from "zod"

import {
  AppointmentStatus,
  AppointmentConflictError,
  AppointmentTransitionError,
  AppointmentValidationError,
  type AppointmentInput,
  createAppointment,
  listAppointments,
  setCalendarEventId,
  updateAppointmentStatus,
} from "@/lib/appointments"
import { createAppointmentRequestSchema } from "@/lib/appointment-request"
import { deleteCalendarEvent, upsertCalendarEvent } from "@/lib/calendar"
import { publishAppointmentEvent } from "@/lib/pusher-server"
import { checkRateLimit, getClientIdentifier, rateLimitHeaders } from "@/lib/rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const statusEnum = z.enum([
  AppointmentStatus.pending_confirmation,
  AppointmentStatus.confirmed,
  AppointmentStatus.scheduled,
  AppointmentStatus.final_validated,
  AppointmentStatus.cancelled,
])

const updateSchema = z.object({
  id: z.string().uuid(),
  status: statusEnum,
  notes: z.string().max(500).optional(),
})

export async function GET() {
  try {
    const appointments = await listAppointments()
    return NextResponse.json({ appointments })
  } catch (error) {
    console.error("Failed to list appointments", error)
    return NextResponse.json({ message: "Les rendez-vous ne peuvent pas être chargés pour le moment." }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const rateLimit = checkRateLimit(`appointments:create:${getClientIdentifier(request)}`, {
    limit: 6,
    windowMs: 10 * 60 * 1000,
  })

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { message: "Trop de demandes de rendez-vous. Merci de reessayer dans quelques minutes.", code: "rate_limited" },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    )
  }

  try {
    const payload = await request.json()
    const validated = createAppointmentRequestSchema.parse(payload) as AppointmentInput
    const appointment = await createAppointment(validated, { actor: "assistant", source: "assistant" })
    publishAppointmentEvent("created", { appointment }).catch((eventError) =>
      console.error("Realtime event failed", eventError)
    )
    return NextResponse.json({ appointment }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { message: "Les informations du rendez-vous sont incomplètes ou invalides.", issues: error.flatten() },
        { status: 400 }
      )
    }
    if (error instanceof AppointmentValidationError) {
      return NextResponse.json({ message: error.message, code: error.code }, { status: 400 })
    }
    if (error instanceof AppointmentConflictError) {
      return NextResponse.json(
        { message: error.message, code: "slot_conflict", slot: error.slot },
        { status: 409 }
      )
    }
    console.error("Failed to create appointment", error)
    return NextResponse.json({ message: "La demande de rendez-vous ne peut pas être enregistrée pour le moment." }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const payload = await request.json()
    const validated = updateSchema.parse(payload)
    const appointment = await updateAppointmentStatus(validated.id, validated.status, {
      notes: validated.notes,
      actor: "secretariat",
    })

    let syncedAppointment = appointment

    try {
      if (
        appointment.status === AppointmentStatus.confirmed ||
        appointment.status === AppointmentStatus.scheduled ||
        appointment.status === AppointmentStatus.final_validated
      ) {
        const syncResult = await upsertCalendarEvent(appointment)
        if (syncResult?.eventId && syncResult.eventId !== appointment.calendarEventId) {
          syncedAppointment = await setCalendarEventId(appointment.id, syncResult.eventId, "calendar")
        }
      }

      if (
        (appointment.status === AppointmentStatus.cancelled ||
          appointment.status === AppointmentStatus.pending_confirmation) &&
        appointment.calendarEventId
      ) {
        await deleteCalendarEvent(appointment.calendarEventId)
        syncedAppointment = await setCalendarEventId(appointment.id, null, "calendar")
      }
    } catch (calendarError) {
      console.error("Calendar sync failed", calendarError)
    }

    publishAppointmentEvent("updated", { appointment: syncedAppointment }).catch((eventError) =>
      console.error("Realtime event failed", eventError)
    )

    return NextResponse.json({ appointment: syncedAppointment })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { message: "La demande sélectionnée ou le nouveau statut est invalide.", issues: error.flatten() },
        { status: 400 }
      )
    }

    if (error instanceof Error && error.message.includes("Appointment not found")) {
      return NextResponse.json({ message: "Demande introuvable." }, { status: 404 })
    }

    if (error instanceof AppointmentTransitionError) {
      return NextResponse.json(
        { message: error.message, code: "invalid_status_transition" },
        { status: 400 }
      )
    }

    console.error("Failed to update appointment", error)
    return NextResponse.json({ message: "La demande ne peut pas être mise à jour pour le moment." }, { status: 500 })
  }
}
