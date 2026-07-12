"use client"

import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react"

import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

const iconMap = {
  default: {
    Icon: Info,
    className: "text-sky-600 bg-sky-500/10",
  },
  info: {
    Icon: Info,
    className: "text-sky-600 bg-sky-500/10",
  },
  success: {
    Icon: CheckCircle2,
    className: "text-emerald-600 bg-emerald-500/10",
  },
  warning: {
    Icon: AlertTriangle,
    className: "text-amber-600 bg-amber-500/10",
  },
  destructive: {
    Icon: XCircle,
    className: "text-red-100 bg-red-500/20",
  },
}

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        const variant = (props.variant as keyof typeof iconMap | undefined) ?? "default"
        const { Icon, className } = iconMap[variant] ?? iconMap.default

        return (
          <Toast key={id} {...props}>
            <div className="flex w-full items-start gap-3">
              <span
                className={`mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${className}`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="grid flex-1 gap-1">
                {title && <ToastTitle>{title}</ToastTitle>}
                {description && <ToastDescription>{description}</ToastDescription>}
                {action}
              </div>
            </div>
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
