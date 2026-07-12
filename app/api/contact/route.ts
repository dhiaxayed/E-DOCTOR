import { type NextRequest, NextResponse } from "next/server"
import nodemailer from "nodemailer"
import { z } from "zod"

import { checkRateLimit, getClientIdentifier, rateLimitHeaders } from "@/lib/rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const GMAIL_SENDER_EMAIL = process.env.GMAIL_SENDER_EMAIL?.trim()
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "")
const MAIL_CONFIGURED = Boolean(GMAIL_SENDER_EMAIL && GMAIL_APP_PASSWORD)

const CABINET_NAME = "Cabinet de psychologie"
const DOCTOR_NAME = "Dr Nourhaine Ben Said ElMeddeb"
const DOCTOR_TITLE = "Psychologue clinicienne"
const DOCTOR_PHONE = "+216 95 836 437"
const DOCTOR_ADDRESS = "Centre El Amen Medical, 5eme etage, App. 9, Menzel Temime"

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (value) => {
      if (typeof value !== "string") {
        return undefined
      }

      const trimmed = value.trim()
      return trimmed.length > 0 ? trimmed : undefined
    },
    z.string().max(max).optional()
  )

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  phone: optionalTrimmedString(40).refine(
    (value) => !value || /^\+?[\d\s().-]{6,}$/.test(value),
    "Numero de telephone invalide"
  ),
  subject: optionalTrimmedString(160),
  message: z.string().trim().min(10).max(2000),
})

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPE_MAP[character] ?? character)
}

function sanitizeHeaderValue(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim()
}

function formatMessageHtml(value: string) {
  return escapeHtml(value).replace(/\n/g, "<br>")
}

function getTransporter() {
  if (!MAIL_CONFIGURED) {
    return null
  }

  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: GMAIL_SENDER_EMAIL,
      pass: GMAIL_APP_PASSWORD,
    },
  })
}

function renderEmailLayout({
  title,
  intro,
  content,
  note,
}: {
  title: string
  intro: string
  content: string
  note?: string
}) {
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#f1f5f9;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;background:#ffffff;border:1px solid #dbeafe;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px;background:#1e3a8a;color:#ffffff;">
                <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:.82;">${CABINET_NAME}</div>
                <h1 style="margin:8px 0 0;font-size:22px;line-height:1.25;font-weight:700;">${escapeHtml(title)}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px;">
                <p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:#334155;">${escapeHtml(intro)}</p>
                ${content}
                ${
                  note
                    ? `<div style="margin-top:22px;padding:14px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;color:#1e3a8a;font-size:14px;line-height:1.6;">${escapeHtml(
                        note
                      )}</div>`
                    : ""
                }
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;color:#64748b;font-size:13px;line-height:1.6;">
                <strong style="color:#334155;">${DOCTOR_NAME}</strong><br>
                ${DOCTOR_TITLE}<br>
                ${DOCTOR_ADDRESS}<br>
                Tel : ${DOCTOR_PHONE}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function renderContactEmail({
  name,
  email,
  phone,
  subject,
  message,
}: {
  name: string
  email: string
  phone?: string
  subject: string
  message: string
}) {
  const rows = [
    ["Patient", name],
    ["Email", email],
    ["Telephone", phone],
    ["Sujet", subject],
  ].filter(([, value]) => Boolean(value))

  const content = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin:0 0 18px;">
      ${rows
        .map(
          ([label, value]) => `
            <tr>
              <td style="width:130px;padding:10px 0;color:#64748b;font-size:14px;border-bottom:1px solid #e2e8f0;">${label}</td>
              <td style="padding:10px 0;color:#0f172a;font-size:14px;border-bottom:1px solid #e2e8f0;font-weight:600;">${escapeHtml(
                value ?? ""
              )}</td>
            </tr>`
        )
        .join("")}
    </table>
    <div style="padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;color:#334155;font-size:15px;line-height:1.7;">
      ${formatMessageHtml(message)}
    </div>
  `

  return renderEmailLayout({
    title: "Nouveau message de contact",
    intro: "Une nouvelle demande vient d'etre envoyee depuis le site du cabinet.",
    content,
    note: "Action recommandee : repondre au patient ou le rappeler des que possible.",
  })
}

function renderPatientConfirmationEmail({
  name,
  subject,
}: {
  name: string
  subject: string
}) {
  const content = `
    <div style="padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;color:#334155;font-size:15px;line-height:1.7;">
      Bonjour ${escapeHtml(name)},<br><br>
      Votre message concernant <strong>${escapeHtml(subject)}</strong> a bien ete recu.
      Le cabinet reviendra vers vous dans les meilleurs delais.
    </div>
  `

  return renderEmailLayout({
    title: "Message bien recu",
    intro: "Merci pour votre message.",
    content,
    note: "En cas d'urgence ou de danger immediat, contactez les urgences locales.",
  })
}

function contactText({
  name,
  email,
  phone,
  subject,
  message,
}: {
  name: string
  email: string
  phone?: string
  subject: string
  message: string
}) {
  return [
    "Nouveau message de contact",
    "",
    `Patient: ${name}`,
    `Email: ${email}`,
    phone ? `Telephone: ${phone}` : null,
    `Sujet: ${subject}`,
    "",
    message,
  ]
    .filter(Boolean)
    .join("\n")
}

export async function POST(request: NextRequest) {
  const rateLimit = checkRateLimit(`contact:${getClientIdentifier(request)}`, {
    limit: 5,
    windowMs: 10 * 60 * 1000,
  })

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Trop de demandes. Merci de reessayer dans quelques minutes." },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    )
  }

  try {
    const body = await request.json()
    const parsed = contactSchema.parse(body)
    const { name, email, phone, message } = parsed
    const subject = sanitizeHeaderValue(parsed.subject ?? "Demande de contact")
    const transporter = getTransporter()

    if (!transporter) {
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { error: "Le service de contact n'est pas configure." },
          { status: 503 }
        )
      }

      await new Promise((resolve) => setTimeout(resolve, 400))
      return NextResponse.json(
        {
          message: "Message envoye avec succes (mode demo)",
          demo: true,
        },
        { status: 200 }
      )
    }

    const from = `${CABINET_NAME} <${GMAIL_SENDER_EMAIL}>`
    const info = await transporter.sendMail({
      from,
      to: GMAIL_SENDER_EMAIL,
      subject: `Nouveau contact - ${subject}`,
      text: contactText({ name, email, phone, subject, message }),
      html: renderContactEmail({ name, email, phone, subject, message }),
      replyTo: email,
    })

    try {
      await transporter.sendMail({
        from,
        to: email,
        subject: "Votre message a bien ete recu",
        text: `Bonjour ${name},\n\nVotre message concernant "${subject}" a bien ete recu. Le cabinet reviendra vers vous dans les meilleurs delais.\n\n${DOCTOR_NAME}`,
        html: renderPatientConfirmationEmail({ name, subject }),
      })
    } catch (confirmationError) {
      console.warn("Patient confirmation email failed", confirmationError)
    }

    return NextResponse.json(
      {
        message: "Message envoye avec succes",
        id: info.messageId,
      },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Votre message contient des informations invalides.", issues: error.flatten() },
        { status: 400 }
      )
    }

    console.error("Contact API error:", error)
    return NextResponse.json({ error: "Erreur serveur interne" }, { status: 500 })
  }
}
