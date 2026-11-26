import { render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import App from './App'
import { AuthProvider } from './hooks/useAuth'

function renderApp() {
  return render(
    createElement(AuthProvider, {
      runtime: { getClient: () => null, isConfigured: () => false },
      children: createElement(App),
    }),
  )
}

describe('App', () => {
  it('shows config empty state when supabase env is missing', async () => {
    renderApp()
    expect(await screen.findByText(/Supabase isn't wired up yet/i)).toBeInTheDocument()
  })
})