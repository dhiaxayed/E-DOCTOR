import { PrismaClient } from "@prisma/client"

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

const createPrismaClient = () =>
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  })

export const isPrismaConfigured = Boolean(process.env.DATABASE_URL)

let prismaInstance: PrismaClient | undefined =
  process.env.NODE_ENV !== "production" ? globalForPrisma.prisma : undefined

export class PrismaNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL n'est pas défini. Configurez la connexion à la base de données pour activer Prisma.")
    this.name = "PrismaNotConfiguredError"
  }
}

export function getPrismaClient(): PrismaClient {
  if (!isPrismaConfigured) {
    throw new PrismaNotConfiguredError()
  }

  if (prismaInstance) {
    return prismaInstance
  }

  const client = createPrismaClient()

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = client
    prismaInstance = client
    return client
  }

  prismaInstance = client
  return client
}

export const prisma = isPrismaConfigured ? getPrismaClient() : undefined
