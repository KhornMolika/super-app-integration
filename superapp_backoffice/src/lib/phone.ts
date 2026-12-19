/**
 * Standardizes Cambodian phone numbers to `0XX XXX XXXX` (e.g. `096 123 4567` / `012 345 678`).
 * Converts `+855` / `855` prefixes to leading `0` once national digits are present.
 */
export function formatPhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return hasPlus ? '+' : '';

  const groupLocal = (localDigits: string) => {
    const p1 = localDigits.slice(0, 3);
    const p2 = localDigits.slice(3, 6);
    const p3 = localDigits.slice(6, 10);
    const extra = localDigits.slice(10, 14);
    return [p1, p2, p3, extra].filter(Boolean).join(' ');
  };

  // Convert +855 / 855 + national digits into standard 0XX XXX XXXX
  if (digits.startsWith('855') && digits.length > 3) {
    let national = digits.slice(3);
    if (national.startsWith('0')) national = national.slice(1);
    return groupLocal(`0${national}`);
  }

  // Local 0... format
  if (!hasPlus && digits.startsWith('0')) {
    return groupLocal(digits);
  }

  // Allow typing +855 prefix before national digits arrive
  if (hasPlus) {
    return `+${digits.replace(/(\d{1,3})(\d{2,3})(\d{3})(\d+)/, '$1 $2 $3 $4')}`;
  }

  return groupLocal(digits);
}

/**
 * Validates formatted/raw phone numbers:
 * - Empty is valid (field is optional)
 * - Local Cambodian numbers: 9–10 digits starting with 0 (e.g. 012 345 678, 096 123 4567)
 * - International numbers: + followed by 7–15 digits
 */
export function isValidPhoneNumber(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const formatted = formatPhoneNumber(trimmed);
  const digits = formatted.replace(/\D/g, '');
  if (formatted.startsWith('+')) {
    return digits.length >= 7 && digits.length <= 15;
  }
  return /^0[1-9]\d{7,8}$/.test(digits);
}
