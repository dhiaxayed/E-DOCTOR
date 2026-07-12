"use client"

/* eslint-disable react/no-unescaped-entities */

import { useEffect, useRef, useState } from "react"
import { motion } from "framer-motion"
import Link from "next/link"
import type { LucideIcon } from "lucide-react"
import {
  Brain,
  Users,
  Stethoscope,
  MessageSquareHeart,
  NotebookText,
  ShieldCheck,
  MapPin,
  Phone,
  Mail,
  Clock,
  CheckCircle,
  HelpCircle,
  Video,
  GraduationCap,
} from "lucide-react"
import Image from "next/image"

import { ChatbotWidget } from "@/components/chatbot-widget"
import { ContactFormCard } from "@/components/contact/contact-form-card"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const fadeInUp = {
  initial: { opacity: 0, y: 40 },
  whileInView: { opacity: 1, y: 0 },
  transition: { duration: 0.5, ease: "easeOut" },
}

const staggerContainer = {
  initial: {},
  whileInView: {
    transition: {
      staggerChildren: 0.12,
    },
  },
}

const cardVariants = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0 },
}

const sectionVariants = {
  hidden: { opacity: 0, y: 60 },
  visible: { opacity: 1, y: 0 },
}

const sectionTransition = { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const }

const sectionViewport = { once: true, amount: 0.25 }

type Consultation = {
  title: string
  description: string
  icon: LucideIcon
  points: string[]
}

type Program = {
  title: string
  description: string
  icon: LucideIcon
}

type Faq = {
  question: string
  answer: string
}

const highlights = [
  "Psychologue clinicienne au Cabinet de Psychologie et de Consulting",
  "Accompagnement spécialisé à l'UTAIM Menzel Temime",
  "Expérience hospitalière à Habib Thameur et Charles Nicolle",
]

const experiences = [
  "Psychologue – Cabinet de Psychologie et de Consulting, Menzel Temime",
  "Psychologue – UTAIM Menzel Temime (Centre Al Ons d'éducation spécialisée)",
  "Psychologue stagiaire – Hôpital Habib Thameur",
  "Psychologue stagiaire – Hôpital Charles Nicolle, Tunis",
]

const education = [
  "Faculté des Sciences Humaines et Sociales de Tunis – Université de Tunis (FAC 9 Avril 1938)",
]

const stats = [
  { label: "Années d'expérience", value: "+5" },
  { label: "Patients accompagnés", value: "450+" },
  { label: "Consultations/an", value: "600" },
]

const consultations: Consultation[] = [
  {
  title: "Évaluation psychologique initiale",
  description: "Analyse clinique complète pour poser un diagnostic précis et définir un plan d'accompagnement structuré.",
    icon: Stethoscope,
    points: [
      "Anamnèse détaillée et bilan des symptômes",
      "Identification des facteurs de vulnérabilité",
      "Proposition d'un protocole personnalisé",
    ],
  },
  {
  title: "Consultation de suivi",
  description: "Suivi régulier et ajustement des approches thérapeutiques selon l'évolution de vos besoins.",
    icon: Brain,
    points: [
      "Monitoring des effets secondaires",
      "Travail sur la prévention des rechutes",
      "Adaptation du plan thérapeutique",
    ],
  },
  {
    title: "Thérapie de couple et famille",
    description: "Accompagnement systémique pour restaurer le dialogue et les repères au sein du foyer.",
    icon: Users,
    points: [
      "Séances conjointes et individuelles",
      "Gestion des conflits et écoute active",
      "Plan d'action partagé entre les membres",
    ],
  },
  {
    title: "Téléconsultation sécurisée",
    description: "Séances à distance via une plateforme agréée pour garantir continuité et accessibilité des soins.",
    icon: Video,
    points: [
      "Connexion cryptée et confidentialité garantie",
      "Documents envoyés après chaque séance",
      "Idéal en cas de déplacement ou de contraintes horaires",
    ],
  },
]

