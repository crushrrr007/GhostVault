"use client"

import { useCallback, useState } from "react"

export type StepState = "idle" | "active" | "done" | "error" | "skipped"

export type FlowStep = {
  id: string
  label: string
  state: StepState
  detail?: string
  txHash?: `0x${string}`
}

type StepSeed = { id: string; label: string }

/**
 * Drives a multi-transaction flow while exposing per-step progress to the UI.
 * Each on-chain step reports its own hash so the whole lifecycle stays auditable
 * in the interface rather than hidden behind one opaque spinner.
 */
export function useFlow(seeds: readonly StepSeed[]) {
  const [steps, setSteps] = useState<FlowStep[]>(() =>
    seeds.map((seed) => ({ ...seed, state: "idle" as StepState })),
  )
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)

  const reset = useCallback(() => {
    setSteps(seeds.map((seed) => ({ ...seed, state: "idle" as StepState })))
    setError(null)
    setResult(null)
  }, [seeds])

  const patch = useCallback((id: string, next: Partial<FlowStep>) => {
    setSteps((current) => current.map((step) => (step.id === id ? { ...step, ...next } : step)))
  }, [])

  const controls = {
    begin: (id: string, detail?: string) => patch(id, { state: "active", detail }),
    succeed: (id: string, detail?: string, txHash?: `0x${string}`) =>
      patch(id, { state: "done", detail, txHash }),
    skip: (id: string, detail?: string) => patch(id, { state: "skipped", detail }),
    note: (id: string, detail: string) => patch(id, { detail }),
  }

  const run = useCallback(
    async (body: (flow: typeof controls) => Promise<string | void>) => {
      reset()
      setIsRunning(true)
      let activeId: string | null = null

      // Track which step was live when a throw happens so the failure is shown
      // on the correct row instead of collapsing to a generic banner.
      const tracked: typeof controls = {
        ...controls,
        begin: (id, detail) => {
          activeId = id
          controls.begin(id, detail)
        },
      }

      try {
        const outcome = await body(tracked)
        if (typeof outcome === "string") setResult(outcome)
      } catch (caught) {
        const raw = caught instanceof Error ? caught.message : String(caught)
        const message = humanizeError(raw)
        setError(message)
        if (activeId) patch(activeId, { state: "error", detail: message })
      } finally {
        setIsRunning(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patch, reset],
  )

  return { steps, isRunning, error, result, run, reset }
}

function humanizeError(message: string) {
  if (/user rejected|denied transaction|rejected the request/i.test(message)) {
    return "Transaction rejected in wallet."
  }
  if (/insufficient funds/i.test(message)) {
    return "Insufficient Sepolia ETH for gas."
  }
  if (/SettlementInFlight/i.test(message)) {
    return "A settlement is in flight. Finalize it before depositing again."
  }
  if (/BalanceNotInitialized/i.test(message)) {
    return "No encrypted balance yet. Deposit before using this action."
  }
  if (/AggregateNotInitialized/i.test(message)) {
    return "No pending aggregate to settle. Make a confidential deposit first."
  }
  // Wallet errors carry long multi-line dumps; the first line is the useful part.
  return message.split("\n")[0].slice(0, 220)
}
