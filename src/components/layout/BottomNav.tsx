export type AppTab = 'timer' | 'week' | 'insights'

type BottomNavProps = {
  active: AppTab
  onChange: (tab: AppTab) => void
}

const ITEMS: { id: AppTab; label: string }[] = [
  { id: 'timer', label: 'Timer' },
  { id: 'week', label: 'Semaine' },
  { id: 'insights', label: 'Insights' },
]

export function BottomNav({ active, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Navigation principale">
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`bottom-nav__btn${active === item.id ? ' bottom-nav__btn--active' : ''}`}
          aria-current={active === item.id ? 'page' : undefined}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  )
}