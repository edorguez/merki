import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { RejectionReason } from '../../../types/payment'
import { RejectReasonModal } from './RejectReasonModal'

const REASONS: RejectionReason[] = [
  { id: 'r-1', reason: 'Monto incorrecto' },
  { id: 'r-2', reason: 'Referencia duplicada' },
]

describe('RejectReasonModal', () => {
  it('validates empty reason, enforces 200-char limit, and submits selected reason and message', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onClose = vi.fn()

    render(
      <RejectReasonModal
        open
        reasons={REASONS}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    )

    // Empty reason validation
    await user.click(screen.getByRole('button', { name: 'Sí, Rechazar' }))
    expect(screen.getByText('Seleccione un motivo de rechazo')).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()

    // Select a reason via accessible combobox
    await user.click(screen.getByRole('combobox', { name: 'Motivo de Rechazo' }))
    await user.click(screen.getByRole('option', { name: 'Monto incorrecto' }))

    // Enforce 200-char limit
    const messageInput = screen.getByLabelText('Mensaje Adicional')
    const longText = 'a'.repeat(210)
    await user.type(messageInput, longText)
    expect(messageInput).toHaveValue('a'.repeat(200))
    expect(screen.getByText('200/200')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sí, Rechazar' }))
    expect(onConfirm).toHaveBeenCalledWith('r-1', 'a'.repeat(200))
  })

  it('resets form state cleanly across unmount and remount', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onConfirm = vi.fn()

    const { unmount } = render(
      <RejectReasonModal open reasons={REASONS} onClose={onClose} onConfirm={onConfirm} />,
    )

    await user.type(screen.getByLabelText('Mensaje Adicional'), 'Borrador previo')
    expect(screen.getByLabelText('Mensaje Adicional')).toHaveValue('Borrador previo')

    unmount()

    render(<RejectReasonModal open reasons={REASONS} onClose={onClose} onConfirm={onConfirm} />)
    expect(screen.getByLabelText('Mensaje Adicional')).toHaveValue('')
    expect(screen.getByText('0/200')).toBeInTheDocument()
  })

  it('disables controls and blocks close when submitting is true, and exposes aria-label="Cerrar"', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()

    render(
      <RejectReasonModal
        open
        submitting
        reasons={REASONS}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    )

    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sí, Rechazar' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    expect(screen.getByLabelText('Mensaje Adicional')).toBeDisabled()
  })
})
