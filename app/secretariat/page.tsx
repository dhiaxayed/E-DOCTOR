import { listAppointmentAudits, listAppointments } from "@/lib/appointments"

import { SecretariatDashboard } from "./secretariat-dashboard"

export const dynamic = "force-dynamic"

export default async function SecretariatPage() {
  const [appointments, audits] = await Promise.all([listAppointments(), listAppointmentAudits(120)])
  return <SecretariatDashboard initialAppointments={appointments} initialAudits={audits} />
}
