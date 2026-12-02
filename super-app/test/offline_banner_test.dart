import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/widgets/offline_banner.dart';

import 'support/l10n.dart';

/// Counts how often its state is created.
class _InitCounter extends StatefulWidget {
  const _InitCounter(this.onInit);
  final VoidCallback onInit;

  @override
  State<_InitCounter> createState() => _InitCounterState();
}

class _InitCounterState extends State<_InitCounter> {
  @override
  void initState() {
    super.initState();
    widget.onInit();
  }

  @override
  Widget build(BuildContext context) => const Text('content');
}

void main() {
  testWidgets('hidden online, announced banner offline', (tester) async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    await tester.pumpWidget(UncontrolledProviderScope(
      container: c,
      child: MaterialApp(
        locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
        builder: (context, child) => OfflineBanner(child: child!),
        home: const Scaffold(body: Text('content')),
      ),
    ));
    expect(find.text(l10nEn.offlineBanner), findsNothing);
    c.read(networkStatusProvider.notifier).report(online: false);
    await tester.pump();
    expect(find.text(l10nEn.offlineBanner), findsOneWidget);
    expect(find.text('content'), findsOneWidget);
    c.read(networkStatusProvider.notifier).report(online: true);
    await tester.pump();
    expect(find.text(l10nEn.offlineBanner), findsNothing);
  });

  testWidgets('going offline and back keeps the app below it (no state is re-created)', (tester) async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    var inits = 0;
    await tester.pumpWidget(UncontrolledProviderScope(
      container: c,
      child: MaterialApp(
        locale: testLocale, supportedLocales: l10nLocales, localizationsDelegates: l10nDelegates,
        // Like the force-update gate: a keyless state right below the banner.
        builder: (context, child) => OfflineBanner(child: _InitCounter(() => inits++)),
        home: const SizedBox(),
      ),
    ));
    expect(inits, 1);
    for (final online in [false, true, false]) {
      c.read(networkStatusProvider.notifier).report(online: online);
      await tester.pump();
      expect(find.text(l10nEn.offlineBanner), online ? findsNothing : findsOneWidget);
      expect(find.text('content'), findsOneWidget);
    }
    expect(inits, 1);
    // Light status-bar icons over the dark strip.
    final region = tester.widget<AnnotatedRegion<SystemUiOverlayStyle>>(find.ancestor(
      of: find.text(l10nEn.offlineBanner),
      matching: find.byType(AnnotatedRegion<SystemUiOverlayStyle>),
    ));
    expect(region.value, SystemUiOverlayStyle.light);
  });
}
