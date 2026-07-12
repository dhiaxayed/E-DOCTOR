import { NextResponse } from "next/server"

import { exportSharedWorkbookSnapshot } from "@/lib/appointments"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const content = await exportSharedWorkbookSnapshot()
    const filename = "registre-courant.xlsx"

    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(content.byteLength),
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("Failed to export appointments workbook", error)
    return NextResponse.json({ message: "Le registre courant ne peut pas être téléchargé pour le moment." }, { status: 500 })
  }
}
