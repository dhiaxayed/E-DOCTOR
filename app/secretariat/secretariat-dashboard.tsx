"use client"

import { useCallback, useEffect, useMemo, useState, type ComponentType, type FormEvent } from "react"
import {
  CalendarCheck,
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useToast } from "@/hooks/use-toast"
import type { AppointmentAuditRecord, AppointmentRecord, AppointmentStatus } from "@/lib/appointments"

interface SecretariatDashboardProps {
  initialAppointments: AppointmentRecord[]
  initialAudits: AppointmentAuditRecord[]
}

type FilterValue = AppointmentStatus | "all"
type Stats = Record<AppointmentStatus, number>

type ManualAppointmentForm = {
  patientName: string
  contactPhone: string
  contactEmail: string
  reason: string
  notes: string
  date: string
  time: string
  status: AppointmentStatus
}

const EMPTY_MANUAL_FORM: ManualAppointmentForm = {
  patientName: "",
  contactPhone: "",
  contactEmail: "",
  reason: "",
  notes: "",
  date: "",
  time: "",
  status: "scheduled",
}

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending_confirmation: "Nouvelle demande à rappeler",
  confirmed: "Patient contacté",
  scheduled: "Inscrit dans l'agenda",
  final_validated: "RDV validé définitivement",
  cancelled: "Annulé",
}

const STATUS_SHORT_LABELS: Record<AppointmentStatus, string> = {
  pending_confirmation: "À rappeler",
  confirmed: "Contactés",
  scheduled: "Agenda",
  final_validated: "Validés",
  cancelled: "Annulés",
}

const STATUS_COLORS: Record<AppointmentStatus, string> = {
  pending_confirmation: "#f59e0b",
  confirmed: "#2563eb",
  scheduled: "#7c3aed",
  final_validated: "#059669",
  cancelled: "#dc2626",
}

const statusChartConfig = {
  pending_confirmation: {
    label: "À rappeler",
    color: STATUS_COLORS.pending_confirmation,
  },
  confirmed: {
    label: "Contactés",
    color: STATUS_COLORS.confirmed,
  },
  scheduled: {
    label: "Agenda",
    color: STATUS_COLORS.scheduled,
  },
  final_validated: {
    label: "Validés",
    color: STATUS_COLORS.final_validated,
  },
  cancelled: {
    label: "Annulés",
    color: STATUS_COLORS.cancelled,
  },
} satisfies ChartConfig

const weeklyChartConfig = {
  demandes: {
    label: "Demandes",
    color: "#2563eb",
  },
  valides: {
    label: "Validés",
    color: "#059669",
  },
  annules: {
    label: "Annulés",
    color: "#dc2626",
  },
} satisfies ChartConfig

const STATUS_BADGE: Record<AppointmentStatus, "default" | "secondary" | "destructive" | "outline"> = {
  pending_confirmation: "secondary",
  confirmed: "default",
  scheduled: "outline",
  final_validated: "default",
  cancelled: "destructive",
}

const ACTION_LABELS: Record<string, string> = {
  CREATED: "Demande reçue depuis l'assistante",
  STATUS_UPDATED: "Statut mis à jour",
  NOTE_UPDATED: "Note mise à jour",
  CANCELLED: "Demande annulée",
  REOPENED: "Demande réouverte",
  CALENDAR_SYNCED: "Agenda mis à jour",
}

const ACTIVE_STATUSES = new Set<AppointmentStatus>([
  "pending_confirmation",
  "confirmed",
  "scheduled",
  "final_validated",
])

const STATUS_ORDER: AppointmentStatus[] = [
  "pending_confirmation",
  "confirmed",
  "scheduled",
  "final_validated",
  "cancelled",
]

const WORKFLOW_STATUSES: AppointmentStatus[] = [
  "pending_confirmation",
  "confirmed",
  "scheduled",
  "final_validated",
]

