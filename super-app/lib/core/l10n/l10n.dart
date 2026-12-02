import 'package:flutter/widgets.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

export 'package:mobile_super_app/l10n/app_localizations.dart';

extension L10nX on BuildContext {
  AppLocalizations get l10n => AppLocalizations.of(this);
}
