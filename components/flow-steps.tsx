"use client"

import {
  ArrowUpRightIcon,
  CheckIcon,
  LoaderCircleIcon,
  MinusIcon,
  XIcon,
} from "lucide-react"

import type { FlowStep } from "@/hooks/use-flow"
import { explorerTx } from "@/lib/format"
import { cn } from "@/lib/utils"

const ICONS = {
  idle: MinusIcon,
  active: LoaderCircleIcon,
  done: CheckIcon,
  error: XIcon,
  skipped: MinusIcon,
} as const

export function FlowSteps({ steps }: { steps: FlowStep[] }) {
  const started = steps.some((step) => step.state !== "idle")
  if (!started) return null

  return (
    <ol className="flex flex-col gap-3" aria-label="Transaction progress">
      {steps.map((step) => {
        const Icon = ICONS[step.state]
        return (
          <li key={step.id} className="flex gap-3">
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
                step.state === "done" && "border-primary bg-primary text-primary-foreground",
                step.state === "active" && "border-primary text-primary",
                step.state === "error" && "border-destructive bg-destructive text-white",
                (step.state === "idle" || step.state === "skipped") &&
                  "border-border text-muted-foreground",
              )}
            >
              <Icon
                className={cn("size-3", step.state === "active" && "animate-spin")}
                aria-hidden="true"
              />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p
                  className={cn(
                    "text-sm font-medium",
                    (step.state === "idle" || step.state === "skipped") && "text-muted-foreground",
                  )}
                >
                  {step.label}
                </p>
                {step.txHash && (
                  <a
                    href={explorerTx(step.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 font-mono text-xs text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {step.txHash.slice(0, 10)}…
                    <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              {step.detail && (
                <p
                  className={cn(
                    "text-xs leading-relaxed",
                    step.state === "error" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {step.detail}
                </p>
              )}
            </div>
            <span className="sr-only">{step.state}</span>
          </li>
        )
      })}
    </ol>
  )
}
