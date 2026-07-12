import { z } from "zod"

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

export const createAppointmentRequestSchema = z
  .object({
    patientName: z.string().trim().min(2).max(120),
    contactPhone: z.preprocess(
      (value) => {
        if (typeof value !== "string") {
          return undefined
        }

        const trimmed = value.trim()
        return trimmed.length > 0 ? trimmed : undefined
      },
      z.string().min(6).max(40).regex(/^\+?[\d\s().-]{6,}$/, "Format de téléphone invalide").optional()
    ),
    contactEmail: z.preprocess(
      (value) => {
        if (typeof value !== "string") {
          return undefined
        }

        const trimmed = value.trim()
        return trimmed.length > 0 ? trimmed : undefined
      },
      z.string().email().max(254).optional()
    ),
    reason: optionalTrimmedString(500),
    notes: optionalTrimmedString(500),
    slot: z.object({
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
      time: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in HH:mm 24h format"),
    }),
  })
  .superRefine((value, context) => {
    if (!value.contactEmail && !value.contactPhone) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["contact"],
        message: "A phone number or email address is required",
      })
    }
  })
