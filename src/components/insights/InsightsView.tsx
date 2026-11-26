export function InsightsView() {
  return (
    <section className="insights-view" aria-label="Insights">
      <div className="insights-view__doodle" aria-hidden="true">
        <svg viewBox="0 0 120 80" className="insights-view__svg">
          <path
            d="M12 58 L28 22 L48 50 L72 18 L96 42 L108 58"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="28" cy="22" r="3" fill="currentColor" />
          <circle cx="72" cy="18" r="3" fill="currentColor" />
        </svg>
      </div>
      <h2 className="insights-view__title">Bientôt</h2>
      <p className="insights-view__body">Stats, streaks… ça arrive.</p>
    </section>
  )
}