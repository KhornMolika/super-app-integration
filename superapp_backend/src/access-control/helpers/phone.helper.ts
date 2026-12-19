/**
 * Normalizes Cambodian phone numbers to standard `0XX XXX XXXX` format
 * (e.g. `+855 96 123 4567` or `0961234567` -> `096 123 4567`).
 */
export function normalizePhoneNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  const groupLocal = (localDigits: string) => {
    const p1 = localDigits.slice(0, 3);
    const p2 = localDigits.slice(3, 6);
    const p3 = localDigits.slice(6, 10);
    const extra = localDigits.slice(10, 14);
    return [p1, p2, p3, extra].filter(Boolean).join(' ');
  };

  if (digits.startsWith('855') && digits.length > 3) {
    let national = digits.slice(3);
    if (national.startsWith('0')) national = national.slice(1);
    return groupLocal(`0${national}`);
  }

  if (!hasPlus && digits.startsWith('0')) {
    return groupLocal(digits);
  }

  if (hasPlus) {
    return `+${digits.replace(/(\d{1,3})(\d{2,3})(\d{3})(\d+)/, '$1 $2 $3 $4')}`;
  }

  return groupLocal(digits);
}
