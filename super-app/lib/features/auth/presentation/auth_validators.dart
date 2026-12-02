import 'package:mobile_super_app/l10n/app_localizations.dart';

/// Client-side checks mirroring the backend rules so users get instant
/// feedback. The server stays the authority.
class AuthValidators {
  const AuthValidators(this._l);
  final AppLocalizations _l;

  static final _email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

  String get passwordHint => _l.passwordHint;

  String? email(String? v) {
    final s = (v ?? '').trim();
    if (s.isEmpty) return _l.validationEmailRequired;
    if (s.length > 254 || !_email.hasMatch(s)) return _l.validationEmailInvalid;
    return null;
  }

  String? name(String? v) {
    final s = (v ?? '').trim();
    if (s.isEmpty) return _l.validationNameRequired;
    if (s.length > 100) return _l.validationNameTooLong;
    return null;
  }

  /// Sign-in only needs "not empty": never reveal or enforce policy there.
  String? passwordRequired(String? v) =>
      (v == null || v.isEmpty) ? _l.validationPasswordRequired : null;

  String? newPassword(String? v, {required String email}) {
    final s = v ?? '';
    if (s.isEmpty) return _l.validationNewPasswordRequired;
    if (s.runes.length < 10) return _l.validationPasswordTooShort;
    if (s.runes.length > 128) return _l.validationPasswordTooLong;
    if (s.toLowerCase() == email.trim().toLowerCase()) {
      return _l.validationPasswordSameAsEmail;
    }
    return null;
  }

  String? token(String? v) =>
      (v == null || v.trim().isEmpty) ? _l.validationTokenRequired : null;

  /// Accepts either the bare token or the whole `superapp://verify-email?token=...` link.
  static String extractToken(String input) {
    final t = input.trim();
    final u = Uri.tryParse(t);
    if (u != null && u.hasScheme) {
      final q = u.queryParameters['token'];
      if (q != null && q.isNotEmpty) return q;
    }
    return t;
  }
}
