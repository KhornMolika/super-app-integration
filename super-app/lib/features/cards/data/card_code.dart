/// Card numbers: a letter or digit, then letters, digits and dashes
/// (3–40 characters in all).
final _cardNumber = RegExp(r'^[A-Za-z0-9][A-Za-z0-9-]{2,39}$');

/// The card number in a scanned QR code, upper-cased, or null if the text
/// can't be one. Accepts `FSACARD:<number>`, an http(s) link whose `card`
/// or `id` query parameter (or else last path segment) is the number, or the
/// bare number.
String? parseCardNumber(String scanned) {
  final text = scanned.trim();
  if (text.isEmpty) return null;
  final String candidate;
  final prefixed = RegExp(r'^FSACARD:(.*)$', caseSensitive: false).firstMatch(text);
  final uri = Uri.tryParse(text);
  if (prefixed != null) {
    candidate = prefixed.group(1)!.trim();
  } else if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https')) {
    candidate = uri.queryParameters['card'] ??
        uri.queryParameters['id'] ??
        uri.pathSegments.lastWhere((s) => s.isNotEmpty, orElse: () => '');
  } else {
    candidate = text;
  }
  return _cardNumber.hasMatch(candidate) ? candidate.toUpperCase() : null;
}
