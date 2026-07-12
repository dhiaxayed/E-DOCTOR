"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  CalendarCheck,
  HelpCircle,
  Loader2,
  MessageCircle,
  Phone,
  Search,
  Send,
  X,
} from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import type { AppointmentInput, AppointmentRecord } from "@/lib/appointments"

const createId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/
const EMAIL_REGEX = /[^\s@]+@[^\s@]+\.[^\s@]+/
const PHONE_REGEX = /(\+?\d[\d\s().-]{5,}\d)/
const MAX_SUGGESTIONS = 6
const MAX_INPUT_LENGTH = 700
const DATE_ANYWHERE_REGEX = /(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}(?:[/-]\d{2,4})?)/
const TIME_ANYWHERE_REGEX = /\b([01]?\d|2[0-3])(?::|h)([0-5]\d)?\b/i
const GREETING_MESSAGE =
  "Bonjour, je suis l'assistante virtuelle du cabinet. Je peux répondre à une question, vérifier les disponibilités ou préparer une demande de rendez-vous pour le secrétariat. Comment puis-je vous aider ?"

const CABINET = {
  doctor: "Dr Nourhaine Ben Said ElMeddeb",
  phone: "+216 95 836 437",
  address: "Centre El Amen Médical, 5e étage, App. 9, Menzel Temime",
}

interface AvailabilityResponse {
  date: string
  status: "open" | "closed" | "fully_booked" | "past"
  availableTimes: string[]
  takenTimes: string[]
  config: {
    timeZone: string
    startTime: string
    endTime: string
    slotDurationMinutes: number
    openWeekdays: number[]
  }
}

interface ChatMessage {
  id: string
  role: "bot" | "user"
  content: string
}

interface LlmMessage {
  role: "user" | "assistant"
  content: string
}

type ConversationStep =
  | "idle"
  | "collectName"
  | "collectContact"
  | "collectReason"
  | "collectDate"
  | "collectTime"
  | "confirmation"

type QuickAction =
  | "book"
  | "availability"
  | "question"
  | "contact"
  | "confirm"
  | "changeDate"
  | "changeTime"
  | "cancel"
  | `time:${string}`

type PatientIntent =
  | "emergency"
  | "booking"
  | "availability"
  | "contact"
  | "reschedule"
  | "thanks"
  | "greeting"
  | "question"

interface DraftAppointment {
  patientName?: string
  contactPhone?: string
  contactEmail?: string
  reason?: string
  notes?: string
  slot?: AppointmentInput["slot"]
}

interface QuickActionItem {
  action: QuickAction
  label: string
  icon: typeof CalendarCheck
}

const pad2 = (value: number) => String(value).padStart(2, "0")

