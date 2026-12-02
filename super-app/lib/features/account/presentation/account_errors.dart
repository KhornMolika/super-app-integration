import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

/// Localizes the known messages of the account endpoints (plan 1); anything
/// else falls back to the generic per-kind text or the server message.
String describeAccountError(ApiException e, AppLocalizations l) {
  if (e.statusCode == 413) return l.errorImageTooLarge;
  switch (e.serverMessage) {
    case 'Current password is incorrect':
      return l.errorCurrentPasswordIncorrect;
    case 'Password is incorrect':
      return l.errorPasswordIncorrect;
    case 'Choose a password you are not already using':
      return l.errorPasswordReused;
    case 'Only JPEG, PNG or WebP images are allowed':
      return l.errorImageType;
    case 'Image is larger than 2 MB':
      return l.errorImageTooLarge;
  }
  return e.describe(l);
}
