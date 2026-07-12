import { NextResponse } from "next/server"
import { z } from "zod"

import { createAppointmentRequestSchema } from "@/lib/appointment-request"
import {
  AppointmentConflictError,
  AppointmentValidationError,
  type AppointmentInput,
  createAppointment,
} from "@/lib/appointments"
import { publishAppointmentEvent } from "@/lib/pusher-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const payload = await request.json()
    const validated = createAppointmentRequestSchema.parse(payload) as AppointmentInput
    const appointment = await createAppointment(validated, {
      actor: "secretariat",
      source: "secretariat",
    })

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

    console.error("Failed to create manual appointment", error)
    return NextResponse.json({ message: "Le rendez-vous ne peut pas être ajouté pour le moment." }, { status: 500 })
  }
}