const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`

const WEEKDAY_INDEX_BY_NAME: Record<string, number> = {
  dimanche: 0,
  lundi: 1,
  mardi: 2,
  mercredi: 3,
  jeudi: 4,
  vendredi: 5,
  samedi: 6,
}

const normalizeDateInput = (value: string): string | null => {
  const raw = value.trim().toLowerCase()
  const searchable = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  if (["aujourd'hui", "aujourdhui", "today"].includes(raw)) {
    return toIsoDate(today)
  }

  if (/\b(aujourd'hui|aujourdhui|today)\b/i.test(raw)) {
    return toIsoDate(today)
  }

  if (["demain", "tomorrow"].includes(raw)) {
    const next = new Date(today)
    next.setDate(next.getDate() + 1)
    return toIsoDate(next)
  }

  if (/\b(demain|tomorrow)\b/i.test(raw)) {
    const next = new Date(today)
    next.setDate(next.getDate() + 1)
    return toIsoDate(next)
  }

  if (["apres-demain", "apres demain", "après-demain", "après demain"].includes(raw)) {
    const next = new Date(today)
    next.setDate(next.getDate() + 2)
    return toIsoDate(next)
  }

  if (/\b(apres-demain|apres demain|après-demain|après demain)\b/i.test(raw)) {
    const next = new Date(today)
    next.setDate(next.getDate() + 2)
    return toIsoDate(next)
  }

  const weekdayMatch = searchable.match(/\b(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)\b/)
  if (weekdayMatch?.[1]) {
    const targetDay = WEEKDAY_INDEX_BY_NAME[weekdayMatch[1]]
    const next = new Date(today)
    let delta = (targetDay - today.getDay() + 7) % 7
    if (delta === 0 || /\b(prochain|suivant)\b/i.test(searchable)) {
      delta += 7
    }
    next.setDate(today.getDate() + delta)
    return toIsoDate(next)
  }

  if (DATE_REGEX.test(raw)) {
    return raw
  }

  const slashOrDash = raw.match(/^(\d{2})[/-](\d{2})(?:[/-](\d{2,4}))?$/)
  if (slashOrDash) {
    const day = Number(slashOrDash[1])
    const month = Number(slashOrDash[2])
    const year = slashOrDash[3]
      ? Number(slashOrDash[3].length === 2 ? `20${slashOrDash[3]}` : slashOrDash[3])
      : today.getFullYear()

    const candidate = new Date(year, month - 1, day)
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    ) {
      return toIsoDate(candidate)
    }
  }

  const embedded = raw.match(DATE_ANYWHERE_REGEX)
  if (embedded?.[1]) {
    return normalizeDateInput(embedded[1])
  }

  return null
}

const normalizeTimeInput = (value: string): string | null => {
  const raw = value.trim().toLowerCase()

  if (TIME_REGEX.test(raw)) {
    return raw
  }

  const hFormat = raw.match(/^([01]?\d|2[0-3])h([0-5]\d)?$/)
  if (hFormat) {
    const hour = Number(hFormat[1])
    const minute = Number(hFormat[2] ?? "0")
    return `${pad2(hour)}:${pad2(minute)}`
  }

  const embedded = raw.match(TIME_ANYWHERE_REGEX)
  if (embedded) {
    const hour = Number(embedded[1])
    const minute = Number(embedded[2] ?? "0")
    return `${pad2(hour)}:${pad2(minute)}`
  }

  return null
}

const parseConfirmation = (value: string): "yes" | "no" | null => {
  const normalized = value.trim().toLowerCase()
  if (/(^|\s)(oui|yes|ok|d'accord|dac|go|valide|confirme|c'est bon)(\s|$)/i.test(normalized)) {
    return "yes"
  }
  if (/(^|\s)(non|no|annule|stop|pas maintenant|plus tard)(\s|$)/i.test(normalized)) {
    return "no"
  }
  return null
}

const normalizeForIntent = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")

const isBookingIntent = (value: string) =>
  /\b(rdv|rendez\s?vous|prendre\s+(un\s+)?rendez\s?vous|réserver|reserver|réservation|reservation|créneau|creneau|rappel|me rappeler|être rappelé|etre rappele)\b/i.test(
    normalizeForIntent(value)
  )

const isAvailabilityIntent = (value: string) =>
  /\b(disponibilites?|dispo|horaires?\s+libres?|creneaux?\s+libres?|places?\s+libres?|quand\s+est\s+ce\s+possible)\b/i.test(
    normalizeForIntent(value)
  )

const isEmergencyMessage = (value: string) =>
  /\b(suicide|suicidaire|me tuer|mourir|danger immediat|urgence|violence|agression|overdose|automutilation|me faire du mal|faire du mal)\b/i.test(
    normalizeForIntent(value)
  )

const isPauseMessage = (value: string) =>
  /\b(stop|annuler|annule|pas maintenant|plus tard|je ne veux pas reserver|je ne veux pas de rdv|pas de rendez vous)\b/i.test(
    normalizeForIntent(value)
  )

const isBookingDeclineIntent = (value: string) =>
  /\b(je veux juste poser une question|question seulement|pas de rdv|pas de rendez vous|pas maintenant|je ne veux pas reserver)\b/i.test(
    normalizeForIntent(value)
  )

const isGreetingMessage = (value: string) =>
  /^\s*(salut|bonjour|bonsoir|hello|hi|coucou)\s*[!.?]*\s*$/i.test(normalizeForIntent(value))

const isLikelyQuestion = (value: string) =>
  value.includes("?") ||
  /^(comment|combien|quand|ou|est-ce|puis-je|peut-on|quelle|quel|quels|quelles|est ce que|pouvez vous)\b/i.test(
    normalizeForIntent(value)
  )

const detectPatientIntent = (value: string): PatientIntent => {
  const normalized = normalizeForIntent(value)

  if (isEmergencyMessage(value)) return "emergency"
  if (isGreetingMessage(value)) return "greeting"
  if (/\b(merci|thanks|parfait|super|ok merci)\b/i.test(normalized)) return "thanks"
  if (isBookingDeclineIntent(value)) return "question"
  if (/\b(deplacer|reporter|changer|annuler|decommander|modifier).*\b(rdv|rendez vous|creneau|consultation)\b/i.test(normalized)) {
    return "reschedule"
  }
  if (isAvailabilityIntent(value)) return "availability"
  if (/\b(contact|telephone|appeler|secretariat|secretaire|adresse|localisation|venir)\b/i.test(normalized)) return "contact"
  if (
    isBookingIntent(value) ||
    /\b(j ai besoin|je souhaite|j aimerais|je voudrais|je veux).*\b(parler|consulter|rendez vous|rdv|psychologue|consultation|seance)\b/i.test(
      normalized
    )
  ) {
    return "booking"
  }

  return "question"
}

const formatTimeList = (times: string[]) => {
  if (times.length === 0) return ""
  const preview = times.slice(0, MAX_SUGGESTIONS).join(", ")
  return times.length > MAX_SUGGESTIONS ? `${preview}...` : preview
}

const formatDate = (isoDate: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${isoDate}T12:00:00`))

const formatWeekdays = (days: number[]) => {
  const labels = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"]
  return days.map((day) => labels[day] ?? String(day)).join(", ")
}

const extractContactInfo = (value: string) => {
  const emailMatch = value.match(EMAIL_REGEX)
  const phoneMatch = value.match(PHONE_REGEX)
  return {
    email: emailMatch?.[0]?.trim(),
    phone: phoneMatch?.[0]?.trim(),
  }
}

