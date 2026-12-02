import 'package:mobile_super_app/core/l10n/l10n.dart';

/// The localised "Unavailable until Super App vX" message for an app that
/// needs a capability this Super App does not provide yet. [availableFrom] is
/// the catalog's version ("1.4.0"); null when no release is known yet.
String miniAppUnavailableMessage(AppLocalizations l10n, String? availableFrom) {
  final version = availableFrom?.trim().replaceFirst(RegExp('^[vV]'), '');
  return version == null || version.isEmpty
      ? l10n.miniAppUnavailableFuture
      : l10n.miniAppUnavailableUntil(version);
}
