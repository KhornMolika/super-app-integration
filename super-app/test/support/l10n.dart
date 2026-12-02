import 'package:flutter/widgets.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

/// Widget tests run in English unless they say otherwise, so English
/// expectations written before localization keep working.
const testLocale = Locale('en');
final l10nEn = lookupAppLocalizations(const Locale('en'));
final l10nKm = lookupAppLocalizations(const Locale('km'));
const l10nDelegates = AppLocalizations.localizationsDelegates;
const l10nLocales = AppLocalizations.supportedLocales;
