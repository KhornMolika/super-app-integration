import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// One-time "update available" dialog. "Later" is remembered for [latestVersion].
Future<void> showUpdateAvailableDialog(
  BuildContext context,
  WidgetRef ref,
  String latestVersion,
) async {
  final l = context.l10n;
  final cfg = ref.read(remoteConfigProvider);
  final storeUrl = cfg?.forPlatform(defaultTargetPlatform)?.storeUrl;
  final message =
      cfg?.updateMessage.resolve(Localizations.localeOf(context).languageCode) ?? l.updateAvailableBody;
  final update = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(l.updateAvailableTitle),
      content: Text(message),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: Text(l.updateLater)),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: HomeScreen.primaryGreen),
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(l.updateNow),
        ),
      ],
    ),
  );
  if (update == true && storeUrl != null) {
    await ref.read(externalLauncherProvider).open(Uri.parse(storeUrl));
  } else {
    await ref.read(appPreferencesProvider).setDismissedUpdateVersion(latestVersion);
  }
}
