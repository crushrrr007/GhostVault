import type { Address } from "viem"

export function shortenAddress(address?: Address | string | null) {
  if (!address) return ""
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

export function shortenHandle(handle?: string | null) {
  if (!handle) return ""
  if (/^0x0{64}$/.test(handle)) return "uninitialized"
  return `${handle.slice(0, 10)}…${handle.slice(-6)}`
}

export const SEPOLIA_EXPLORER = "https://sepolia.etherscan.io"

export function explorerAddress(address: Address | string) {
  return `${SEPOLIA_EXPLORER}/address/${address}`
}

export function explorerTx(hash: string) {
  return `${SEPOLIA_EXPLORER}/tx/${hash}`
}
