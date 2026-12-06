import { screen, waitFor } from '@testing-library/react'
import { renderApp } from '@/test/app'
import { makeConfig, makeUser } from '@/test/factories'

const closed = makeConfig({
  features: { stock_photos: false, server_pdf: false, google_login: false, email_verification: false, signup: false, guest_access: false },
})
const signupOnlyClosed = makeConfig({
  features: { stock_photos: false, server_pdf: false, google_login: false, email_verification: false, signup: false },
})

describe('a private instance (GUEST_ACCESS_ENABLED=false, SIGNUP_ENABLED=false)', () => {
  it('sends visitors from the home page to the login page', async () => {
    const { router } = renderApp('/', { config: closed })
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('does not open the guest editor for visitors', async () => {
    const { router } = renderApp('/create?blank=1', { config: closed })
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/create?blank=1')}`)
  })

  it('asks visitors to sign in before they browse the gallery', async () => {
    const { router } = renderApp('/templates', { config: closed })
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })

  it('opens the dashboard from the home page for signed-in people', async () => {
    const { router } = renderApp('/', { config: closed, user: makeUser() })
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
  })

  it('offers no way to sign up on the login page', async () => {
    renderApp('/login', { config: closed })
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create a free account' })).not.toBeInTheDocument()
  })

  it('says sign-up is closed on the sign-up page', async () => {
    renderApp('/signup', { config: closed })
    expect(await screen.findByRole('heading', { name: 'Sign-up is closed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /create account/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
  })
})

describe('sign-up closed, guests still welcome', () => {
  it('keeps the home page open but drops the sign-up link from the footer', async () => {
    renderApp('/', { config: signupOnlyClosed })
    expect((await screen.findAllByRole('link', { name: 'Start designing' })).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument()
  })
})

describe('an open instance (the default)', () => {
  it('keeps the sign-up link on the login page', async () => {
    renderApp('/login')
    expect(await screen.findByRole('link', { name: 'Create a free account' })).toBeInTheDocument()
  })
})
