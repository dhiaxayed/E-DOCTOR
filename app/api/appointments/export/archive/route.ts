import { NextResponse } from "next/server"

import { exportTimestampedArchiveSnapshot } from "@/lib/appointments"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const backup = await exportTimestampedArchiveSnapshot()

    return new NextResponse(backup.buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${backup.filename}"`,
        "Content-Length": String(backup.buffer.byteLength),
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("Failed to create registry backup", error)
    return NextResponse.json({ message: "La copie de sécurité ne peut pas être créée pour le moment." }, { status: 500 })
  }
}
