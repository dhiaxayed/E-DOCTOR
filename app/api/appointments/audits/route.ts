import { NextResponse } from "next/server"

import { listAppointmentAudits } from "@/lib/appointments"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const limitRaw = searchParams.get("limit")
    const parsed = Number(limitRaw)
    const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 500) : 200

    const audits = await listAppointmentAudits(limit)
    return NextResponse.json({ audits })
  } catch (error) {
    console.error("Failed to load appointment audits", error)
    return NextResponse.json({ message: "L'activité récente ne peut pas être chargée pour le moment." }, { status: 500 })
  }
}
