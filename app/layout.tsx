import type { Metadata, Viewport } from "next"
import { Inter, Playfair_Display } from "next/font/google"

import "./globals.css"
import { SiteHeader } from "@/components/site-header"
import { Toaster } from "@/components/ui/toaster"

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair" })
const siteUrl = (() => {
  try {
    return new URL(process.env.SITE_URL ?? "http://localhost:3000")
  } catch {
    return new URL("http://localhost:3000")
  }
})()

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: "Dr Nourhaine Ben Said ElMeddeb · Psychologue clinicienne",
    template: "%s · Dr Nourhaine Ben Said ElMeddeb",
  },
  description:
    "Consultations en psychologie clinique à Menzel Temime : accompagnement personnalisé, téléconsultations et programmes dédiés.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Dr Nourhaine Ben Said ElMeddeb · Psychologue clinicienne",
    description:
      "Consultations en psychologie clinique à Menzel Temime : accompagnement personnalisé, téléconsultations et programmes dédiés.",
    url: "/",
    siteName: "Cabinet de Psychologie et de Consulting",
    locale: "fr_FR",
    type: "website",
    images: [
      {
        url: "/images/nourhaine-ben-said-elmeddeb.jpg",
        width: 1200,
        height: 630,
        alt: "Dr Nourhaine Ben Said ElMeddeb",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Dr Nourhaine Ben Said ElMeddeb · Psychologue clinicienne",
    description:
      "Consultations en psychologie clinique à Menzel Temime : accompagnement personnalisé, téléconsultations et programmes dédiés.",
    images: ["/images/nourhaine-ben-said-elmeddeb.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1e3a8a",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr" className={`${inter.variable} ${playfair.variable}`}>
      <body className="relative min-h-screen antialiased">
        <div className="pointer-events-none fixed inset-0 -z-10 opacity-70">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,hsla(223,65%,46%,0.12),transparent_55%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,hsla(176,56%,44%,0.08),transparent_45%)]" />
        </div>
        <div className="flex min-h-screen flex-col">
          <SiteHeader />
          <main className="flex-1 bg-transparent">{children}</main>
        </div>
        <Toaster />
      </body>
    </html>
  )
}
