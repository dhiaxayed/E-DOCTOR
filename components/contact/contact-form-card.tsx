"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { CheckCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"

type SubmitState = "idle" | "success" | "error"

interface ContactFormCardProps {
  className?: string
}

export function ContactFormCard({ className }: ContactFormCardProps) {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "",
    message: "",
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState<SubmitState>("idle")
  const { toast } = useToast()

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmitting(true)

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        const errorMessage =
          (payload && typeof payload.error === "string" && payload.error.trim()) ||
          "Impossible d'envoyer votre message pour le moment."
        setSubmitStatus("error")
        toast({
          title: "Envoi impossible",
          description: errorMessage,
          variant: "destructive",
        })
        return
      }

      setSubmitStatus("success")
      setFormData({ name: "", email: "", phone: "", subject: "", message: "" })

      const successDescription =
        (payload && typeof payload.message === "string" && payload.message.trim()) ||
        "Je vous répondrai très vite, généralement sous 24h."
      const isDemoMode =
        payload !== null &&
        typeof payload === "object" &&
        "demo" in payload &&
        Boolean((payload as { demo?: boolean }).demo)

      toast({
        title: "Message envoyé ✉️",
        description: successDescription,
        variant: isDemoMode ? "info" : "success",
      })
    } catch (error) {
      console.error(error)
      setSubmitStatus("error")
      toast({
        title: "Envoi impossible",
        description: "Une erreur réseau est survenue. Veuillez réessayer dans un instant.",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card className={cn("bg-white/80 backdrop-blur-sm border-0 shadow-xl rounded-3xl overflow-hidden", className)}>
      <CardContent className="p-8">
        <h3 className="text-2xl font-semibold text-slate-800 mb-6">Demande de Contact</h3>

        {submitStatus === "success" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 mb-6"
          >
            <div className="flex items-center space-x-2">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <span className="text-emerald-800 font-medium">Message envoyé avec succès !</span>
            </div>
            <p className="text-emerald-700 text-sm mt-1">Je vous répondrai dans les plus brefs délais.</p>
          </motion.div>
        )}

        {submitStatus === "error" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-6"
          >
            <span className="text-red-800 font-medium">Erreur lors de l&apos;envoi. Veuillez réessayer.</span>
          </motion.div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Nom complet</label>
              <Input
                name="name"
                value={formData.name}
                onChange={handleInputChange}
                required
                maxLength={120}
                className="rounded-xl border-slate-200 focus:border-blue-500 focus:ring-blue-500"
                placeholder="Votre nom"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Téléphone</label>
              <Input
                name="phone"
                value={formData.phone}
                onChange={handleInputChange}
                maxLength={40}
                className="rounded-xl border-slate-200 focus:border-blue-500 focus:ring-blue-500"
                placeholder="Votre téléphone"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Email</label>
            <Input
              name="email"
              type="email"
              value={formData.email}
              onChange={handleInputChange}
              required
              maxLength={254}
              className="rounded-xl border-slate-200 focus:border-blue-500 focus:ring-blue-500"
              placeholder="votre@email.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Sujet</label>
            <Input
              name="subject"
              value={formData.subject}
              onChange={handleInputChange}
              required
              maxLength={160}
              className="rounded-xl border-slate-200 focus:border-blue-500 focus:ring-blue-500"
              placeholder="Objet de votre message"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Message</label>
            <Textarea
              name="message"
              value={formData.message}
              onChange={handleInputChange}
              required
              rows={5}
              maxLength={2000}
              className="rounded-xl border-slate-200 focus:border-blue-500 focus:ring-blue-500 resize-none"
              placeholder="Décrivez brièvement votre situation et vos attentes..."
            />
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-700 hover:to-emerald-700 text-white py-6 text-lg rounded-xl shadow-lg hover:shadow-xl transition-all duration-300"
          >
            {isSubmitting ? "Envoi en cours..." : "Envoyer le message"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
