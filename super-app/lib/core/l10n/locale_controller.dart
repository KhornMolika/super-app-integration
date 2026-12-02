import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';

/// The app language: Khmer by default, English on request. Persisted.
class LocaleController extends Notifier<Locale> {
  static const supported = [Locale('km'), Locale('en')];
  static const fallback = Locale('km');

  @override
  Locale build() {
    final code = ref.watch(appPreferencesProvider).localeCode;
    return supported.firstWhere((l) => l.languageCode == code, orElse: () => fallback);
  }

  Future<void> setLocale(Locale locale) async {
    final match = supported.firstWhere(
      (l) => l.languageCode == locale.languageCode,
      orElse: () => fallback,
    );
    state = match;
    await ref.read(appPreferencesProvider).setLocaleCode(match.languageCode);
  }
}

final localeProvider = NotifierProvider<LocaleController, Locale>(LocaleController.new);
