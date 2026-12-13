import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApproveConfirmModal } from './ApproveConfirmModal'

describe('ApproveConfirmModal', () => {
  it('invokes onConfirm and onClose callbacks including aria-label="Cerrar"', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onConfirm = vi.fn()

    render(<ApproveConfirmModal open onClose={onClose} onConfirm={onConfirm} />)

    await user.click(screen.getByRole('button', { name: 'Sí, Aprobar' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('disables all action buttons when submitting is true', () => {
    render(
      <ApproveConfirmModal open submitting onClose={vi.fn()} onConfirm={vi.fn()} />,
    )

    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sí, Aprobar' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
  })
})