const programs: Program[] = [
  {
    title: "Programme Burn-out Professionnel",
    description: "Diagnostic différentiel avec les autres troubles, arrêt de travail coordonné et protocole de reprise graduée.",
    icon: ShieldCheck,
  },
  {
    title: "Accompagnement Post-Traumatique",
    description: "Prise en charge des états de stress post-traumatiques avec EMDR, TCC et techniques d'ancrage corporelles.",
    icon: MessageSquareHeart,
  },
  {
    title: "Parcours Adolescents & Jeunes Adultes",
    description: "Entretiens dédiés pour troubles anxieux, phobies scolaires ou troubles de l'humeur avec suivi parental.",
    icon: NotebookText,
  },
]

const faqs: Faq[] = [
  {
    question: "Quelle différence entre une consultation psychiatrique et psychologique ?",
    answer:
      "Le psychiatre pose un diagnostic médical et peut prescrire un traitement. Les dimensions psychothérapeutiques sont également travaillées pour un accompagnement complet.",
  },
  {
    question: "Combien de temps dure un suivi ?",
    answer:
      "Tout dépend de vos objectifs : un protocole ciblé s'étend sur 8 à 12 séances, tandis qu'un suivi de fond peut se déployer sur plusieurs mois avec des bilans réguliers.",
  },
  {
    question: "Les séances sont-elles prises en charge ?",
    answer:
      "Certaines mutuelles remboursent partiellement les consultations psychiatriques. Un reçu peut être remis à l'issue de chaque séance pour vos démarches.",
  },
  {
    question: "Comment préparer la première séance ?",
    answer:
      "Rassemblez les éléments médicaux utiles (ordonnances, bilans). Réfléchissez aux situations qui vous préoccupent le plus et à vos attentes pour ce suivi.",
  },
]

