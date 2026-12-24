/**
 * Dynamic Grid Map + ambient mesh glows — Layered Canvas.
 * Adapts to light/dark via CSS variables. Softer for eyes.
 */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{ background: 'var(--canvas)', transition: 'background-color 0.35s ease' }}
      />
      <div className="absolute inset-0 bg-mesh animate-glow-breathe" />
      <div className="absolute inset-0 bg-grid-map" />
      {/* data ripples — subtle, reduced opacity for eye comfort */}
      <div className="ripple left-[12%] top-[18%] h-64 w-64 opacity-60" style={{ animationDelay: '0s' }} />
      <div className="ripple left-[72%] top-[58%] h-80 w-80 opacity-40" style={{ animationDelay: '2.4s' }} />
      <div className="ripple left-[44%] top-[80%] h-48 w-48 opacity-50" style={{ animationDelay: '4.8s' }} />
    </div>
  );
}
