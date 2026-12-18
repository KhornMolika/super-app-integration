/**
 * Normalizes and formats phone numbers before persisting.
 * - Cambodian +855 numbers: `+855 12 345 678` / `+855 96 123 4567` (strips trunk `0` after +855)
 * - Local 0xx numbers: `012 345 678` / `096 123 4567`
 * - Other international numbers: normalized single-spaced format
 */
export function normalizePhoneNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  const groupLocal = (rest: string) => {
    const p1 = rest.slice(0, 2);
    const p2 = rest.slice(2, 5);
    const p3 = rest.slice(5, 9);
    const extra = rest.slice(9, 13);
    return [p1, p2, p3, extra].filter(Boolean).join(' ');
  };

  if (
    (hasPlus && digits.startsWith('855')) ||
    (!hasPlus && digits.startsWith('855') && digits.length >= 11)
  ) {
    let national = digits.slice(3);
    if (national.startsWith('0')) national = national.slice(1);
    const grouped = groupLocal(national);
    return grouped ? `+855 ${grouped}` : '+855';
  }

  if (!hasPlus && digits.startsWith('0')) {
    const p1 = digits.slice(0, 3);
    const p2 = digits.slice(3, 6);
    const p3 = digits.slice(6, 10);
    const extra = digits.slice(10, 14);
    return [p1, p2, p3, extra].filter(Boolean).join(' ');
  }

  if (hasPlus) {
    return `+${digits.replace(/(\d{1,3})(\d{2,3})(\d{3})(\d+)/, '$1 $2 $3 $4')}`;
  }

  return trimmed.replace(/\s+/g, ' ');
}
