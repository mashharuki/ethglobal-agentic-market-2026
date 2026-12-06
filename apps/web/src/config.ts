/// <reference types="vite/client" />
// Public settings of the web app. None of them is a secret: the Sepolia RPC URL and the Mirror Node
// are public endpoints, and the API is the deployed FetchDog API. Set them at build time (Vercel
// environment variables, names in .env.example); the defaults below are for local development.

export const config = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8787") as string,
  sepoliaRpcUrl: (import.meta.env.VITE_SEPOLIA_RPC_URL ??
    "https://ethereum-sepolia-rpc.publicnode.com") as string,
  mirrorUrl: (import.meta.env.VITE_HEDERA_MIRROR_NODE_URL ??
    "https://testnet.mirrornode.hedera.com") as string,
  /** The Privy app id (public). Author login is off while it is empty. */
  buyerSignerId: (import.meta.env.VITE_BUYER_SIGNER_ID ?? "") as string,
  privyAppId: (import.meta.env.VITE_PRIVY_APP_ID ?? "") as string,
} as const;
