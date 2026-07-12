"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { FileSpreadsheet, Menu, Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet"

const primaryNavItems = [
  { label: "Accueil", href: "/#hero" },
  { label: "Approche", href: "/#about" },
  { label: "Services", href: "/#consultations" },
  { label: "Programmes", href: "/#programs" },
]

const secondaryNavItems = [
  { label: "FAQ", href: "/#faq" },
  { label: "Secrétariat", href: "/secretariat" },
]

const contactNavItem = { label: "Contact", href: "/#contact" }

const mobileNavItems = [...primaryNavItems, contactNavItem, ...secondaryNavItems]

function isCurrent(pathname: string, href: string) {
  if (href === "/secretariat") {
    return pathname.startsWith("/secretariat")
  }

  if (href === "/") {
    return pathname === "/"
  }

  if (href.startsWith("/#")) {
    return pathname === "/"
  }

  return pathname === href
}

export function SiteHeader() {
  const pathname = usePathname()
  const [isScrolled, setIsScrolled] = useState(false)
  const isSecretariat = pathname.startsWith("/secretariat")

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 16)
    }

    handleScroll()
    window.addEventListener("scroll", handleScroll, { passive: true })

    return () => {
      window.removeEventListener("scroll", handleScroll)
    }
  }, [])

  if (isSecretariat) {
    return (
      <header
        className={cn(
          "sticky top-0 z-40 w-full transition-all duration-300",
          isScrolled
            ? "border-b border-blue-100/80 bg-white/95 backdrop-blur-xl shadow-lg"
            : "border-b border-blue-100/60 bg-white/90 backdrop-blur"
        )}
      >
        <div className="mx-auto flex max-w-[90rem] flex-nowrap items-center gap-3 px-6 py-3 sm:px-10 lg:px-16">
          <Link href="/secretariat" className="flex min-w-0 flex-1 flex-col gap-1 text-slate-900 lg:flex-initial">
            <span className="truncate text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
              Cabinet de psychologie
            </span>
            <span className="truncate text-[21px] font-semibold leading-[1.15] text-slate-900" style={{ fontFamily: "var(--font-serif)" }}>
              Back-office secrétariat
            </span>
            <span className="truncate text-[11px] font-medium uppercase tracking-[0.3em] text-slate-400/80">
              Rendez-vous · Registre Excel
            </span>
          </Link>

          <nav className="order-3 hidden flex-1 justify-center lg:flex">
            <ul className="flex items-center gap-4">
              <li>
                <Link href="/secretariat#vue-ensemble" className="text-sm font-medium text-blue-900">
                  Pilotage
                </Link>
              </li>
              <li>
                <Link href="/secretariat#priorites" className="text-sm font-medium text-slate-600 hover:text-blue-900">
                  Demandes
                </Link>
              </li>
              <li>
                <Link href="/secretariat#registre" className="text-sm font-medium text-slate-600 hover:text-blue-900">
                  Registre
                </Link>
              </li>
              <li>
                <Link href="/secretariat#excel" className="text-sm font-medium text-slate-600 hover:text-blue-900">
                  Excel
                </Link>
              </li>
            </ul>
          </nav>

          <div className="order-2 flex shrink-0 items-center justify-end gap-2 sm:order-3 lg:flex-[0_0_auto]">
            <Button
              className="hidden rounded-full bg-blue-900 px-4 text-sm font-semibold text-white hover:bg-blue-800 sm:inline-flex"
              onClick={() => {
                window.dispatchEvent(new Event("secretariat:create-appointment"))
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Ajouter un RDV
            </Button>
            <Button
              asChild
              variant="outline"
              className="hidden rounded-full border-blue-100 bg-white/85 px-4 text-sm font-semibold text-slate-600 hover:text-blue-900 sm:inline-flex"
            >
              <a href="/api/appointments/export" download>
                <FileSpreadsheet className="mr-2 h-4 w-4" />
                Registre courant
              </a>
            </Button>

            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 rounded-full border-blue-100 bg-white/80 text-slate-700 hover:text-blue-900 lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                  <span className="sr-only">Ouvrir la navigation</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-full max-w-xs border-l border-blue-100/60 bg-white/95 pt-20">
                <div className="flex flex-col space-y-6">
                  <Link href="/secretariat" className="text-lg font-semibold text-slate-900">
                    Back-office
                  </Link>
                  <nav className="flex flex-col space-y-3">
                    {[
                      { label: "Pilotage", href: "/secretariat#vue-ensemble" },
                      { label: "Demandes", href: "/secretariat#priorites" },
                      { label: "Registre", href: "/secretariat#registre" },
                      { label: "Excel", href: "/secretariat#excel" },
                    ].map((item) => (
                      <SheetClose asChild key={item.href}>
                        <Link
                          href={item.href}
                          className="rounded-full px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-blue-50 hover:text-blue-900"
                        >
                          {item.label}
                        </Link>
                      </SheetClose>
                    ))}
                  </nav>
                  <div className="flex flex-col gap-3">
                    <SheetClose asChild>
                      <Button
                        className="rounded-full bg-blue-900 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
                        onClick={() => {
                          window.dispatchEvent(new Event("secretariat:create-appointment"))
                        }}
                      >
                        Ajouter un RDV
                      </Button>
                    </SheetClose>
                    <SheetClose asChild>
                      <Button
                        asChild
                        variant="outline"
                        className="rounded-full border-blue-100 bg-white/90 px-5 py-2 text-sm font-semibold text-slate-600 hover:text-blue-900"
                      >
                        <a href="/api/appointments/export" download>
                          Registre courant
                        </a>
                      </Button>
                    </SheetClose>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
    )
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full transition-all duration-300",
        isScrolled
          ? "border-b border-blue-100/80 bg-white/95 backdrop-blur-xl shadow-lg"
          : "border-b border-transparent bg-white/80 backdrop-blur"
      )}
    >
  <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center gap-4 px-6 py-3 sm:px-10 lg:px-16 lg:flex-nowrap">
        <Link href="/" className="flex flex-shrink-0 flex-col gap-1 text-slate-900">
          <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
            Cabinet de psychologie
          </span>
          <span className="text-[21px] font-semibold leading-[1.15] text-slate-900" style={{ fontFamily: "var(--font-serif)" }}>
            Dr. Nourhaine Ben Said ElMeddeb
          </span>
          <span className="text-[11px] font-medium uppercase tracking-[0.3em] text-slate-400/80">
            Psychologie clinique · Menzel Temime
          </span>
        </Link>

        <nav className="order-3 hidden flex-1 justify-center lg:flex">
          <ul className="flex items-center gap-4">
            {primaryNavItems.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={cn(
                    "text-sm font-medium text-slate-600 transition-colors",
                    isCurrent(pathname, item.href)
                      ? "text-blue-900"
                      : "hover:text-blue-900"
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="order-2 flex flex-1 items-center justify-end gap-3 sm:order-3 lg:flex-[0_0_auto]">
          <div className="hidden items-center gap-4 pr-4 text-sm text-slate-500 lg:flex">
            {secondaryNavItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "transition-colors hover:text-blue-900",
                  isCurrent(pathname, item.href) && "text-blue-900"
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>
          <Button
            asChild
            className="rounded-full border border-transparent bg-blue-900 px-5 py-2 text-sm font-semibold text-white shadow-md shadow-blue-900/15 transition hover:bg-blue-800"
          >
            <Link href="/#contact">Réserver un créneau</Link>
          </Button>
          <Button
            variant="outline"
            className="rounded-full border-blue-100 bg-white/85 px-5 py-2 text-sm font-semibold text-slate-600 transition hover:border-blue-200 hover:text-blue-900"
            onClick={() => {
              window.dispatchEvent(new Event("assistant:open"))
            }}
          >
            Assistante virtuelle
          </Button>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <Button
            asChild
            size="sm"
            className="rounded-full border border-transparent bg-blue-900 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
          >
            <Link href="/#contact">Rendez-vous</Link>
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-full border-blue-100 bg-white/80 text-slate-700 hover:text-blue-900"
              >
                <Menu className="h-5 w-5" />
                <span className="sr-only">Ouvrir la navigation</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full max-w-xs border-l border-blue-100/60 bg-white/95 pt-20">
              <div className="flex flex-col space-y-6">
                <Link href="/" className="text-lg font-semibold text-slate-900">
                  Accueil
                </Link>
                <nav className="flex flex-col space-y-3">
                  {mobileNavItems.map((item) => (
                    <SheetClose asChild key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "rounded-full px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-blue-50 hover:text-blue-900",
                          isCurrent(pathname, item.href) && "bg-blue-100/80 text-blue-900"
                        )}
                      >
                        {item.label}
                      </Link>
                    </SheetClose>
                  ))}
                </nav>
                <div className="flex flex-col gap-3">
                  <SheetClose asChild>
                    <Button
                      className="rounded-full bg-blue-900 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
                      onClick={() => {
                        window.location.hash = "contact"
                      }}
                    >
                      Réserver un créneau
                    </Button>
                  </SheetClose>
                  <SheetClose asChild>
                    <Button
                      variant="outline"
                      className="rounded-full border-blue-100 bg-white/90 px-5 py-2 text-sm font-semibold text-slate-600 hover:border-blue-200 hover:text-blue-900"
                      onClick={() => {
                        window.dispatchEvent(new Event("assistant:open"))
                      }}
                    >
                      Assistante virtuelle
                    </Button>
                  </SheetClose>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
