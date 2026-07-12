import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { z } from "zod"

import { listAppointmentsForDate } from "@/lib/appointments"
import { checkRateLimit, getClientIdentifier, rateLimitHeaders } from "@/lib/rate-limit"
import { getAvailabilityForDate, getSchedulingConfig } from "@/lib/scheduling"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const querySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
})

export async function GET(request: NextRequest) {
  const rateLimit = checkRateLimit(`availability:${getClientIdentifier(request)}`, {
    limit: 60,
    windowMs: 10 * 60 * 1000,
  })

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { message: "Trop de vérifications de disponibilité. Merci de réessayer dans quelques minutes." },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    )
  }

  const { searchParams } = new URL(request.url)
  const date = searchParams.get("date") ?? ""
  const parsed = querySchema.safeParse({ date })

  if (!parsed.success) {
    return NextResponse.json({ message: "La date demandée est invalide." }, { status: 400 })
  }

  try {
    const appointments = await listAppointmentsForDate(date)
    const takenTimes = appointments
      .filter((appointment) => appointment.status !== "cancelled")
      .map((appointment) => appointment.slot.time)
      .sort()
    const config = getSchedulingConfig()
    const availability = getAvailabilityForDate(date, takenTimes, config)

    return NextResponse.json({
      date,
      status: availability.status,
      availableTimes: availability.availableTimes,
      takenTimes,
      config: {
        timeZone: config.timeZone,
        startTime: config.startTime,
        endTime: config.endTime,
        slotDurationMinutes: config.slotDurationMinutes,
        openWeekdays: config.openWeekdays,
      },
    })
  } catch (error) {
    console.error("Failed to load availability", error)
    return NextResponse.json({ message: "Les disponibilités ne peuvent pas être chargées pour le moment." }, { status: 500 })
  }
}