export default function HomePage() {
  const [contactModalOpen, setContactModalOpen] = useState(false)
  const [hasShownContactModal, setHasShownContactModal] = useState(false)
  const contactSectionRef = useRef<HTMLElement | null>(null)

  const openAssistant = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("assistant:open"))
    }
  }

  useEffect(() => {
    if (hasShownContactModal) {
      return
    }

    const section = contactSectionRef.current
    if (!section) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setContactModalOpen(true)
            setHasShownContactModal(true)
            observer.disconnect()
          }
        })
      },
      {
        threshold: 0.55,
      }
    )

    observer.observe(section)

    return () => {
      observer.disconnect()
    }
  }, [hasShownContactModal])

  return (
    <div className="min-h-screen text-slate-900">
      <ChatbotWidget />

      <Dialog open={contactModalOpen} onOpenChange={setContactModalOpen}>
        <DialogContent className="max-w-md gap-5 rounded-3xl border-slate-200 bg-white/95 p-8 shadow-xl">
          <DialogHeader className="space-y-2 text-left">
            <DialogTitle className="text-2xl font-semibold text-slate-900">
              Ligne occupée ? Notre assistante vous aide
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-600">
              Si le standard est déjà en conversation, notre assistante virtuelle peut vérifier immédiatement les créneaux
              disponibles et enregistrer vos préférences.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-slate-600">
            <p className="flex items-start gap-3">
              <CheckCircle className="mt-1 h-4 w-4 text-blue-900" />
              Priorité donnée aux demandes urgentes et aux suivis en cours.
            </p>
            <p className="flex items-start gap-3">
              <CheckCircle className="mt-1 h-4 w-4 text-blue-900" />
              Confirmation envoyée par e-mail ou SMS une fois le secrétariat disponible.
            </p>
          </div>
          <DialogFooter className="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              className="rounded-full border-slate-200 text-xs font-semibold uppercase tracking-[0.25em] text-slate-600"
              onClick={() => setContactModalOpen(false)}
            >
              Plus tard
            </Button>
            <Button
              className="rounded-full bg-blue-900 text-xs font-semibold uppercase tracking-[0.25em] text-white shadow-sm hover:bg-blue-800"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new Event("assistant:open"))
                }
                setContactModalOpen(false)
              }}
            >
              Ouvrir l'assistant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <section id="hero" className="relative overflow-hidden bg-gradient-to-br from-white/80 via-blue-50 to-sky-50/60">
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8 }}
        >
          <motion.span
            className="absolute -right-24 top-[-6rem] h-[28rem] w-[28rem] rounded-full bg-gradient-to-br from-blue-200/60 via-blue-300/30 to-transparent"
            animate={{ y: [0, 20, -10, 0], rotate: [0, 5, -8, 0] }}
            transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.span
            className="absolute left-[-10rem] top-[6rem] h-[24rem] w-[24rem] rounded-full bg-gradient-to-br from-teal-200/50 via-white/0 to-transparent"
            animate={{ y: [0, -16, 8, 0], rotate: [0, -6, 3, 0] }}
            transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          />
        </motion.div>
  <div className="relative mx-auto flex w-full max-w-[90rem] flex-col gap-16 px-6 py-24 sm:px-10 lg:px-16 lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <motion.div initial="initial" whileInView="whileInView" variants={staggerContainer} viewport={{ once: true }}>
            <motion.span
              className="inline-flex items-center gap-2 rounded-full bg-blue-900/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-blue-900"
              variants={fadeInUp}
            >
              Cabinet de psychologie & consulting · Menzel Temime
            </motion.span>
            <motion.h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl lg:text-6xl" variants={fadeInUp}>
              Un accompagnement clinique sur-mesure pour rétablir votre équilibre intérieur
            </motion.h1>
            <motion.p className="mt-6 max-w-2xl text-base leading-relaxed text-slate-600" variants={fadeInUp}>
              Consultations au cabinet et en téléconsultation pour les troubles anxieux, le traumatisme, les difficultés
              familiales et la prévention du burn-out. Une démarche scientifique, soutenue par un cadre confidentiel et des
              protocoles ajustés à chaque patient.
            </motion.p>
            <motion.div className="mt-10 flex flex-col gap-4 sm:flex-row" variants={fadeInUp}>
              <Button
                size="lg"
                className="rounded-full bg-blue-900 px-8 py-3 text-sm font-semibold uppercase tracking-[0.22em] text-white shadow-lg shadow-blue-900/20 transition hover:bg-blue-800"
                onClick={openAssistant}
              >
                Prendre rendez-vous
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-full border-blue-200 bg-white/80 px-8 py-3 text-sm font-semibold uppercase tracking-[0.22em] text-blue-900 transition hover:border-blue-300 hover:bg-blue-50"
              >
                <Link href="/#contact">Contacter le cabinet</Link>
              </Button>
            </motion.div>
            <motion.ul className="mt-10 grid gap-4 sm:grid-cols-2" variants={fadeInUp}>
              {highlights.map((item) => (
                <li key={item} className="flex items-start gap-3 rounded-2xl border border-blue-100/80 bg-white/70 px-4 py-3 text-sm text-slate-600 shadow-sm">
                  <span className="mt-1 inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                    <CheckCircle className="h-4 w-4" />
                  </span>
                  {item}
                </li>
              ))}
            </motion.ul>
            <motion.div className="mt-12 grid gap-4 sm:grid-cols-3" variants={fadeInUp}>
              {stats.map((stat) => (
                <motion.div
                  key={stat.label}
                  whileHover={{ translateY: -6, boxShadow: "0 18px 45px -20px rgba(15,31,66,0.35)" }}
                >
                  <Card className="rounded-3xl border border-blue-100 bg-white/90 p-6 text-center shadow-md">
                    <div className="text-3xl font-semibold text-blue-900">{stat.value}</div>
                    <div className="mt-2 text-xs uppercase tracking-[0.28em] text-slate-500">{stat.label}</div>
                  </Card>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>

          <motion.div
            className="relative"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            viewport={{ once: true }}
          >
            <div className="rounded-[2.75rem] border border-white/60 bg-white/90 p-6 shadow-[0_35px_120px_-35px_rgba(15,31,66,0.35)] backdrop-blur">
              <div className="relative overflow-hidden rounded-[2.2rem] border border-blue-100/70">
                <motion.span
                  className="absolute inset-0 bg-gradient-to-t from-blue-900/10 via-transparent to-transparent"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.8, delay: 0.3 }}
                />
                <Image
                  alt="Dr Nourhaine Ben Said ElMeddeb"
                  className="h-[480px] w-full object-cover"
                  height={640}
                  src="/images/356803107_108517632294419_5070947666858591469_n%20%282%29.jpg"
                  width={512}
                  priority
                />
              </div>
              <div className="mt-6 flex flex-col gap-4 rounded-2xl bg-blue-900/5 px-5 py-5 text-sm text-slate-600">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-1 h-5 w-5 text-blue-900" />
                  <span>Nourhaine Ben Said ElMeddeb – Psychologue clinicienne</span>
                </div>
                <div className="flex items-start gap-3">
                  <Stethoscope className="mt-1 h-5 w-5 text-blue-900" />
                  <span>Cabinet de Psychologie et de Consulting · UTAIM Menzel Temime</span>
                </div>
                <div className="flex items-start gap-3">
                  <GraduationCap className="mt-1 h-5 w-5 text-blue-900" />
                  <span>Diplômée de la Faculté des Sciences Humaines et Sociales de Tunis (FAC 9 Avril 1938)</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <motion.section
        id="about"
        className="relative overflow-hidden bg-white/92 py-24"
        initial="hidden"
        whileInView="visible"
        viewport={sectionViewport}
        variants={sectionVariants}
        transition={sectionTransition}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-blue-50/40 via-white to-transparent" aria-hidden />
  <div className="relative mx-auto grid w-full max-w-[90rem] gap-12 px-6 sm:px-10 lg:px-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
          <motion.div
            className="space-y-6"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true }}
          >
            <span className="rounded-full bg-blue-900/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-blue-900">
              À propos
            </span>
            <h2 className="text-3xl font-semibold sm:text-4xl">Nourhaine Ben Said ElMeddeb</h2>
            <p className="text-base leading-relaxed text-slate-600">
              Psychologue clinicienne d'orientation intégrative, Nourhaine Ben Said ElMeddeb accompagne enfants, adolescents et
              adultes dans leur parcours thérapeutique. Son approche concilie les recommandations scientifiques récentes avec
              une écoute active ancrée dans la réalité sociale tunisienne.
            </p>
            <Card className="rounded-3xl border border-blue-100/80 bg-gradient-to-br from-white to-blue-50/40 p-8 shadow-md">
              <h3 className="text-lg font-semibold text-slate-800">Expériences professionnelles</h3>
              <ul className="mt-4 space-y-3 text-sm text-slate-600">
                {experiences.map((experience) => (
                  <li key={experience} className="flex items-start gap-3">
                    <span className="mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                      <CheckCircle className="h-3 w-3" />
                    </span>
                    {experience}
                  </li>
                ))}
              </ul>
            </Card>
          </motion.div>

          <motion.div
            className="space-y-6"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            viewport={{ once: true }}
          >
            <Card className="rounded-3xl border border-blue-100 bg-white p-8 shadow-md">
              <h3 className="text-lg font-semibold text-slate-800">Spécialités cliniques</h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Troubles anxieux, accompagnement des troubles neurodéveloppementaux, prise en charge du trauma et soutien
                psycho-social en contexte professionnel. Travail en partenariat avec les familles et les institutions éducatives.
              </p>
            </Card>
            <Card className="rounded-3xl border border-blue-100 bg-white p-8 shadow-md">
              <h3 className="text-lg font-semibold text-slate-800">Formation</h3>
              <ul className="mt-4 space-y-3 text-sm text-slate-600">
                {education.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                      <GraduationCap className="h-3 w-3" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </motion.div>
        </div>
      </motion.section>

      <motion.section
        id="consultations"
        className="relative overflow-hidden bg-gradient-to-b from-white via-blue-50/50 to-white py-24"
        initial="hidden"
        whileInView="visible"
        viewport={sectionViewport}
        variants={sectionVariants}
        transition={sectionTransition}
      >
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-blue-100/30 to-transparent" aria-hidden />
  <div className="relative mx-auto w-full max-w-[90rem] px-6 sm:px-10 lg:px-16">
          <motion.div
            className="mb-14 text-center"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true }}
          >
            <span className="rounded-full bg-blue-900/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-blue-900">
              Types de consultation
            </span>
            <h2 className="mt-6 text-3xl font-semibold sm:text-4xl">Des consultations adaptées à chaque situation</h2>
            <p className="mt-4 text-base text-slate-600">
              Les rendez-vous sont modulés en durée et en fréquence selon vos besoins. Chaque séance se conclut par un plan
              d'action concret.
            </p>
          </motion.div>

          <motion.div
            className="grid gap-8 lg:grid-cols-2"
            initial="initial"
            whileInView="whileInView"
            viewport={{ once: true, amount: 0.3 }}
            variants={staggerContainer}
          >
            {consultations.map((consultation) => {
              const Icon = consultation.icon

              return (
                <motion.div
                  key={consultation.title}
                  variants={cardVariants}
                  initial="initial"
                  whileInView="whileInView"
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  viewport={{ once: true, amount: 0.35 }}
                  whileHover={{ y: -10 }}
                >
                  <Card className="h-full rounded-3xl border border-blue-100/70 bg-white px-10 py-12 shadow-[0_25px_90px_-50px_rgba(15,31,66,0.4)] transition">
                    <Icon className="h-10 w-10 text-blue-900" />
                    <h3 className="mt-6 text-2xl font-semibold text-slate-900">{consultation.title}</h3>
                    <p className="mt-4 text-sm text-slate-600">{consultation.description}</p>
                    <ul className="mt-6 space-y-3 text-sm text-slate-600">
                      {consultation.points.map((point) => (
                        <li key={point} className="flex items-start gap-3">
                          <span className="mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                            <CheckCircle className="h-3 w-3" />
                          </span>
                          {point}
                        </li>
                      ))}
                    </ul>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>
        </div>
      </motion.section>

      <motion.section
        id="programs"
        className="relative overflow-hidden bg-white py-24"
        initial="hidden"
        whileInView="visible"
        viewport={sectionViewport}
        variants={sectionVariants}
        transition={sectionTransition}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-blue-50/60 via-white to-teal-50/40" aria-hidden />
  <div className="relative mx-auto grid w-full max-w-[90rem] gap-12 px-6 sm:px-10 lg:px-16 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <motion.div
            className="space-y-6"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true }}
          >
            <span className="rounded-full bg-blue-900/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-blue-900">
              Parcours spécialisés
            </span>
            <h2 className="text-3xl font-semibold sm:text-4xl">Des programmes construits sur mesure</h2>
            <p className="text-base text-slate-600">
              Pour les situations complexes, des parcours combinent psychothérapie, suivi médicamenteux et outils de
              psychoéducation afin de consolider vos progrès sur la durée.
            </p>
            <motion.div
              className="grid gap-4 sm:grid-cols-2"
              initial="initial"
              whileInView="whileInView"
              viewport={{ once: true, amount: 0.3 }}
              variants={staggerContainer}
            >
              {programs.map((program) => {
                const Icon = program.icon

                return (
                  <motion.div
                    key={program.title}
                    variants={cardVariants}
                    initial="initial"
                    whileInView="whileInView"
                    transition={{ duration: 0.45, ease: "easeOut" }}
                    viewport={{ once: true, amount: 0.35 }}
                    whileHover={{ y: -8, scale: 1.01, transition: { type: "spring", stiffness: 250, damping: 20 } }}
                  >
                    <Card className="h-full rounded-3xl border border-blue-100/70 bg-white/90 p-6 shadow-md">
                      <Icon className="h-9 w-9 text-blue-900" />
                      <h3 className="mt-4 text-lg font-semibold text-slate-900">{program.title}</h3>
                      <p className="mt-2 text-sm text-slate-600">{program.description}</p>
                    </Card>
                  </motion.div>
                )
              })}
            </motion.div>
          </motion.div>

          <motion.div
            className="rounded-[2.5rem] border border-blue-100/70 bg-white/90 p-10 shadow-[0_35px_120px_-40px_rgba(15,31,66,0.4)]"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1 }}
            viewport={{ once: true }}
          >
            <div className="space-y-5 text-sm text-slate-600">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-1 h-5 w-5 text-blue-900" />
                Support psychiatrique coordonné avec vos autres spécialistes si nécessaire.
              </div>
              <div className="flex items-start gap-3">
                <MessageSquareHeart className="mt-1 h-5 w-5 text-blue-900" />
                Ateliers de psychoéducation et de gestion du stress proposés en groupe restreint.
              </div>
              <div className="flex items-start gap-3">
                <NotebookText className="mt-1 h-5 w-5 text-blue-900" />
                Dossiers de suivi remis après chaque phase pour mesurer vos avancées.
              </div>
            </div>
            <Button
              size="lg"
              className="mt-8 w-full rounded-full bg-blue-900 text-white shadow-lg shadow-blue-900/20 hover:bg-blue-800"
              onClick={openAssistant}
            >
              Demander un programme dédié
            </Button>
          </motion.div>
        </div>
      </motion.section>

      <motion.section
        id="faq"
        className="bg-white py-24"
        initial="hidden"
        whileInView="visible"
        viewport={sectionViewport}
        variants={sectionVariants}
        transition={sectionTransition}
      >
  <div className="mx-auto w-full max-w-[90rem] px-6 sm:px-10 lg:px-16">
          <motion.div
            className="mb-12 text-center"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true }}
          >
            <span className="inline-flex items-center justify-center gap-2 rounded-full bg-blue-900/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-blue-900">
              <HelpCircle className="h-4 w-4" />
              Questions fréquentes
            </span>
            <h2 className="mt-6 text-3xl font-semibold sm:text-4xl">FAQ avant votre première consultation</h2>
            <p className="mt-4 text-base text-slate-600">
              Ces réponses synthétisent les interrogations les plus courantes. N'hésitez pas à nous contacter pour toute
              précision complémentaire.
            </p>
          </motion.div>

          <motion.div
            className="grid gap-6 lg:grid-cols-2"
            initial="initial"
            whileInView="whileInView"
            viewport={{ once: true, amount: 0.3 }}
            variants={staggerContainer}
          >
            {faqs.map((faq) => (
              <motion.div
                key={faq.question}
                variants={cardVariants}
                initial="initial"
                whileInView="whileInView"
                transition={{ duration: 0.4, ease: "easeOut" }}
                viewport={{ once: true, amount: 0.35 }}
                whileHover={{ y: -6 }}
              >
                <Card className="h-full rounded-3xl border border-blue-100/70 bg-white p-8 shadow-md">
                  <h3 className="text-lg font-semibold text-slate-800">{faq.question}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{faq.answer}</p>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </motion.section>

      <motion.section
        id="contact"
        ref={contactSectionRef}
        className="relative overflow-hidden bg-gradient-to-b from-blue-50/60 via-white to-blue-50/40 py-24"
        initial="hidden"
        whileInView="visible"
        viewport={sectionViewport}
        variants={sectionVariants}
        transition={sectionTransition}
      >
        <div className="absolute inset-0 bg-[radial-gradient(1200px_600px_at_20%_0%,hsla(223,65%,46%,0.12),transparent)]" aria-hidden />
  <div className="relative mx-auto grid w-full max-w-[90rem] gap-12 px-6 sm:px-10 lg:px-16 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <motion.div
            className="space-y-8"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true, amount: 0.3 }}
          >
            <span className="rounded-full bg-white px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-slate-600">
              Nous contacter
            </span>
            <h2 className="text-3xl font-semibold sm:text-4xl">Planifiez votre entretien d'évaluation</h2>
            <p className="text-base text-slate-600">
              Les demandes reçoivent une réponse sous 24 heures ouvrées. En cas d'urgence psychiatrique, contactez le 190 ou
              rapprochez-vous du service hospitalier le plus proche.
            </p>
            <Card className="rounded-3xl border border-blue-100/70 bg-white/95 p-8 shadow-lg">
              <div className="space-y-6 text-sm text-slate-600">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                    <Phone className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-semibold">Téléphone</div>
                    <div>+216 95 836 437</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-semibold">Email</div>
                    <div>bensaidelmeddebnourhaine@gmail.com</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-semibold">Horaires</div>
                    <div>Lundi - Samedi : 9h00 - 18h00</div>
                    <div>Dimanche : sur rendez-vous</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-semibold">Adresse</div>
                    <div>Centre El Amen Medical, 5ᵉ étage, App. 9</div>
                    <div>Boulevard de l'Environnement, Menzel Temime, Tunisie</div>
                  </div>
                </div>
              </div>
            </Card>
            <div className="rounded-2xl bg-blue-950/90 px-6 py-4 text-xs uppercase tracking-[0.3em] text-white/80">
              Urgences psychiatriques : 190 · SAMU : 198 · Prévention du suicide : 3114
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            viewport={{ once: true, amount: 0.35 }}
          >
            <ContactFormCard />
          </motion.div>
        </div>
      </motion.section>

      <motion.section
        id="location"
        className="bg-white py-24"
        initial="hidden"
        whileInView="visible"
        viewport={sectionViewport}
        variants={sectionVariants}
        transition={sectionTransition}
      >
  <div className="mx-auto grid w-full max-w-[90rem] gap-12 px-6 sm:px-10 lg:px-16 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
          <motion.div
            className="space-y-6"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true, amount: 0.3 }}
          >
            <span className="rounded-full bg-blue-900/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-blue-900">
              Accès au cabinet
            </span>
            <h2 className="text-3xl font-semibold sm:text-4xl">Un espace confidentiel à Menzel Temime</h2>
            <p className="text-base text-slate-600">
              Le cabinet est implanté au Centre El Amen Medical, au 5ᵉ étage (Appartement n°9). Les locaux sont aménagés pour
              offrir un cadre apaisant, propice au travail thérapeutique individuel et familial.
            </p>
            <Card className="rounded-3xl border border-blue-100/70 bg-blue-900/5 p-8 shadow-md">
              <p className="text-sm text-slate-700">
                Boulevard de l'Environnement – Centre El Amen Medical (5ᵉ étage, App. 9). Les indications précises sont
                transmises après confirmation du rendez-vous. Stationnement et transports régionaux disponibles.
              </p>
            </Card>
          </motion.div>

          <motion.div
            className="rounded-[2.5rem] border border-slate-200 bg-white/90 p-10 shadow-xl"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            viewport={{ once: true, amount: 0.35 }}
          >
            <div className="overflow-hidden rounded-[2rem] border border-blue-100 bg-blue-50/60">
              <iframe
                title="Zone d'accompagnement Menzel Temime"
                src="https://www.openstreetmap.org/export/embed.html?bbox=10.9305%2C36.7775%2C10.9445%2C36.7875&layer=mapnik"
                width="100%"
                height="360"
                style={{ border: 0 }}
                loading="lazy"
              />
            </div>
          </motion.div>
        </div>
      </motion.section>

      <footer className="bg-blue-950 py-16 text-slate-100">
  <div className="mx-auto w-full max-w-[90rem] px-6 sm:px-10 lg:px-16">
          <div className="grid gap-10 md:grid-cols-[1.2fr_0.8fr_1fr]">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-900/10 text-blue-900">
                  <Brain className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs uppercase tracking-[0.3em] text-slate-400">Cabinet de psychologie</div>
                  <div className="text-xl font-semibold">Nourhaine Ben Said ElMeddeb</div>
                </div>
              </div>
              <p className="max-w-md text-sm text-slate-400">
                Psychologue clinicienne au Centre El Amen Medical, spécialisée dans l'accompagnement des troubles anxieux,
                traumatiques et psychosociaux. Consultations au cabinet et en ligne.
              </p>
              <div className="flex flex-wrap gap-3 text-xs uppercase tracking-[0.3em] text-slate-500">
                <span>Psychiatrie</span>
                <span>Psychothérapie</span>
                <span>Consulting</span>
              </div>
            </div>

            <div className="space-y-3 text-sm text-slate-400">
              <h3 className="text-xs font-semibold uppercase tracking-[0.3em] text-slate-300">Consultations</h3>
              <p>Évaluation psychologique</p>
              <p>Suivi clinique individuel</p>
              <p>Thérapie de couple & famille</p>
              <p>Téléconsultation sécurisée</p>
            </div>

            <div className="space-y-3 text-sm text-slate-400">
              <h3 className="text-xs font-semibold uppercase tracking-[0.3em] text-slate-300">Contact</h3>
              <p>+216 95 836 437</p>
              <p>bensaidelmeddebnourhaine@gmail.com</p>
              <p>Centre El Amen Medical, Menzel Temime</p>
              <p>Mentions légales · Politique de confidentialité</p>
            </div>
          </div>

          <div className="mt-12 border-t border-white/10 pt-6 text-center text-xs uppercase tracking-[0.3em] text-slate-500">
            &copy; {new Date().getFullYear()} Cabinet de Psychologie – Nourhaine Ben Said ElMeddeb. Tous droits réservés.
          </div>
        </div>
      </footer>
    </div>
  )
}
