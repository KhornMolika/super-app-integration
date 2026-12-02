import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Blocking screen for builds below the server's minVersion. No way back.
class ForceUpdateScreen extends ConsumerWidget {
  const ForceUpdateScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final cfg = ref.watch(remoteConfigProvider);
    final storeUrl = cfg?.forPlatform(defaultTargetPlatform)?.storeUrl;
    final lang = Localizations.localeOf(context).languageCode;
    final message = cfg?.updateMessage.resolve(lang) ?? l.forceUpdateBody;

    Future<void> openStore() async {
      final ok = storeUrl != null && await ref.read(externalLauncherProvider).open(Uri.parse(storeUrl));
      if (!ok && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l.storeUnavailable)));
      }
    }

    return PopScope(
      canPop: false,
      child: Scaffold(
        backgroundColor: HomeScreen.primaryGreen,
        body: Stack(
          children: [
            Positioned.fill(
              child: Opacity(
                opacity: 0.1,
                child: Image.asset('assets/images/bg-img.png', fit: BoxFit.cover,
                    errorBuilder: (_, _, _) => const SizedBox.shrink()),
              ),
            ),
            SafeArea(
              // The server-supplied message has no length limit, and font scale
              // or landscape can shrink the room: scroll, so the button stays
              // reachable. With enough room the Spacers still centre the content.
              child: LayoutBuilder(
                builder: (context, constraints) => SingleChildScrollView(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(minHeight: constraints.maxHeight),
                    child: IntrinsicHeight(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const Spacer(),
                            Center(
                              child: ClipOval(
                                child: Image.asset('assets/images/logo-round.png', width: 96, height: 96,
                                    errorBuilder: (_, _, _) =>
                                        const Icon(Icons.system_update, color: Colors.white, size: 72)),
                              ),
                            ),
                            const SizedBox(height: 24),
                            Text(l.forceUpdateTitle,
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
                            const SizedBox(height: 12),
                            Text(message,
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: Colors.white70, fontSize: 15, height: 1.4)),
                            const Spacer(),
                            const SizedBox(height: 24),
                            SizedBox(
                              height: 50,
                              child: ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: Colors.white,
                                  foregroundColor: HomeScreen.primaryGreen,
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                  elevation: 0,
                                ),
                                onPressed: openStore,
                                child: Text(l.forceUpdateButton, style: const TextStyle(fontWeight: FontWeight.bold)),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
