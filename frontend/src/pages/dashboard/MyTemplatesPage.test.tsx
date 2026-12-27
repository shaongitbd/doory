import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createBlankDocument } from '@/lib/document'
import { localRepository } from '@/lib/local'
import { myTemplatesOwner, readMyTemplates, saveMyTemplate } from '@/lib/myTemplates'
import { renderApp } from '@/test/app'
import { makeDesign, makeUser } from '@/test/factories'
import { server } from '@/test/msw'

const OWNER = myTemplatesOwner('u1')

type CreateBody = { title?: string; document?: { width: number; height: number } }

function seedTemplate(title = 'Hero card') {
  const saved = saveMyTemplate(OWNER, { title, document: createBlankDocument(1080, 1350) })
  if (!saved.ok) throw new Error('expected the template to be saved')
  return saved.template
}

describe('My templates page', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('lists saved templates and creates a design from one', async () => {
    seedTemplate()
    const captured: { body: CreateBody | null } = { body: null }
    server.use(
      http.post('*/api/v1/designs/', async ({ request }) => {
        captured.body = (await request.clone().json()) as CreateBody
        return HttpResponse.json(makeDesign('new-1', { title: 'Hero card' }), { status: 201 })
      }),
    )

    const { router } = renderApp('/dashboard/my-templates', { user: makeUser({ id: 'u1' }) })

    expect(await screen.findByRole('heading', { name: 'My templates', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Hero card' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Use template' }))

    await waitFor(() => expect(captured.body).not.toBeNull())
    expect(captured.body).toMatchObject({ title: 'Hero card', document: { width: 1080, height: 1350 } })
    await waitFor(() => expect(router.state.location.pathname).toBe('/design/new-1'))
  })

  it('deletes a template after confirming', async () => {
    seedTemplate()
    renderApp('/dashboard/my-templates', { user: makeUser({ id: 'u1' }) })

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete template' }))

    expect(readMyTemplates(OWNER)).toEqual([])
    expect(await screen.findByText('No saved templates yet')).toBeInTheDocument()
  })

  it('deleting a template removes the pictures only it used', async () => {
    const [shared, own] = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']
    for (const id of [shared, own]) await localRepository.putAsset({ id, blob: new Blob([id]), name: id, width: 1, height: 1 })
    const withPictures = (...ids: string[]) => {
      const document = createBlankDocument(100, 100)
      document.pages[0].objects = ids.map((id, index) => ({ id: `o${index}`, type: 'image', src: `idb://${id}` }))
      return document
    }
    saveMyTemplate(OWNER, { title: 'Both', document: withPictures(shared, own) })
    saveMyTemplate('guest', { title: 'Shared', document: withPictures(shared) })
    renderApp('/dashboard/my-templates', { user: makeUser({ id: 'u1' }) })

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete template' }))

    await waitFor(async () => expect(await localRepository.getAsset(own)).toBeNull())
    expect(await localRepository.getAsset(shared)).not.toBeNull()
  })

  it('shows the personal templates in the Templates section', async () => {
    seedTemplate()
    renderApp('/dashboard/templates', { user: makeUser({ id: 'u1' }) })

    expect(await screen.findByRole('heading', { name: 'My templates', level: 2 })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Hero card' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage' })).toHaveAttribute('href', '/dashboard/my-templates')
  })
})
