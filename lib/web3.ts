import { createConfig, http } from "wagmi"
import { injected } from "wagmi/connectors"
import { sepolia } from "wagmi/chains"

// Reads route through our own /api/rpc proxy so the upstream provider key is
// never shipped to the browser. Writes always go through the injected wallet.
export const RPC_PROXY_PATH = "/api/rpc"

// A relative path cannot be fetched during server rendering, so on the server
// we talk to the upstream endpoint directly. Non-public env vars are stripped
// from client bundles, so this branch never leaks the key to the browser.
const transportUrl =
  typeof window === "undefined"
    ? (process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com")
    : RPC_PROXY_PATH

export const web3Config = createConfig({
  chains: [sepolia],
  connectors: [injected()],
  ssr: true,
  transports: {
    [sepolia.id]: http(transportUrl, { batch: true }),
  },
})

export const REQUIRED_CHAIN = sepolia
