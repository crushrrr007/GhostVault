import { ImageResponse } from "next/og"

export const size = { width: 180, height: 180 }
export const contentType = "image/png"

// Rasterised from the same geometry as app/icon.svg so the touch icon and the
// favicon stay in sync. Apple touch icons must be PNG, and no local rasteriser
// is available, so Next generates it at request time instead.
export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%" }}>
      <svg width="180" height="180" viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="180" height="180" fill="#C86A1E" />
        <g stroke="#FCF8F2" strokeWidth="12" strokeLinecap="round">
          <circle cx="90" cy="90" r="45" />
          <path d="M90 25V44" />
          <path d="M90 136V155" />
          <path d="M25 90H44" />
          <path d="M136 90H155" />
        </g>
        <circle cx="90" cy="80" r="12" fill="#FCF8F2" />
        <path d="M84 87H96L101 112H79L84 87Z" fill="#FCF8F2" />
      </svg>
    </div>,
    size,
  )
}
