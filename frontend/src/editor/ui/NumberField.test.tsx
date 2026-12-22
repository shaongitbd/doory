import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NumberField } from './NumberField'

function mount(value = 100) {
  const onChange = vi.fn()
  render(<NumberField label="W" value={value} onChange={onChange} decimals={1} />)
  return { onChange, input: screen.getByRole('textbox', { name: 'W' }) as HTMLInputElement }
}

describe('NumberField', () => {
  it('applies a typed value on Enter, with a comma as the decimal point too', async () => {
    const { onChange, input } = mount()
    await userEvent.type(input, '250,5{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(250.5)
  })

  it('Escape throws the typed value away and shows the old one', async () => {
    const { onChange, input } = mount()
    await userEvent.type(input, '500{Escape}')
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('100')
    // The next edit is applied as usual.
    await userEvent.type(input, '300{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(300)
  })

  it('Escape inside a popover that closes on Escape still throws the typed value away', async () => {
    const { onChange, input } = mount()
    // Like `Popover`: it takes Escape on the document before the field sees it, and moves focus away.
    const popover = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      input.blur()
    }
    document.addEventListener('keydown', popover, true)
    try {
      await userEvent.type(input, '500{Escape}')
    } finally {
      document.removeEventListener('keydown', popover, true)
    }
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('100')
  })

  it.each(['300abc', '12.5.6', '', '  '])('refuses %j and shows the old value', async (text) => {
    const { onChange, input } = mount()
    await userEvent.clear(input)
    if (text) await userEvent.type(input, text)
    await userEvent.tab()
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('100')
  })
})
