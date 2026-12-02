import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_grid_tile.dart';

import 'support/l10n.dart';

void _noop() {}

void main() {
  testWidgets('a tile with a semanticLabel is a labelled button that can still be activated', (tester) async {
    final handle = tester.ensureSemantics();
    var taps = 0;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Center(
          child: SizedBox(
            width: 90,
            height: 110,
            child: MiniAppGridTile(
              app: const MiniAppSummary(
                id: '1',
                appId: 'claims',
                name: 'Claims',
                integrationMethod: 'WEBVIEW',
              ),
              onTap: () => taps++,
              semanticLabel: 'Hide Claims',
            ),
          ),
        ),
      ),
    ));

    final node = find.bySemanticsLabel('Hide Claims');
    expect(node, findsOneWidget);
    expect(
      tester.getSemantics(node),
      matchesSemantics(label: 'Hide Claims', isButton: true, hasTapAction: true),
    );
    // The visible name is excluded: only the replacement label is spoken.
    expect(find.bySemanticsLabel('Claims'), findsNothing);

    tester.semantics.tap(find.semantics.byLabel('Hide Claims'));
    await tester.pump();
    expect(taps, 1);
    handle.dispose();
  });

  testWidgets("an unavailable app is dimmed with a badge and speaks its reason", (tester) async {
    final handle = tester.ensureSemantics();
    var taps = 0;
    await tester.pumpWidget(MaterialApp(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      home: Scaffold(
        body: Center(
          child: SizedBox(
            width: 90,
            height: 110,
            child: MiniAppGridTile(
              app: const MiniAppSummary(
                id: "1",
                appId: "nfc",
                name: "Tap Pay",
                integrationMethod: "WEBVIEW",
                launchable: false,
                availableFrom: "1.4.0",
              ),
              onTap: () => taps++,
            ),
          ),
        ),
      ),
    ));
    expect(find.byKey(const Key("mini-app-unavailable-badge")), findsOneWidget);
    expect(find.byIcon(Icons.lock_clock), findsOneWidget);
    expect(find.bySemanticsLabel("Tap Pay, Unavailable until Super App v1.4.0"), findsOneWidget);
    // Still tappable: the dispatcher explains why it does not open.
    await tester.tap(find.byType(MiniAppGridTile));
    expect(taps, 1);
    handle.dispose();
  });

  testWidgets("a launchable app has no badge", (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(
        body: SizedBox(
          width: 90,
          height: 110,
          child: MiniAppGridTile(
            app: MiniAppSummary(id: "1", appId: "a", name: "A", integrationMethod: "WEBVIEW"),
            onTap: _noop,
          ),
        ),
      ),
    ));
    expect(find.byKey(const Key("mini-app-unavailable-badge")), findsNothing);
  });
}
