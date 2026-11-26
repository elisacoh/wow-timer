import { createContext, createElement, useContext, type ReactNode } from 'react'
import { useTimer } from './useTimer'

export type TimerContextValue = ReturnType<typeof useTimer>

const TimerContext = createContext<TimerContextValue | null>(null)

export type TimerProviderProps = {
  ownerId: string
  canControl: boolean
  onMutation?: () => void
  children: ReactNode
}

export function TimerProvider({ ownerId, canControl, onMutation, children }: TimerProviderProps) {
  const value = useTimer({ ownerId, canControl, onMutation })
  return createElement(TimerContext.Provider, { value }, children)
}

export function useTimerContext(): TimerContextValue {
  const ctx = useContext(TimerContext)
  if (!ctx) {
    throw new Error('useTimerContext must be used within TimerProvider')
  }
  return ctx
}