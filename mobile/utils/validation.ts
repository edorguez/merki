export function sanitizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function validateName(value: string): string | null {
  if (!value || value.trim().length === 0) return 'El nombre es requerido';
  const sanitized = sanitizeName(value);
  if (sanitized.length > 100) return 'Máximo 100 caracteres';
  return null;
}
