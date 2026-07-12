import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

let hasWarnedMissingCredentials = false

const unauthorizedResponse = () =>
  new NextResponse("Authentification requise", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Secretariat", charset="UTF-8"',
      "Cache-Control": "no-store",
    },
  })

const isProtectedPath = (request: NextRequest) => {
  const pathname = request.nextUrl.pathname

  if (pathname.startsWith("/secretariat")) {
    return true
  }

  if (pathname.startsWith("/api/appointments/audits")) {
    return true
  }

  if (pathname.startsWith("/api/appointments/export")) {
    return true
  }

  if (pathname.startsWith("/api/appointments/manual")) {
    return true
  }

  if (pathname === "/api/appointments" && request.method !== "POST") {
    return true
  }

  return false
}

export function proxy(request: NextRequest) {
  if (!isProtectedPath(request)) {
    return NextResponse.next()
  }

  const basicUser = process.env.SECRETARIAT_BASIC_USER
  const basicPass = process.env.SECRETARIAT_BASIC_PASS

  if (!basicUser || !basicPass) {
    if (!hasWarnedMissingCredentials) {
      console.warn(
        "⚠️ SECRETARIAT_BASIC_USER ou SECRETARIAT_BASIC_PASS non definis. Les routes secretariat sont bloquees."
      )
      hasWarnedMissingCredentials = true
    }
    return NextResponse.json(
      {
        message:
          "Configuration secretariat manquante. Definir SECRETARIAT_BASIC_USER et SECRETARIAT_BASIC_PASS.",
      },
      { status: 503 }
    )
  }

  const authHeader = request.headers.get("authorization")
  if (authHeader?.startsWith("Basic ")) {
    const encodedCredentials = authHeader.split(" ")[1]
    try {
      const decoded = atob(encodedCredentials)
      const separatorIndex = decoded.indexOf(":")
      const user = separatorIndex >= 0 ? decoded.slice(0, separatorIndex) : ""
      const pass = separatorIndex >= 0 ? decoded.slice(separatorIndex + 1) : ""
      if (user === basicUser && pass === basicPass) {
        return NextResponse.next()
      }
    } catch (error) {
      console.error("Echec du decodage Basic Auth", error)
    }
  }

  return unauthorizedResponse()
}

export const config = {
  matcher: ["/secretariat/:path*", "/api/appointments/:path*"],
}
