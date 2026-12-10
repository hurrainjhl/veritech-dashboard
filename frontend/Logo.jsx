// Placeholder logo. Swap the circle for <img src="/logo.png" /> when you add the real one to /public.
export default function Logo({ size = 32, showName = true }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className="flex shrink-0 items-center justify-center rounded-full bg-accent font-bold text-accent-ink"
        style={{ width: size, height: size, fontSize: size * 0.5 }}
      >
        V
      </div>
      {showName && (
        <span className="text-sm font-semibold tracking-wide text-ink">VERITECH</span>
      )}
    </div>
  )
}
