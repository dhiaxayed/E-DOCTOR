import Pusher from "pusher"

const appId = process.env.PUSHER_APP_ID
const key = process.env.PUSHER_KEY
const secret = process.env.PUSHER_SECRET
const cluster = process.env.PUSHER_CLUSTER

const enabled = Boolean(appId && key && secret && cluster)

let client: Pusher | null = null

function getClient() {
  if (!enabled) {
    return null
  }

  if (!client) {
    client = new Pusher({
      appId: appId!,
      key: key!,
      secret: secret!,
      cluster: cluster!,
      useTLS: true,
    })
  }

  return client
}

export async function publishAppointmentEvent(
  event: "created" | "updated",
  payload: unknown
) {
  const instance = getClient()
  if (!instance) {
    return
  }

  await instance.trigger("appointments", `appointment.${event}`, payload)
}

export function realtimeStatus() {
  return {
    enabled,
    key,
    cluster,
  }
}