export function SecretariatDashboard({ initialAppointments, initialAudits }: SecretariatDashboardProps) {
  const [appointments, setAppointments] = useState(initialAppointments)
  const [audits, setAudits] = useState(initialAudits)
  const [filter, setFilter] = useState<FilterValue>("pending_confirmation")
  const [query, setQuery] = useState("")
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [manualForm, setManualForm] = useState<ManualAppointmentForm>(EMPTY_MANUAL_FORM)
  const [mutatingId, setMutatingId] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const { toast } = useToast()

  const stats = useMemo<Stats>(() => countByStatus(appointments), [appointments])
  const activeCount = useMemo(
    () => appointments.filter((appointment) => ACTIVE_STATUSES.has(appointment.status)).length,
    [appointments]
  )
  const totalRequests = appointments.length
  const validationRate = totalRequests > 0 ? Math.round((stats.final_validated / totalRequests) * 100) : 0

  const appointmentNameById = useMemo(() => {
    const lookup = new Map<string, string>()
    for (const appointment of appointments) {
      lookup.set(appointment.id, appointment.patientName)
    }
    return lookup
  }, [appointments])

  const newRequests = useMemo(
    () =>
      appointments
        .filter((appointment) => appointment.status === "pending_confirmation")
        .sort(compareAppointmentsBySlot),
    [appointments]
  )

  const upcomingAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) => ACTIVE_STATUSES.has(appointment.status))
        .sort(compareAppointmentsBySlot)
        .slice(0, 6),
    [appointments]
  )

  const statusChartData = useMemo(
    () =>
      STATUS_ORDER.map((status) => ({
        status,
        name: STATUS_SHORT_LABELS[status],
        value: stats[status],
        color: STATUS_COLORS[status],
      })).filter((entry) => entry.value > 0),
    [stats]
  )

  const weeklyChartData = useMemo(() => buildWeeklyChartData(appointments), [appointments])

  const filteredAppointments = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const byStatus =
      filter === "all" ? appointments : appointments.filter((appointment) => appointment.status === filter)

    const filtered = normalizedQuery
      ? byStatus.filter((appointment) =>
          [
            appointment.patientName,
            appointment.contactPhone,
            appointment.contactEmail,
            appointment.reason,
            appointment.slot.date,
            appointment.slot.time,
            STATUS_LABELS[appointment.status],
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(normalizedQuery)
        )
      : byStatus

    return filtered.sort(compareAppointmentsBySlot)
  }, [appointments, filter, query])

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setLastUpdated(new Date())
    })

    const openCreateDialog = () => {
      setIsCreateOpen(true)
    }

    window.addEventListener("secretariat:create-appointment", openCreateDialog)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("secretariat:create-appointment", openCreateDialog)
    }
  }, [])

  const refreshAppointments = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const [appointmentsResponse, auditsResponse] = await Promise.all([
        fetch("/api/appointments"),
        fetch("/api/appointments/audits?limit=120"),
      ])

      if (!appointmentsResponse.ok || !auditsResponse.ok) {
        throw new Error("Les données du secrétariat ne peuvent pas être chargées.")
      }

      const appointmentData: { appointments: AppointmentRecord[] } = await appointmentsResponse.json()
      const auditData: { audits: AppointmentAuditRecord[] } = await auditsResponse.json()

      setAppointments(appointmentData.appointments)
      setAudits(auditData.audits)
      setLastUpdated(new Date())
    } catch (error) {
      console.error(error)
      toast({
        title: "Rafraîchissement impossible",
        description:
          error instanceof Error ? error.message : "Les demandes n'ont pas pu être chargées.",
      })
    } finally {
      setIsRefreshing(false)
    }
  }, [toast])

  const updateStatus = useCallback(
    async (id: string, status: AppointmentStatus) => {
      setMutatingId(id)
      try {
        const response = await fetch("/api/appointments", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status }),
        })

        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as { message?: string } | null
          throw new Error(data?.message ?? "La demande n'a pas pu être mise à jour.")
        }

        const data: { appointment: AppointmentRecord } = await response.json()
        setAppointments((prev) => prev.map((item) => (item.id === id ? data.appointment : item)))
        await refreshAppointments()

        toast({
          title: "Demande mise à jour",
          description: STATUS_LABELS[status],
        })
      } catch (error) {
        console.error(error)
        toast({
          title: "Action impossible",
          description:
            error instanceof Error && error.message
              ? error.message
              : "La demande n'a pas pu être mise à jour.",
        })
      } finally {
        setMutatingId(null)
      }
    },
    [toast, refreshAppointments]
  )

  const updateManualForm = useCallback(
    (field: keyof ManualAppointmentForm, value: string) => {
      setManualForm((prev) => ({ ...prev, [field]: value }))
    },
    []
  )

  const createManualAppointment = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      setIsCreating(true)

      const targetStatus = manualForm.status

      try {
        const createResponse = await fetch("/api/appointments/manual", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            patientName: manualForm.patientName,
            contactPhone: manualForm.contactPhone,
            contactEmail: manualForm.contactEmail,
            reason: manualForm.reason,
            notes: manualForm.notes,
            slot: {
              date: manualForm.date,
              time: manualForm.time,
            },
          }),
        })

        if (!createResponse.ok) {
          const data = (await createResponse.json().catch(() => null)) as { message?: string } | null
          throw new Error(data?.message ?? "Le rendez-vous n'a pas pu être ajouté.")
        }

        const createdData: { appointment: AppointmentRecord } = await createResponse.json()
        let syncedAppointment = createdData.appointment

        for (const status of transitionPathForInitialStatus(targetStatus)) {
          const updateResponse = await fetch("/api/appointments", {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: syncedAppointment.id, status }),
          })

          if (!updateResponse.ok) {
            const data = (await updateResponse.json().catch(() => null)) as { message?: string } | null
            throw new Error(data?.message ?? "Le statut initial n'a pas pu être appliqué.")
          }

          const updateData: { appointment: AppointmentRecord } = await updateResponse.json()
          syncedAppointment = updateData.appointment
        }

        setAppointments((prev) => [syncedAppointment, ...prev.filter((item) => item.id !== syncedAppointment.id)])
        await refreshAppointments()
        setFilter(targetStatus)
        setManualForm(EMPTY_MANUAL_FORM)
        setIsCreateOpen(false)

        toast({
          title: "Rendez-vous ajouté",
          description: "Le registre Excel a été mis à jour.",
        })
      } catch (error) {
        console.error(error)
        toast({
          title: "Ajout impossible",
          description:
            error instanceof Error && error.message
              ? error.message
              : "Le rendez-vous n'a pas pu être ajouté au registre.",
        })
      } finally {
        setIsCreating(false)
      }
    },
    [manualForm, refreshAppointments, toast]
  )

  const lastUpdatedLabel = formatDashboardDateTime(lastUpdated)
  const lastUpdatedTimeLabel = formatDashboardTime(lastUpdated)

  return (
    <div className="overflow-x-hidden bg-slate-50/80">
      <section className="border-b border-blue-100/70 bg-white/85">
        <div className="mx-auto flex max-w-[90rem] flex-col gap-5 px-6 py-6 sm:px-10 lg:px-16">
          <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-900">
                  Secrétariat médical
                </Badge>
                <span className="text-sm text-slate-500">Mise à jour {lastUpdatedTimeLabel}</span>
              </div>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                Tableau de bord secrétariat
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Demandes patient, rappels, agenda et registre Excel dans une seule vue opérationnelle.
              </p>
            </div>

            <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
              <Button
                onClick={() => setIsCreateOpen(true)}
                className="w-full justify-center bg-blue-900 hover:bg-blue-800 sm:w-auto"
              >
                <Plus className="mr-2 h-4 w-4" />
                Ajouter un rendez-vous
              </Button>
              <Button
                asChild
                variant="outline"
                className="w-full justify-center border-blue-100 bg-white text-slate-700 hover:text-blue-900 sm:w-auto"
              >
                <a href="/api/appointments/export" download>
                  <Download className="mr-2 h-4 w-4" />
                  Télécharger le registre courant
                </a>
              </Button>
              <Button
                onClick={refreshAppointments}
                disabled={isRefreshing}
                variant="outline"
                className="w-full justify-center border-blue-100 bg-white text-slate-700 hover:text-blue-900 sm:w-auto"
              >
                {isRefreshing ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="mr-2 h-4 w-4" />
                )}
                Rafraîchir
              </Button>
            </div>
          </div>

        </div>
      </section>

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <ManualAppointmentDialogContent
          form={manualForm}
          isCreating={isCreating}
          onChange={updateManualForm}
          onSubmit={createManualAppointment}
        />
      </Dialog>

      <div className="mx-auto max-w-[90rem] space-y-5 px-6 py-6 sm:px-10 lg:px-16">
        <section id="vue-ensemble" className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={PhoneCall}
            label="Demandes à rappeler"
            value={stats.pending_confirmation}
            detail="Priorité du secrétariat"
            tone="amber"
          />
          <MetricCard
            icon={Users}
            label="Dossiers actifs"
            value={activeCount}
            detail="Hors demandes annulées"
            tone="blue"
          />
          <MetricCard
            icon={ShieldCheck}
            label="RDV validés"
            value={stats.final_validated}
            detail="Confirmation définitive"
            tone="green"
          />
          <MetricCard
            icon={TrendingUp}
            label="Taux de validation"
            value={`${validationRate}%`}
            detail="Validés sur toutes les demandes"
            tone="slate"
          />
        </section>

        <section className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
          <Card id="priorites" className="border-blue-100 shadow-sm">
            <CardHeader className="pb-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle className="text-lg">File prioritaire</CardTitle>
                  <CardDescription>Nouvelles demandes envoyées par l&apos;assistante virtuelle.</CardDescription>
                </div>
                <Badge variant="secondary">{newRequests.length} à rappeler</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {newRequests.length > 0 ? (
                <div className="space-y-3">
                  {newRequests.slice(0, 5).map((appointment) => (
                    <div
                      key={appointment.id}
                      className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-[1fr_auto]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-950">{appointment.patientName}</p>
                          <Badge variant="outline" className="border-blue-100 bg-blue-50 text-blue-900">
                            {sourceBadgeLabel(appointment)}
                          </Badge>
                        </div>
                        <div className="mt-2 grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
                          <span>
                            {formatDate(appointment.slot.date)} à {appointment.slot.time}
                          </span>
                          <span>{appointment.contactPhone || appointment.contactEmail || "Contact à compléter"}</span>
                        </div>
                        <p className="mt-2 line-clamp-2 text-sm text-slate-500">
                          {appointment.reason || "Motif à préciser pendant le rappel."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-start gap-2 md:justify-end">
                        <Button
                          size="sm"
                          onClick={() => void updateStatus(appointment.id, "confirmed")}
                          disabled={mutatingId !== null}
                          className="bg-blue-900 hover:bg-blue-800"
                        >
                          {mutatingId === appointment.id ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <PhoneCall className="mr-2 h-4 w-4" />
                          )}
                          Marquer comme contacté
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void updateStatus(appointment.id, "cancelled")}
                          disabled={mutatingId !== null}
                        >
                          <X className="mr-2 h-4 w-4" />
                          Annuler
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Aucune demande à rappeler" detail="La file prioritaire est vide." />
              )}

              <div className="grid gap-3 md:grid-cols-4">
                {WORKFLOW_STATUSES.map((status) => (
                  <WorkflowStep key={status} status={status} value={stats[status]} />
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-blue-100 shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Répartition du registre</CardTitle>
              <CardDescription>État actuel des rendez-vous, sans doublons de changement de statut.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-64">
                {statusChartData.length > 0 ? (
                  <ChartContainer config={statusChartConfig} className="h-full w-full aspect-auto">
                    <PieChart>
                      <Pie
                        data={statusChartData}
                        dataKey="value"
                        nameKey="status"
                        innerRadius={58}
                        outerRadius={92}
                        paddingAngle={3}
                      >
                        {statusChartData.map((entry) => (
                          <Cell key={entry.status} fill={`var(--color-${entry.status})`} />
                        ))}
                      </Pie>
                      <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="status" />} />
                    </PieChart>
                  </ChartContainer>
                ) : (
                  <EmptyState title="Aucune donnée" detail="Les graphiques apparaîtront dès la première demande." />
                )}
              </div>
              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                {STATUS_ORDER.map((status) => (
                  <div key={status} className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] }} />
                      {STATUS_SHORT_LABELS[status]}
                    </span>
                    <span className="font-semibold text-slate-950">{stats[status]}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
          <Card className="border-blue-100 shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Activité hebdomadaire</CardTitle>
              <CardDescription>Demandes reçues, validations définitives et annulations.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-72">
                <ChartContainer config={weeklyChartConfig} className="h-full w-full aspect-auto">
                  <AreaChart data={weeklyChartData} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                    <defs>
                      <linearGradient id="requestsGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-demandes)" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="var(--color-demandes)" stopOpacity={0.03} />
                      </linearGradient>
                      <linearGradient id="validatedGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-valides)" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="var(--color-valides)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="week" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Area
                      type="monotone"
                      dataKey="demandes"
                      name="Demandes"
                      stroke="var(--color-demandes)"
                      fill="url(#requestsGradient)"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="valides"
                      name="Validés"
                      stroke="var(--color-valides)"
                      fill="url(#validatedGradient)"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="annules"
                      name="Annulés"
                      stroke="var(--color-annules)"
                      fill="var(--color-annules)"
                      fillOpacity={0.08}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ChartContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="border-blue-100 shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Prochains rendez-vous actifs</CardTitle>
              <CardDescription>Demandes non annulées présentes dans le registre courant.</CardDescription>
            </CardHeader>
            <CardContent>
              {upcomingAppointments.length > 0 ? (
                <div className="space-y-2">
                  {upcomingAppointments.map((appointment) => (
                    <div
                      key={appointment.id}
                      className="grid gap-3 rounded-lg border border-slate-200 bg-white px-3 py-3 sm:grid-cols-[1fr_auto] sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950">{appointment.patientName}</p>
                        <p className="text-xs text-slate-500">
                          {formatDate(appointment.slot.date)} à {appointment.slot.time}
                        </p>
                      </div>
                      <Badge variant={STATUS_BADGE[appointment.status]}>{STATUS_SHORT_LABELS[appointment.status]}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Aucun rendez-vous actif" detail="Les rendez-vous ouverts apparaîtront ici." />
              )}
            </CardContent>
          </Card>
        </section>

        <Card id="registre" className="border-blue-100 shadow-sm">
          <CardHeader className="space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="text-lg">Registre des rendez-vous</CardTitle>
                <CardDescription>
                  {filteredAppointments.length} résultat(s), dernière mise à jour {lastUpdatedTimeLabel}
                </CardDescription>
              </div>
              <div className="relative w-full lg:w-96">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher patient, téléphone ou e-mail"
                  className="border-blue-100 bg-white pl-9"
                />
              </div>
            </div>
            <Tabs value={filter} onValueChange={(value) => setFilter(value as FilterValue)}>
              <TabsList className="flex h-auto flex-wrap justify-start gap-2 bg-slate-100 p-1">
                {STATUS_ORDER.map((status) => (
                  <TabsTrigger key={status} value={status} className="data-[state=active]:bg-white">
                    {STATUS_SHORT_LABELS[status]} ({stats[status]})
                  </TabsTrigger>
                ))}
                <TabsTrigger value="all" className="data-[state=active]:bg-white">
                  Tous ({appointments.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[240px]">Patient</TableHead>
                    <TableHead className="min-w-[190px]">Contact</TableHead>
                    <TableHead className="min-w-[150px]">Créneau</TableHead>
                    <TableHead className="min-w-[190px]">Statut</TableHead>
                    <TableHead className="min-w-[220px]">Prochaine action recommandée</TableHead>
                    <TableHead className="min-w-[300px] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAppointments.length > 0 ? (
                    filteredAppointments.map((appointment) => (
                      <TableRow key={appointment.id}>
                        <TableCell>
                          <div className="font-semibold text-slate-950">{appointment.patientName}</div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <Badge variant="outline" className="border-blue-100 bg-blue-50 text-blue-900">
                              {sourceBadgeLabel(appointment)}
                            </Badge>
                          </div>
                          {appointment.reason && (
                            <div className="mt-2 max-w-xs text-sm text-muted-foreground">{appointment.reason}</div>
                          )}
                        </TableCell>
                        <TableCell className="space-y-1 text-sm text-muted-foreground">
                          {appointment.contactPhone ? <div>{appointment.contactPhone}</div> : null}
                          {appointment.contactEmail ? <div>{appointment.contactEmail}</div> : null}
                          {!appointment.contactPhone && !appointment.contactEmail ? <div>Contact manquant</div> : null}
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium text-foreground">{formatDate(appointment.slot.date)}</div>
                          <div className="text-xs text-muted-foreground">{appointment.slot.time}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_BADGE[appointment.status]}>{STATUS_LABELS[appointment.status]}</Badge>
                        </TableCell>
                        <TableCell className="max-w-[240px] text-sm text-muted-foreground">
                          {nextActionLabel(appointment.status)}
                        </TableCell>
                        <TableCell>
                          <DashboardActions
                            appointment={appointment}
                            onUpdate={updateStatus}
                            mutatingId={mutatingId}
                            disableAll={mutatingId !== null}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} className="py-12">
                        <EmptyState
                          title="Aucun rendez-vous à afficher"
                          detail={
                            query
                              ? "Aucun résultat ne correspond à cette recherche."
                              : "Changez de filtre ou attendez une nouvelle demande patient."
                          }
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <section className="grid gap-5 xl:grid-cols-[0.75fr_1.25fr]">
          <Card id="excel" className="border-blue-100 shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileSpreadsheet className="h-5 w-5 text-blue-900" />
                Registre Excel
              </CardTitle>
              <CardDescription>Dernière mise à jour : {lastUpdatedLabel}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-sm leading-6 text-slate-700">
                <p>Registre courant : fichier utilisé aujourd&apos;hui par le cabinet.</p>
                <p>Copie de sécurité : copie du registre courant à conserver en cas de besoin.</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-slate-500">Demandes actives</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-950">{activeCount}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-slate-500">Demandes totales</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-950">{appointments.length}</p>
                </div>
              </div>
              <div className="grid gap-2">
                <Button asChild className="bg-blue-900 hover:bg-blue-800">
                  <a href="/api/appointments/export" download>
                    <Download className="mr-2 h-4 w-4" />
                    Télécharger le registre courant
                  </a>
                </Button>
                <Button asChild variant="outline" className="border-blue-100 bg-white">
                  <a href="/api/appointments/export/archive" download>
                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                    Télécharger une copie de sécurité
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card id="activite" className="border-blue-100 shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Activité récente</CardTitle>
              <CardDescription>Dernières actions du secrétariat et de l&apos;assistante.</CardDescription>
            </CardHeader>
            <CardContent>
              {audits.length > 0 ? (
                <div className="space-y-2">
                  {audits.slice(0, 10).map((audit) => (
                    <div
                      key={audit.id}
                      className="grid gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3 sm:grid-cols-[1fr_auto] sm:items-start"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{formatAction(audit.action)}</p>
                        <p className="text-xs text-slate-500">
                          {appointmentNameById.get(audit.appointmentId) ?? "Demande archivée"} · {formatActor(audit.actor)}
                        </p>
                      </div>
                      <p className="text-xs text-slate-500">{new Date(audit.createdAt).toLocaleString("fr-FR")}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Aucune activité récente" detail="Les actions apparaîtront ici." />
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  )
}

interface ManualAppointmentDialogContentProps {
  form: ManualAppointmentForm
  isCreating: boolean
  onChange: (field: keyof ManualAppointmentForm, value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

function ManualAppointmentDialogContent({
  form,
  isCreating,
  onChange,
  onSubmit,
}: ManualAppointmentDialogContentProps) {
  return (
    <DialogContent className="max-h-[92vh] overflow-y-auto border-blue-100 sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Ajouter un rendez-vous</DialogTitle>
        <DialogDescription>
          Saisie interne du secrétariat. Le rendez-vous sera ajouté au registre Excel courant.
        </DialogDescription>
      </DialogHeader>

      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="manual-patient">Patient</Label>
            <Input
              id="manual-patient"
              value={form.patientName}
              onChange={(event) => onChange("patientName", event.target.value)}
              placeholder="Nom complet"
              required
              minLength={2}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="manual-phone">Téléphone</Label>
            <Input
              id="manual-phone"
              value={form.contactPhone}
              onChange={(event) => onChange("contactPhone", event.target.value)}
              placeholder="+216 ..."
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="manual-email">E-mail</Label>
            <Input
              id="manual-email"
              value={form.contactEmail}
              onChange={(event) => onChange("contactEmail", event.target.value)}
              placeholder="patient@email.com"
              type="email"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="manual-status">Statut initial</Label>
            <select
              id="manual-status"
              value={form.status}
              onChange={(event) => onChange("status", event.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="pending_confirmation">Nouvelle demande à rappeler</option>
              <option value="confirmed">Patient contacté</option>
              <option value="scheduled">Inscrit dans l&apos;agenda</option>
              <option value="final_validated">RDV validé définitivement</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="manual-date">Date</Label>
            <Input
              id="manual-date"
              value={form.date}
              onChange={(event) => onChange("date", event.target.value)}
              type="date"
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="manual-time">Heure</Label>
            <Input
              id="manual-time"
              value={form.time}
              onChange={(event) => onChange("time", event.target.value)}
              type="time"
              required
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="manual-reason">Motif</Label>
          <Textarea
            id="manual-reason"
            value={form.reason}
            onChange={(event) => onChange("reason", event.target.value)}
            placeholder="Motif court ou information utile pour le rappel"
            className="min-h-20"
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="manual-notes">Note interne</Label>
          <Textarea
            id="manual-notes"
            value={form.notes}
            onChange={(event) => onChange("notes", event.target.value)}
            placeholder="Note optionnelle pour le secrétariat"
            className="min-h-20"
          />
        </div>

        <DialogFooter>
          <Button type="submit" disabled={isCreating} className="bg-blue-900 hover:bg-blue-800">
            {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
            Ajouter au registre
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

function countByStatus(appointments: AppointmentRecord[]): Stats {
  return appointments.reduce<Stats>(
    (acc, appointment) => {
      acc[appointment.status] += 1
      return acc
    },
    {
      pending_confirmation: 0,
      confirmed: 0,
      scheduled: 0,
      final_validated: 0,
      cancelled: 0,
    }
  )
}

function compareAppointmentsBySlot(a: AppointmentRecord, b: AppointmentRecord) {
  return `${a.slot.date}-${a.slot.time}-${a.patientName}`.localeCompare(`${b.slot.date}-${b.slot.time}-${b.patientName}`)
}

function getWeekStart(dateIso: string) {
  const date = new Date(`${dateIso}T00:00:00Z`)
  const day = date.getUTCDay()
  const delta = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

function buildWeeklyChartData(appointments: AppointmentRecord[]) {
  const byWeek = new Map<
    string,
    { weekStart: string; week: string; demandes: number; valides: number; annules: number }
  >()

  for (const appointment of appointments) {
    const weekStart = getWeekStart(appointment.slot.date)
    const metric = byWeek.get(weekStart) ?? {
      weekStart,
      week: formatShortDate(weekStart),
      demandes: 0,
      valides: 0,
      annules: 0,
    }
    metric.demandes += 1
    if (appointment.status === "final_validated") metric.valides += 1
    if (appointment.status === "cancelled") metric.annules += 1
    byWeek.set(weekStart, metric)
  }

  return Array.from(byWeek.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart)).slice(-8)
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${iso}T12:00:00`))
}

function formatShortDate(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${iso}T12:00:00`))
}

function formatDashboardTime(date: Date | null) {
  return date ? date.toLocaleTimeString("fr-FR") : "en cours"
}

function formatDashboardDateTime(date: Date | null) {
  if (!date) {
    return "en cours"
  }

  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatAction(action: string) {
  return ACTION_LABELS[action] ?? "Action enregistrée"
}

function formatActor(actor?: string) {
  if (!actor) return "Système"
  if (actor === "assistant") return "Assistante virtuelle"
  if (actor === "secretariat") return "Secrétariat"
  if (actor === "calendar") return "Agenda"
  if (actor === "system") return "Système"
  return actor
}

function nextActionLabel(status: AppointmentStatus) {
  if (status === "pending_confirmation") return "Rappeler le patient"
  if (status === "confirmed") return "Inscrire dans l'agenda ou valider après appel"
  if (status === "scheduled") return "Valider définitivement après appel"
  if (status === "final_validated") return "Aucune action requise"
  return "Réouvrir si la demande reprend"
}

function sourceBadgeLabel(appointment: AppointmentRecord) {
  return appointment.source === "secretariat" ? "Saisi par le secrétariat" : "Assistante virtuelle"
}

function transitionPathForInitialStatus(status: AppointmentStatus): AppointmentStatus[] {
  if (status === "confirmed") return ["confirmed"]
  if (status === "scheduled") return ["confirmed", "scheduled"]
  if (status === "final_validated") return ["confirmed", "final_validated"]
  return []
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  value: number | string
  detail: string
  tone: "amber" | "blue" | "green" | "slate"
}) {
  const toneClass = {
    amber: "bg-amber-50 text-amber-700 ring-amber-200",
    blue: "bg-blue-50 text-blue-700 ring-blue-200",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    slate: "bg-slate-100 text-slate-700 ring-slate-200",
  }[tone]

  return (
    <Card className="border-blue-100 shadow-sm">
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
        <div className={`rounded-lg p-3 ring-1 ${toneClass}`}>
          <Icon className="h-5 w-5" />
        </div>
      </CardContent>
    </Card>
  )
}

function WorkflowStep({ status, value }: { status: AppointmentStatus; value: number }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] }} />
        <span className="text-xl font-semibold text-slate-950">{value}</span>
      </div>
      <p className="mt-2 text-xs font-semibold text-slate-700">{STATUS_SHORT_LABELS[status]}</p>
      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{nextActionLabel(status)}</p>
    </div>
  )
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="py-8 text-center">
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </div>
  )
}

interface DashboardActionsProps {
  appointment: AppointmentRecord
  onUpdate: (id: string, status: AppointmentStatus) => void | Promise<void>
  mutatingId: string | null
  disableAll: boolean
}

function DashboardActions({ appointment, onUpdate, mutatingId, disableAll }: DashboardActionsProps) {
  const isCurrent = mutatingId === appointment.id
  const showSpinner = isCurrent && disableAll

  if (appointment.status === "pending_confirmation") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          onClick={() => void onUpdate(appointment.id, "confirmed")}
          disabled={disableAll}
          className="h-auto min-h-9 bg-blue-900 hover:bg-blue-800"
        >
          {showSpinner ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PhoneCall className="mr-2 h-4 w-4" />}
          Marquer comme contacté
        </Button>
        <CancelButton appointment={appointment} onUpdate={onUpdate} disabled={disableAll} />
      </div>
    )
  }

  if (appointment.status === "confirmed") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          onClick={() => void onUpdate(appointment.id, "scheduled")}
          disabled={disableAll}
          className="h-auto min-h-9 bg-blue-900 hover:bg-blue-800"
        >
          {showSpinner ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CalendarCheck className="mr-2 h-4 w-4" />}
          Inscrire dans l&apos;agenda
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void onUpdate(appointment.id, "final_validated")}
          disabled={disableAll}
          className="h-auto min-h-9 whitespace-normal"
        >
          <Check className="mr-2 h-4 w-4" />
          Valider définitivement après appel
        </Button>
        <CancelButton appointment={appointment} onUpdate={onUpdate} disabled={disableAll} />
      </div>
    )
  }

  if (appointment.status === "scheduled") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void onUpdate(appointment.id, "final_validated")}
          disabled={disableAll}
          className="h-auto min-h-9 whitespace-normal"
        >
          {showSpinner ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
          Valider définitivement après appel
        </Button>
        <CancelButton appointment={appointment} onUpdate={onUpdate} disabled={disableAll} />
      </div>
    )
  }

  return (
    <div className="flex justify-end">
      <Button
        size="sm"
        variant="secondary"
        onClick={() => void onUpdate(appointment.id, "pending_confirmation")}
        disabled={disableAll}
      >
        {showSpinner ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
        Réouvrir
      </Button>
    </div>
  )
}

function CancelButton({
  appointment,
  onUpdate,
  disabled,
}: {
  appointment: AppointmentRecord
  onUpdate: (id: string, status: AppointmentStatus) => void | Promise<void>
  disabled: boolean
}) {
  return (
    <Button size="sm" variant="outline" onClick={() => void onUpdate(appointment.id, "cancelled")} disabled={disabled}>
      <X className="mr-2 h-4 w-4" />
      Annuler
    </Button>
  )
}
