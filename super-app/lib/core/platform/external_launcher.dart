import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

/// Opens URLs outside the app (store pages, browser). Overridden in tests.
abstract class ExternalLauncher {
  Future<bool> open(Uri uri);
}

class UrlLauncherExternal implements ExternalLauncher {
  @override
  Future<bool> open(Uri uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}

final externalLauncherProvider = Provider<ExternalLauncher>((ref) => UrlLauncherExternal());
