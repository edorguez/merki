import { useState } from 'react'
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  IconButton,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  FormHelperText,
} from '@mui/material'
import type { SelectChangeEvent } from '@mui/material'
import type { RejectionReason } from '../../../types/payment'
import { paymentModalContent } from '../../../constants/admin/content'
import { MaterialIcon } from '../../shared/MaterialIcon'

interface RejectReasonModalProps {
  open: boolean
  reasons: RejectionReason[]
  submitting?: boolean
  onClose: () => void
  onConfirm: (reasonId: string, message: string) => void
}

export function RejectReasonModal({
  open,
  reasons,
  submitting = false,
  onClose,
  onConfirm,
}: RejectReasonModalProps) {
  const [reasonId, setReasonId] = useState('')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<{ reason?: string; message?: string }>({})

  function handleReasonChange(e: SelectChangeEvent<string>) {
    setReasonId(e.target.value)
    if (e.target.value) setErrors((prev) => ({ ...prev, reason: undefined }))
  }

  function handleMessageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    if (val.length <= 200) setMessage(val)
    if (val.length <= 200) setErrors((prev) => ({ ...prev, message: undefined }))
  }

  function handleConfirm() {
    if (submitting) return

    const newErrors: { reason?: string; message?: string } = {}

    if (!reasonId) {
      newErrors.reason = 'Seleccione un motivo de rechazo'
    }

    if (message.length > 200) {
      newErrors.message = `El mensaje no debe exceder los 200 caracteres (${message.length}/200)`
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    onConfirm(reasonId, message)
  }

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>
        {paymentModalContent.rejectTitle}
        <IconButton
          aria-label="Cerrar"
          disabled={submitting}
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <MaterialIcon name="close" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ padding: '0.5rem 1.25rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <FormControl fullWidth error={!!errors.reason} disabled={submitting}>
          <InputLabel id="reject-reason-label">
            {paymentModalContent.rejectReasonLabel}
          </InputLabel>
          <Select
            labelId="reject-reason-label"
            value={reasonId}
            label={paymentModalContent.rejectReasonLabel}
            onChange={handleReasonChange}
          >
            {reasons.map((r) => (
              <MenuItem key={r.id} value={r.id}>
                {r.reason}
              </MenuItem>
            ))}
          </Select>
          {errors.reason && (
            <FormHelperText error>{errors.reason}</FormHelperText>
          )}
        </FormControl>

        <TextField
          label={paymentModalContent.rejectMessageLabel}
          placeholder={paymentModalContent.rejectMessagePlaceholder}
          multiline
          rows={3}
          value={message}
          onChange={handleMessageChange}
          disabled={submitting}
          error={!!errors.message}
          helperText={errors.message || `${message.length}/200`}
          fullWidth
          slotProps={{
            htmlInput: { maxLength: 200 },
          }}
        />
      </DialogContent>

      <DialogActions>
        <Button variant="contained" color="error" fullWidth disabled={submitting} onClick={handleConfirm}>
          {paymentModalContent.rejectConfirmYes}
        </Button>
        <Button variant="outlined" fullWidth disabled={submitting} onClick={onClose}>
          {paymentModalContent.rejectConfirmNo}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
