export function formatAmount(amountBsCents: number): string {
  const amountBs = amountBsCents / 100
  return `Bs. ${amountBs.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).replace('.', '')
}

export function monthsLabel(months: number): string {
  return `${months} ${months === 1 ? 'mes' : 'meses'}`
}
