import { useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { TimerProvider, useTimerContext } from '../../hooks/TimerContext'
import { useSyncStatus } from '../../hooks/useSyncStatus'
import { InsightsPage } from '../../pages/InsightsPage'
import { WeekPage } from '../../pages/WeekPage'
import { TimerView } from '../timer/TimerView'
import { BottomNav, type AppTab } from './BottomNav'
import { MiniPlayPause } from './MiniPlayPause'
import { SyncBadge } from './SyncBadge'

function AppShellFooter({
  tab,
  onTab,
}: {
  tab: AppTab
  onTab: (t: AppTab) => void
}) {
  const { roleContext } = useAuth()
  const canControl = roleContext?.mode === 'player'
  const timer = useTimerContext()

  return (
    <footer className="app-shell__footer">
      <MiniPlayPause
        isRunning={timer.isRunning}
        onPlay={() => void timer.play()}
        onPause={() => void timer.pause()}
        hidden={!canControl}
      />
      <BottomNav active={tab} onChange={onTab} />
    </footer>
  )
}

export function AppShell() {
  const [tab, setTab] = useState<AppTab>('timer')
  const { roleContext, signOut, setFocusedTrackerOwnerId } = useAuth()
  const ownerId = roleContext?.focusedTrackerOwnerId ?? ''
  const canControl = roleContext?.mode === 'player'

  const { status, viewerDataStale, refresh: refreshSync } = useSyncStatus({
    ownerId,
    isViewer: roleContext?.mode === 'viewer',
  })
  const [sessionBump, setSessionBump] = useState(0)
  const onTimerMutation = () => {
    void refreshSync()
    setSessionBump((k) => k + 1)
  }

  return (
    <TimerProvider ownerId={ownerId} canControl={canControl} onMutation={onTimerMutation}>
      <div className="app-shell">
      <header className="app-shell__header">
        <h1 className="app-shell__title">WoW Timer</h1>
        <div className="app-shell__header-actions">
          {roleContext && roleContext.viewerOwnerIds.length > 0 ? (
            <label className="app-shell__tracker-select">
              <span className="visually-hidden">Tracker affiché</span>
              <select
                className="app-shell__tracker-select-input"
                value={roleContext.focusedTrackerOwnerId}
                onChange={(e) => setFocusedTrackerOwnerId(e.target.value)}
              >
                <option value={roleContext.userId}>Mon tracker</option>
                {roleContext.viewerOwnerIds.map((oid) => (
                  <option key={oid} value={oid}>
                    Viewer
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <SyncBadge status={status} dataMayBeStale={viewerDataStale} />
          <button type="button" className="app-shell__sign-out" onClick={() => void signOut()}>
            Déconnexion
          </button>
        </div>
      </header>

      <main className="app-shell__main">
        {tab === 'timer' && <TimerView refreshKey={sessionBump} />}
        {tab === 'week' && <WeekPage refreshKey={sessionBump} onMutation={onTimerMutation} />}
        {tab === 'insights' && <InsightsPage />}
      </main>

      <AppShellFooter tab={tab} onTab={setTab} />
    </div>
    </TimerProvider>
  )
}