const cleanInlinePatientName = (value: string) =>
  value
    .replace(EMAIL_REGEX, "")
    .replace(PHONE_REGEX, "")
    .split(/\b(?:tel|téléphone|telephone|mail|email|e-mail|pour|rdv|rendez|demain|aujourd'hui|aujourdhui|après|apres|le\s+\d{1,2})\b/i)[0]
    .replace(/[,;].*$/g, "")
    .replace(/\s+/g, " ")
    .trim()

const inferName = (value: string) => {
  const explicit = value.match(/(?:je m'appelle|moi c'est|mon nom est|nom[:\s]*)(.+)$/i)?.[1]?.trim()
  const candidate = cleanInlinePatientName(explicit ?? value.trim())
  const normalized = normalizeForIntent(candidate)

  if (
    candidate.length < 2 ||
    EMAIL_REGEX.test(candidate) ||
    PHONE_REGEX.test(candidate) ||
    isBookingIntent(candidate) ||
    isAvailabilityIntent(candidate) ||
    /\b(stress|angoisse|anxiete|deprime|triste|mal etre|besoin|question|contact|secretariat)\b/i.test(normalized)
  ) {
    return null
  }

  return candidate.slice(0, 120)
}

const cleanReasonCandidate = (value: string) =>
  value
    .replace(EMAIL_REGEX, "")
    .replace(PHONE_REGEX, "")
    .replace(DATE_ANYWHERE_REGEX, "")
    .replace(TIME_ANYWHERE_REGEX, "")
    .replace(
      /\b(aujourd'hui|aujourdhui|demain|après-demain|apres-demain|après demain|apres demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|matin|après-midi|apres-midi|soir)\b/gi,
      ""
    )
    .replace(/\b(mon nom est|je m'appelle|moi c'est|tel|téléphone|telephone|mail|email|e-mail)\b.*$/i, "")
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()

const inferReason = (value: string) => {
  if (!value.trim() || isGreetingMessage(value) || isBookingDeclineIntent(value)) {
    return null
  }

  const patterns = [
    /(?:motif\s*:|motif\s+est|c'est pour|ce serait pour|rdv pour|rendez[-\s]?vous pour|consultation pour|séance pour|seance pour|pour)\s+(.+)$/i,
    /(?:je consulte|je veux consulter|j'aimerais consulter|je souhaite consulter|besoin de parler)\s+(?:pour|de)?\s*(.+)$/i,
  ]

  for (const pattern of patterns) {
    const match = value.match(pattern)
    const candidate = match?.[1] ? cleanReasonCandidate(match[1]) : ""
    const normalized = normalizeForIntent(candidate)

    if (
      candidate.length >= 3 &&
      !/\b(rdv|rendez vous|creneau|disponibilite|contact|secretariat|appeler)\b/i.test(normalized)
    ) {
      return candidate.slice(0, 220)
    }
  }

  return null
}

const enrichDraftFromText = (base: DraftAppointment, value: string): DraftAppointment => {
  const contact = extractContactInfo(value)
  const date = normalizeDateInput(value)
  const time = normalizeTimeInput(value)
  const name = inferName(value)
  const reason = inferReason(value)
  const nextDate = date ?? base.slot?.date ?? ""
  const nextTime = time ?? base.slot?.time ?? ""

  return {
    ...base,
    patientName: base.patientName ?? name ?? undefined,
    contactEmail: contact.email ?? base.contactEmail,
    contactPhone: contact.phone ?? base.contactPhone,
    reason: base.reason ?? reason ?? undefined,
    slot: nextDate || nextTime ? { date: nextDate, time: nextTime } : undefined,
  }
}

const buildConfirmationMessage = (draft: DraftAppointment) => {
  const contact = [draft.contactPhone, draft.contactEmail].filter(Boolean).join(" / ")
  return [
    "Je récapitule avant d'enregistrer :",
    `Patient : ${draft.patientName ?? "à préciser"}`,
    `Contact : ${contact || "à préciser"}`,
    `Date : ${draft.slot?.date ? formatDate(draft.slot.date) : "à préciser"}`,
    `Heure : ${draft.slot?.time ?? "à préciser"}`,
    `Motif : ${draft.reason ?? "à préciser avec le secrétariat"}`,
    "Souhaitez-vous que j'envoie cette demande au secrétariat ? Répondez oui pour enregistrer, ou non pour annuler.",
  ].join("\n")
}

const appointmentNudge =
  "Si vous souhaitez avancer, je peux aussi vérifier un créneau et préparer une demande de rendez-vous."

const looksLikeInternalReasoning = (value: string) => {
  const normalized = value.toLowerCase()
  return [
    "okay, the user",
    "the user just",
    "i need to",
    "i should",
    "my response should",
    "as per the instructions",
    "first, i",
    "wait,",
    "guidelines",
    "system prompt",
    "instructions",
    "chain-of-thought",
    "reasoning",
    "hidden reasoning",
    "je dois vérifier",
    "je dois repondre",
    "je dois répondre",
  ].some((pattern) => normalized.includes(pattern))
}

const looksIncompleteAssistantReply = (value: string) => {
  const trimmed = value.trim()
  const normalized = normalizeForIntent(trimmed)

  if (trimmed.length < 40 && !/[.!?]$/.test(trimmed)) {
    return true
  }

  return /\b(a|de|du|des|le|la|les|un|une|et|ou|pour|sur|avec|sans|dans|chez|votre|vos)$/i.test(normalized)
}

const safeAssistantReply = (reply: string, question: string) => {
  if (!reply.trim() || looksLikeInternalReasoning(reply) || looksIncompleteAssistantReply(reply)) {
    if (isGreetingMessage(question)) {
      return "Bonjour ! Je peux répondre à vos questions, vérifier les disponibilités ou préparer une demande de rendez-vous."
    }

    return "Je peux vous répondre sur le cabinet, les consultations, les horaires ou la téléconsultation. Si vous le souhaitez, je peux aussi vous aider à préparer une demande de rendez-vous."
  }

  return reply.trim()
}

const withContextualNudge = (reply: string, question: string) => {
  const normalizedQuestion = normalizeForIntent(question)
  const normalizedReply = normalizeForIntent(reply)

  if (
    /\b(merci|thanks|urgence|suicide|danger|adresse|telephone|contact|tarif|prix|remboursement|mutuelle)\b/i.test(
      normalizedQuestion
    ) ||
    /\b(rendez vous|rdv|creneau|secretariat|rappel|consultation)\b/i.test(normalizedReply)
  ) {
    return reply
  }

  return `${reply}\n\n${appointmentNudge}`
}

export function ChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState("")
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [step, setStep] = useState<ConversationStep>("idle")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [draft, setDraft] = useState<DraftAppointment>({})
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null)
  const { toast } = useToast()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const queueBotMessage = useCallback((content: string) => {
    setMessages((prev) => [...prev, { id: createId(), role: "bot", content }])
  }, [])

  const queueUserMessage = useCallback((content: string) => {
    setMessages((prev) => [...prev, { id: createId(), role: "user", content }])
  }, [])

  const startConversation = useCallback(() => {
    setMessages((prev) =>
      prev.length > 0 ? prev : [{ id: createId(), role: "bot", content: GREETING_MESSAGE }]
    )
  }, [])

  const openAssistant = useCallback(() => {
    setIsOpen(true)
    startConversation()
  }, [startConversation])

  useEffect(() => {
    const handleExternalOpen = () => {
      openAssistant()
    }

    window.addEventListener("assistant:open", handleExternalOpen)

    return () => {
      window.removeEventListener("assistant:open", handleExternalOpen)
    }
  }, [openAssistant])

  useEffect(() => {
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" })
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight
      }
    })
  }, [messages, isSubmitting])

  const askLlm = async (question: string) => {
    const history: LlmMessage[] = messages
      .slice(-6)
      .map((message) => ({
        role: message.role === "bot" ? ("assistant" as const) : ("user" as const),
        content: message.content,
      }))

    const response = await fetch("/api/assistant/llm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [...history, { role: "user", content: question }] }),
    })

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { message?: string } | null
      throw new Error(data?.message ?? "LLM request failed")
    }

    const data = (await response.json()) as { reply: string }
    return data.reply
  }

  const resetConversation = () => {
    setMessages([{ id: createId(), role: "bot", content: GREETING_MESSAGE }])
    setDraft({})
    setInput("")
    setStep("idle")
    setIsSubmitting(false)
    setAvailability(null)
  }

  const loadAvailability = async (date: string) => {
    try {
      const response = await fetch(`/api/availability?date=${encodeURIComponent(date)}`)

      if (response.status === 503) {
        queueBotMessage(
          "Le service de rendez-vous est momentanément indisponible. Vous pouvez contacter directement le secrétariat."
        )
        setAvailability(null)
        return null
      }

      if (!response.ok) {
        queueBotMessage("Je ne peux pas vérifier les disponibilités pour le moment. Merci de réessayer.")
        setAvailability(null)
        return null
      }

      const data = (await response.json()) as AvailabilityResponse
      setAvailability(data)
      return data
    } catch (error) {
      console.error(error)
      queueBotMessage("Je ne peux pas vérifier les disponibilités pour le moment. Merci de réessayer.")
      setAvailability(null)
      return null
    }
  }

  const answerEmergency = () => {
    queueBotMessage(
      "Si vous êtes en danger immédiat, si vous pensez vous faire du mal ou faire du mal à quelqu'un, contactez tout de suite les urgences locales ou rendez-vous au service d'urgence le plus proche. Si possible, restez avec une personne de confiance. Je ne peux pas gérer une urgence médicale ici."
    )
  }

  const answerContact = () => {
    queueBotMessage(
      `Vous pouvez contacter le secrétariat au ${CABINET.phone}. Le cabinet se trouve au ${CABINET.address}. Si la ligne est occupée, je peux préparer une demande de rendez-vous ici.`
    )
  }

  const answerAvailabilityQuestion = async (value?: string) => {
    const date = value ? normalizeDateInput(value) : null

    if (!date) {
      queueBotMessage("Bien sûr. Indiquez la date souhaitée, par exemple demain ou 2026-07-20.")
      setStep("collectDate")
      return
    }

    const data = await loadAvailability(date)
    if (!data) return

    if (data.status === "closed") {
      queueBotMessage(
        `Le cabinet n'est pas ouvert le ${formatDate(date)}. Les consultations sont ouvertes ${formatWeekdays(
          data.config.openWeekdays
        )}, entre ${data.config.startTime} et ${data.config.endTime}.`
      )
      setStep("collectDate")
      return
    }

    if (data.status === "past") {
      queueBotMessage("Cette date est déjà passée. Donnez-moi une date future et je vérifie.")
      setStep("collectDate")
      return
    }

    if (data.status === "fully_booked" || data.availableTimes.length === 0) {
      queueBotMessage(`Il n'y a plus de créneau libre le ${formatDate(date)}. Je peux vérifier une autre date.`)
      setStep("collectDate")
      return
    }

    setDraft((prev) => ({
      ...prev,
      slot: {
        ...(prev.slot ?? { time: "" }),
        date,
      },
    }))
    queueBotMessage(
      `Créneaux disponibles le ${formatDate(date)} : ${formatTimeList(
        data.availableTimes
      )}. Si l'un vous convient, indiquez l'heure et je préparerai la demande.`
    )
    setStep("collectTime")
  }

  const answerLocalQuestion = (value: string) => {
    const normalized = normalizeForIntent(value)
    const intentText = normalized

    if (/\b(merci|thanks|parfait|super|ok merci)\b/i.test(intentText)) {
      return "Avec plaisir. Je reste disponible si vous souhaitez poser une autre question, vérifier un créneau ou préparer une demande de rendez-vous."
    }

    if (/\b(deplacer|reporter|changer|annuler|decommander|modifier).*\b(rdv|rendez vous|creneau|consultation)\b/i.test(intentText)) {
      return `Pour modifier ou annuler un rendez-vous, le plus sûr est de contacter le secrétariat au ${CABINET.phone}. Je peux aussi préparer une nouvelle demande si vous souhaitez proposer un autre créneau.`
    }

    if (/\b(stress|angoisse|anxiete|anxieux|panique|triste|deprime|mal etre|burn out|burnout|besoin de parler|je vais mal)\b/i.test(intentText)) {
      return `Je suis désolée que vous traversiez cela. Je ne peux pas poser de diagnostic ici, mais vous pouvez en parler dans un cadre confidentiel avec la psychologue. ${appointmentNudge}`
    }

    if (/\b(enfant|adolescent|ado|couple|famille|parent|parents)\b/i.test(intentText)) {
      return "Le secrétariat pourra confirmer si le motif et le cadre de consultation sont adaptés. Vous pouvez expliquer brièvement la situation, et je peux préparer une demande de rendez-vous pour être rappelé."
    }

    if (/\b(duree|combien de temps|temps dure|longtemps)\b/i.test(intentText)) {
      return `La durée exacte peut varier selon le cadre de consultation. Le secrétariat pourra vous confirmer les modalités pratiques au moment du rappel. ${appointmentNudge}`
    }

    if (/\b(document|ordonnance|bilan|compte rendu|certificat|apporter|ramener)\b/i.test(intentText)) {
      return "Vous pouvez apporter les documents que vous jugez utiles, sans obligation de partager ici des informations sensibles. Le secrétariat ou la psychologue précisera si un élément particulier est nécessaire."
    }

    if (/\b(medecin|urgence medicale|douleur|symptome physique|medicament|effet secondaire)\b/i.test(intentText)) {
      return "Pour un symptôme physique, un médicament ou une urgence médicale, contactez un médecin, un pharmacien ou les urgences locales. Ici, je peux seulement vous aider pour les informations du cabinet ou une demande de consultation psychologique."
    }

    if (isGreetingMessage(value)) {
      return "Bonjour ! Je peux répondre à une question, vérifier les disponibilités ou préparer une demande de rendez-vous pour le secrétariat."
    }

    if (/\b(téléconsultation|teleconsultation|à distance|a distance|visio|video)\b/i.test(normalized)) {
      return `Oui, des téléconsultations peuvent être proposées selon la situation. Le secrétariat confirmera le format adapté au moment du rappel. ${appointmentNudge}`
    }

    if (/\b(horaire|ouvert|fermé|ferme|disponibilit|dispo|créneau|creneau)\b/i.test(normalized)) {
      const config = availability?.config
      if (config) {
        return `Les consultations sont ouvertes ${formatWeekdays(config.openWeekdays)}, entre ${
          config.startTime
        } et ${config.endTime}. Donnez-moi une date et je vérifie les créneaux libres.`
      }
      return `Le cabinet reçoit sur rendez-vous. Donnez-moi une date, par exemple demain ou 2026-07-20, et je vérifie les créneaux libres.`
    }

    if (/\b(adresse|où|ou|localisation|venir|cabinet)\b/i.test(normalized)) {
      return `Le cabinet du ${CABINET.doctor} se trouve au ${CABINET.address}. ${appointmentNudge}`
    }

    if (/\b(contact|téléphone|telephone|appeler|secrétariat|secretariat)\b/i.test(normalized)) {
      return `Vous pouvez joindre le secrétariat au ${CABINET.phone}. Si la ligne est occupée, je peux préparer une demande de rendez-vous.`
    }

    if (/\b(première séance|premiere seance|premier rendez|déroulement|deroulement|comment se passe)\b/i.test(normalized)) {
      return `La première consultation sert surtout à comprendre votre situation, vos attentes et le cadre de suivi possible. Vous pouvez venir avec les informations que vous jugez utiles. Aucun diagnostic ne peut être posé par ce chat. ${appointmentNudge}`
    }

    if (/\b(diagnostic|ordonnance|médicament|medicament|prescription|traitement)\b/i.test(normalized)) {
      return `Je peux donner des informations générales, mais je ne peux pas poser de diagnostic, prescrire ou remplacer un professionnel de santé. Pour une situation personnelle, le mieux est d'en parler directement en consultation.`
    }

    if (/\b(confidentiel|confidentialité|confidentialite|secret)\b/i.test(normalized)) {
      return `Les échanges avec le cabinet s'inscrivent dans un cadre confidentiel. Ici, évitez de partager des informations très sensibles si ce n'est pas nécessaire pour préparer le rappel.`
    }

    if (/\b(tarif|prix|remboursement|mutuelle)\b/i.test(normalized)) {
      return `Pour les tarifs, reçus et modalités de remboursement, le secrétariat pourra vous répondre précisément. Je peux aussi préparer une demande pour qu'il vous rappelle.`
    }

    return null
  }

  const answerFreeQuestion = async (value: string) => {
    const localAnswer = answerLocalQuestion(value)
    if (localAnswer) {
      queueBotMessage(localAnswer)
      return
    }

    setIsSubmitting(true)
    try {
      const answer = await askLlm(value)
      queueBotMessage(withContextualNudge(safeAssistantReply(answer, value), value))
    } catch (error) {
      console.error(error)
      queueBotMessage(
        `Je peux répondre aux questions générales sur le cabinet, les consultations, les horaires ou la téléconsultation. Pour une question personnelle, le secrétariat peut vous rappeler. ${appointmentNudge}`
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const promptNextBookingStep = async (nextDraft: DraftAppointment) => {
    if (!nextDraft.patientName) {
      setStep("collectName")
      queueBotMessage("Je peux préparer la demande. Quel est le nom complet du patient ?")
      return
    }

    if (!nextDraft.contactEmail && !nextDraft.contactPhone) {
      setStep("collectContact")
      queueBotMessage("Merci. Quel numéro de téléphone ou e-mail le secrétariat peut-il utiliser pour vous rappeler ?")
      return
    }

    if (!nextDraft.reason) {
      setStep("collectReason")
      queueBotMessage(
        "En quelques mots, quel est le motif de la consultation ? Vous pouvez écrire « à préciser » si vous préférez en parler directement avec le secrétariat."
      )
      return
    }

    if (!nextDraft.slot?.date) {
      setStep("collectDate")
      queueBotMessage("Quelle date vous conviendrait ? Vous pouvez écrire demain, ou une date au format JJ/MM/AAAA.")
      return
    }

    if (!nextDraft.slot.time) {
      const data = await loadAvailability(nextDraft.slot.date)
      if (!data) {
        setStep("collectDate")
        return
      }

      if (data.status === "closed") {
        queueBotMessage(
          `Le cabinet n'est pas ouvert le ${formatDate(nextDraft.slot.date)}. Les jours ouverts sont ${formatWeekdays(
            data.config.openWeekdays
          )}. Quelle autre date vous conviendrait ?`
        )
        setStep("collectDate")
        return
      }

      if (data.status === "past") {
        queueBotMessage("Cette date est déjà passée. Merci de choisir une date future.")
        setStep("collectDate")
        return
      }

      if (data.status === "fully_booked" || data.availableTimes.length === 0) {
        queueBotMessage(`Il n'y a plus de créneau libre le ${formatDate(nextDraft.slot.date)}. Quelle autre date vous conviendrait ?`)
        setStep("collectDate")
        return
      }

      queueBotMessage(
        `Le ${formatDate(nextDraft.slot.date)}, les créneaux disponibles sont : ${formatTimeList(
          data.availableTimes
        )}. Quel horaire préférez-vous ?`
      )
      setStep("collectTime")
      return
    }

    setStep("confirmation")
    queueBotMessage(buildConfirmationMessage(nextDraft))
  }

  const startBookingFlow = async (value = "") => {
    const nextDraft = enrichDraftFromText(draft, value)

    setDraft(nextDraft)
    await promptNextBookingStep(nextDraft)
  }

  const handleDateInput = async (value: string) => {
    const normalizedDate = normalizeDateInput(value)
    if (!normalizedDate) {
      queueBotMessage("Je n'ai pas reconnu la date. Vous pouvez écrire JJ/MM/AAAA, AAAA-MM-JJ, aujourd'hui ou demain.")
      return
    }

    const nextDraft = {
      ...draft,
      slot: {
        ...(draft.slot ?? { time: "" }),
        date: normalizedDate,
      },
    }

    setDraft(nextDraft)
    await promptNextBookingStep(nextDraft)
  }

  const handleTimeInput = async (value: string, selectedDateOverride?: string) => {
    const maybeDate = normalizeDateInput(value)
    if (maybeDate) {
      await handleDateInput(value)
      return
    }

    const normalizedTime = normalizeTimeInput(value)
    if (!normalizedTime) {
      queueBotMessage("J'ai besoin d'une heure valide, par exemple 14:30 ou 14h30.")
      return
    }

    const selectedDate = selectedDateOverride ?? draft.slot?.date ?? availability?.date
    if (!selectedDate) {
      queueBotMessage("Indiquez d'abord la date souhaitée, puis je vérifierai les horaires libres.")
      setStep("collectDate")
      return
    }

    let availabilityData = availability
    if (!availabilityData || availabilityData.date !== selectedDate) {
      availabilityData = await loadAvailability(selectedDate)
    }

    if (availabilityData) {
      if (availabilityData.status !== "open") {
        await handleDateInput(selectedDate)
        return
      }

      if (
        availabilityData.availableTimes.length > 0 &&
        !availabilityData.availableTimes.includes(normalizedTime)
      ) {
        queueBotMessage(
          `Ce créneau n'est pas disponible. Les horaires libres sont : ${formatTimeList(
            availabilityData.availableTimes
          )}.`
        )
        setStep("collectTime")
        return
      }
    }

    const nextDraft = {
      ...draft,
      slot: {
        date: selectedDate,
        time: normalizedTime,
      },
    }
    setDraft(nextDraft)
    await promptNextBookingStep(nextDraft)
  }

  const submitAppointment = async () => {
    if (!draft.patientName || !draft.slot?.date || !draft.slot.time) {
      queueBotMessage("Il me manque quelques informations pour enregistrer la demande. Reprenons simplement.")
      await startBookingFlow()
      return
    }

    setIsSubmitting(true)
    const payload: AppointmentInput = {
      patientName: draft.patientName,
      contactEmail: draft.contactEmail,
      contactPhone: draft.contactPhone,
      reason: draft.reason,
      notes: draft.notes,
      slot: {
        date: draft.slot.date,
        time: draft.slot.time,
      },
    }

    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      if (response.status === 503) {
        queueBotMessage(
          "Le service de rendez-vous est indisponible pour le moment. Merci de contacter directement le secrétariat."
        )
        setStep("idle")
        setDraft({})
        return
      }

      if (response.status === 400) {
        const data = (await response.json().catch(() => null)) as { message?: string; code?: string } | null
        const code = data?.code

        if (code === "contact_missing") {
          queueBotMessage("J'ai besoin d'un e-mail ou d'un numéro de téléphone pour que le secrétariat vous rappelle.")
          setStep("collectContact")
          return
        }

        if (code === "closed_day" || code === "outside_hours" || code === "in_past") {
          queueBotMessage(data?.message ?? "Ce créneau n'est pas disponible. Proposez-moi une autre date.")
          setStep("collectDate")
          return
        }

        queueBotMessage(data?.message ?? "Certaines informations semblent invalides. Vérifions-les ensemble.")
        setStep("collectDate")
        return
      }

      if (response.status === 409) {
        const data: { slot?: AppointmentInput["slot"] } = await response.json()
        const conflictDate = data.slot?.date ?? draft.slot.date
        const conflictTime = data.slot?.time ?? draft.slot.time
        queueBotMessage(
          `Le créneau du ${formatDate(conflictDate)} à ${conflictTime} vient d'être pris. Je peux vous proposer un autre horaire.`
        )

        const availabilityData = await loadAvailability(conflictDate)
        if (availabilityData?.availableTimes?.length) {
          queueBotMessage(`Horaires libres : ${formatTimeList(availabilityData.availableTimes)}.`)
        }

        setStep("collectTime")
        return
      }

      if (!response.ok) {
        throw new Error("Request failed")
      }

      const data: { appointment: AppointmentRecord } = await response.json()
      queueBotMessage(
        `Votre demande est enregistrée pour le ${formatDate(data.appointment.slot.date)} à ${
          data.appointment.slot.time
        }. Le secrétariat vous rappellera pour confirmer définitivement le rendez-vous.`
      )
      toast({
        title: "Demande enregistrée",
        description: "Le secrétariat rappellera le patient pour confirmer.",
      })
      setStep("idle")
      setDraft({})
    } catch (error) {
      console.error(error)
      queueBotMessage(
        "Une erreur est survenue pendant l'enregistrement. Vous pouvez réessayer ou contacter directement le secrétariat."
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleBookingInput = async (value: string) => {
    if (isPauseMessage(value)) {
      queueBotMessage("D'accord, je n'enregistre rien. Vous pouvez me poser une question ou reprendre plus tard.")
      setStep("idle")
      setDraft({})
      setAvailability(null)
      return
    }

    const intent = detectPatientIntent(value)

    if (intent === "emergency") {
      answerEmergency()
      return
    }

    if (intent === "contact") {
      answerContact()
      return
    }

    if (intent === "reschedule") {
      await answerFreeQuestion(value)
      return
    }

    if (intent === "availability" && step !== "confirmation") {
      await answerAvailabilityQuestion(value)
      return
    }

    if (isLikelyQuestion(value) && step !== "confirmation") {
      await answerFreeQuestion(value)
      await promptNextBookingStep(draft)
      return
    }

    switch (step) {
      case "collectName": {
        const nextDraft = enrichDraftFromText(draft, value)
        if (!nextDraft.patientName) {
          queueBotMessage("Quel nom dois-je transmettre au secrétariat pour cette demande ?")
          return
        }
        setDraft(nextDraft)
        await promptNextBookingStep(nextDraft)
        break
      }
      case "collectContact": {
        const nextDraft = enrichDraftFromText(draft, value)
        if (!nextDraft.contactEmail && !nextDraft.contactPhone) {
          queueBotMessage("Je n'ai pas reconnu de téléphone ou d'e-mail. Donnez-moi au moins un moyen de contact.")
          return
        }
        setDraft(nextDraft)
        await promptNextBookingStep(nextDraft)
        break
      }
      case "collectReason": {
        const parsedDraft = enrichDraftFromText(draft, value)
        const cleanedReason = cleanReasonCandidate(value)
        const hasSlotInfo = Boolean(normalizeDateInput(value) || normalizeTimeInput(value))
        const fallbackReason =
          cleanedReason || hasSlotInfo ? cleanedReason || "À préciser avec le secrétariat" : value.trim()
        const reason = (inferReason(value) ?? fallbackReason) || "À préciser avec le secrétariat"
        const nextDraft = { ...parsedDraft, reason }
        setDraft(nextDraft)
        await promptNextBookingStep(nextDraft)
        break
      }
      case "collectDate": {
        const inlineDate = normalizeDateInput(value)
        const inlineTime = normalizeTimeInput(value)
        if (inlineDate && inlineTime) {
          const nextDraft = { ...draft, slot: { ...(draft.slot ?? { time: "" }), date: inlineDate } }
          setDraft(nextDraft)
          await handleTimeInput(inlineTime, inlineDate)
          break
        }
        await handleDateInput(value)
        if (inlineTime) {
          await handleTimeInput(inlineTime)
        }
        break
      }
      case "collectTime": {
        await handleTimeInput(value)
        break
      }
      case "confirmation": {
        const decision = parseConfirmation(value)
        if (decision === "yes") {
          await submitAppointment()
        } else if (decision === "no") {
          queueBotMessage("D'accord, je n'enregistre rien. Vous pouvez reprendre quand vous le souhaitez.")
          setStep("idle")
          setDraft({})
          setAvailability(null)
        } else {
          queueBotMessage("Pour éviter toute erreur, répondez oui pour enregistrer cette demande, ou non pour annuler.")
        }
        break
      }
      case "idle":
        await startBookingFlow(value)
        break
    }
  }

  const handleUserInput = async (event: React.FormEvent) => {
    event.preventDefault()
    const value = input.trim()
    if (!value || isSubmitting) return

    queueUserMessage(value)
    setInput("")
    const intent = detectPatientIntent(value)

    if (intent === "emergency") {
      answerEmergency()
      return
    }

    if (step !== "idle") {
      await handleBookingInput(value)
      return
    }

    if (intent === "availability") {
      await answerAvailabilityQuestion(value)
      return
    }

    if (intent === "contact") {
      answerContact()
      return
    }

    if (intent === "reschedule") {
      await answerFreeQuestion(value)
      return
    }

    if (intent === "booking") {
      await startBookingFlow(value)
      return
    }

    await answerFreeQuestion(value)
  }

  const handleQuickAction = async (action: QuickAction) => {
    if (isSubmitting) return

    if (action.startsWith("time:")) {
      const time = action.slice("time:".length)
      queueUserMessage(time)
      await handleTimeInput(time)
      return
    }

    if (action === "confirm") {
      queueUserMessage("Oui, envoyer")
      if (step === "confirmation") {
        await submitAppointment()
      } else {
        queueBotMessage("Je récapitulerai la demande avant de l'envoyer au secrétariat.")
      }
      return
    }

    if (action === "changeDate") {
      queueUserMessage("Changer la date")
      setAvailability(null)
      setDraft((prev) => ({
        ...prev,
        slot: prev.slot ? { ...prev.slot, date: "", time: "" } : undefined,
      }))
      setStep("collectDate")
      queueBotMessage("Bien sûr. Quelle autre date vous conviendrait ?")
      return
    }

    if (action === "changeTime") {
      queueUserMessage("Changer l'horaire")
      setDraft((prev) => ({
        ...prev,
        slot: prev.slot ? { ...prev.slot, time: "" } : undefined,
      }))
      setStep("collectTime")
      queueBotMessage("D'accord. Quel autre horaire préférez-vous ?")
      return
    }

    if (action === "cancel") {
      queueUserMessage("Annuler")
      setStep("idle")
      setDraft({})
      setAvailability(null)
      queueBotMessage("D'accord, je n'enregistre rien. Vous pouvez reprendre quand vous le souhaitez.")
      return
    }

    if (action === "book") {
      queueUserMessage("Prendre rendez-vous")
      await startBookingFlow()
      return
    }

    if (action === "availability") {
      queueUserMessage("Voir les disponibilités")
      await answerAvailabilityQuestion()
      return
    }

    if (action === "question") {
      queueUserMessage("Poser une question")
      setStep("idle")
      queueBotMessage("Bien sûr. Écrivez votre question, je vous répondrai simplement.")
      return
    }

    queueUserMessage("Contacter le secrétariat")
    answerContact()
  }

  const toggleAssistant = () => {
    if (isOpen) {
      setIsOpen(false)
      return
    }

    openAssistant()
  }

  const quickActions = getQuickActions(step, availability)

  return (
    <>
      <motion.button
        type="button"
        whileTap={{ scale: 0.95 }}
        onClick={toggleAssistant}
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-blue-900 text-white shadow-[0_18px_45px_-20px_rgba(15,31,66,0.45)] transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 sm:bottom-6 sm:right-6"
        aria-label={isOpen ? "Fermer l'assistante virtuelle" : "Ouvrir l'assistante virtuelle"}
      >
        {isOpen ? <X className="h-5 w-5" /> : <MessageCircle className="h-6 w-6" />}
      </motion.button>

      <AnimatePresence>
        {isOpen ? (
          <motion.div
            key="chatbot"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-x-2 bottom-20 top-2 z-40 sm:inset-x-auto sm:bottom-24 sm:right-6 sm:top-auto sm:h-[44rem] sm:max-h-[calc(100vh-7rem)] sm:w-[28rem] sm:max-w-[calc(100vw-2rem)] md:w-[30rem]"
          >
            <Card className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border-slate-200 bg-white shadow-2xl">
              <CardHeader className="flex shrink-0 flex-row items-center justify-between space-y-0 border-b bg-blue-900 px-4 py-3 text-white sm:px-5 sm:py-4">
                <div className="min-w-0">
                  <CardTitle className="text-base">Assistante du cabinet</CardTitle>
                  <p className="mt-1 truncate text-xs text-slate-200">Questions, disponibilités et rendez-vous</p>
                </div>
                <Button
                  onClick={() => resetConversation()}
                  variant="ghost"
                  size="sm"
                  className="h-8 shrink-0 px-2 text-xs text-slate-200 hover:bg-white/10 hover:text-white sm:px-3"
                >
                  Recommencer
                </Button>
              </CardHeader>
              <CardContent className="flex min-h-0 flex-1 flex-col gap-3 bg-white p-3 sm:p-4">
                <div
                  ref={scrollRef}
                  aria-live="polite"
                  className="min-h-0 flex-1 scroll-smooth overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 px-3 py-4"
                >
                  <div className="space-y-3">
                    {messages.map((message) => (
                      <div
                        key={message.id}
                        className={message.role === "bot" ? "flex justify-start" : "flex justify-end"}
                      >
                        <div
                          className={
                            "max-w-[84%] whitespace-pre-line break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm sm:max-w-[88%] sm:px-4 sm:py-3" +
                            (message.role === "bot"
                              ? " rounded-bl-md border border-slate-200 bg-white text-slate-700"
                              : " rounded-br-md bg-blue-700 text-white")
                          }
                        >
                          {message.content}
                        </div>
                      </div>
                    ))}
                    {isSubmitting && (
                      <div className="flex justify-start">
                        <div className="flex items-center space-x-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>L&apos;assistante rédige...</span>
                        </div>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                <div className="grid max-h-24 shrink-0 grid-cols-2 gap-2 overflow-y-auto pb-1 sm:flex sm:max-h-none sm:overflow-x-auto sm:overflow-y-hidden">
                  {quickActions.map((action) => (
                    <QuickActionButton
                      key={`${action.action}-${action.label}`}
                      icon={action.icon}
                      label={action.label}
                      onClick={() => void handleQuickAction(action.action)}
                    />
                  ))}
                </div>

                <form onSubmit={handleUserInput} className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <Textarea
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Écrivez votre message"
                    disabled={isSubmitting}
                    maxLength={MAX_INPUT_LENGTH}
                    className="max-h-28 min-h-[3.25rem] resize-none border-0 bg-white text-sm shadow-none focus-visible:ring-1"
                  />
                  <div className="mt-2 flex items-center justify-between">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setIsOpen(false)}>
                      Fermer
                    </Button>
                    <Button type="submit" size="sm" disabled={isSubmitting} className="bg-blue-900 hover:bg-blue-800">
                      {isSubmitting ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="mr-2 h-4 w-4" />
                      )}
                      Envoyer
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  )
}

interface QuickActionButtonProps {
  icon: typeof CalendarCheck
  label: string
  onClick: () => void
}

function getQuickActions(step: ConversationStep, availability: AvailabilityResponse | null): QuickActionItem[] {
  if (step === "confirmation") {
    return [
      { action: "confirm", label: "Oui, envoyer", icon: CalendarCheck },
      { action: "changeDate", label: "Changer la date", icon: Search },
      { action: "changeTime", label: "Changer l'horaire", icon: CalendarCheck },
      { action: "cancel", label: "Annuler", icon: X },
    ]
  }

  if (step === "collectTime" && availability?.availableTimes.length) {
    return [
      ...availability.availableTimes.slice(0, 4).map((time) => ({
        action: `time:${time}` as const,
        label: time,
        icon: CalendarCheck,
      })),
      { action: "changeDate", label: "Autre date", icon: Search },
      { action: "contact", label: "Secrétariat", icon: Phone },
    ]
  }

  if (step === "collectDate") {
    return [
      { action: "availability", label: "Voir les disponibilités", icon: Search },
      { action: "question", label: "Poser une question", icon: HelpCircle },
      { action: "contact", label: "Secrétariat", icon: Phone },
    ]
  }

  if (step !== "idle") {
    return [
      { action: "cancel", label: "Annuler", icon: X },
      { action: "question", label: "Poser une question", icon: HelpCircle },
      { action: "contact", label: "Secrétariat", icon: Phone },
    ]
  }

  return [
    { action: "book", label: "Prendre rendez-vous", icon: CalendarCheck },
    { action: "availability", label: "Voir les disponibilités", icon: Search },
    { action: "question", label: "Poser une question", icon: HelpCircle },
    { action: "contact", label: "Contacter le secrétariat", icon: Phone },
  ]
}

function QuickActionButton({ icon: Icon, label, onClick }: QuickActionButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-10 min-w-0 shrink-0 justify-start gap-2 rounded-xl border-slate-200 bg-white px-3 text-left text-xs font-medium text-slate-700 shadow-sm hover:border-blue-200 hover:bg-blue-50 hover:text-blue-900 sm:w-auto"
      onClick={onClick}
    >
      <Icon className="h-4 w-4 shrink-0 text-blue-900" />
      <span className="min-w-0 truncate sm:whitespace-nowrap">{label}</span>
    </Button>
  )
}
