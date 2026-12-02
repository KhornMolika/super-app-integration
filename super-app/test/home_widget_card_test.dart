import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_dispatcher.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/workspace/live/mini_app_home_widget_card.dart';
import 'package:mobile_super_app/features/home/workspace/mini_app_widget_card.dart';

import 'support/fake_home_widget_registry.dart';
import 'support/fake_tnc_store.dart';
import 'support/l10n.dart';

const _hr = MiniAppSummary(
  id: '1',
  appId: 'hr',
  name: 'HR Mini App',
  integrationMethod: 'FLUTTER_PACKAGE',
  widget: HomeWidgetSpec(widgetClass: 'HrHomeWidget'),
);

/// Says yes to consent without showing the sheet, remembering it like the
/// real dispatcher does.
class _AcceptingDispatcher extends MiniAppDispatcher {
  _AcceptingDispatcher(super.ref, this._ref);
  final Ref _ref;
  final asked = <String>[];

  @override
  Future<bool> ensureConsent(BuildContext context, MiniAppSummary app) async {
    asked.add(app.appId);
    await _ref.read(tncStoreProvider).setAccepted(app.appId);
    return true;
  }
}

Future<_AcceptingDispatcher> _pump(
  WidgetTester tester, {
  required Map<String, MiniAppHomeWidgetBuilder> widgets,
  bool accepted = true,
  List<String>? opened,
  void Function(ProviderContainer container)? onContainer,
}) async {
  late _AcceptingDispatcher dispatcher;
  final container = ProviderContainer(overrides: [
    tncStoreProvider.overrideWithValue(InMemoryTncStore({if (accepted) 'hr'})),
    homeWidgetRegistryProvider.overrideWithValue(FakeHomeWidgetRegistry(widgets)),
    miniAppDispatcherProvider.overrideWith((ref) => dispatcher = _AcceptingDispatcher(ref, ref)),
  ]);
  addTearDown(container.dispose);
  onContainer?.call(container);
  container.read(miniAppDispatcherProvider);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: MaterialApp(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      home: Scaffold(
        body: SingleChildScrollView(
          child: MiniAppHomeWidgetCard(app: _hr, onOpen: () => opened?.add('hr')),
        ),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  return dispatcher;
}

/// Counts how many times it is created (its state's `initState`).
class _CountingWidget extends StatefulWidget {
  const _CountingWidget(this.onInit);
  final VoidCallback onInit;

  @override
  State<_CountingWidget> createState() => _CountingWidgetState();
}

class _CountingWidgetState extends State<_CountingWidget> {
  @override
  void initState() {
    super.initState();
    widget.onInit();
  }

  @override
  Widget build(BuildContext context) => const Text('COUNTING WIDGET');
}

void main() {
  testWidgets('before consent it asks, and the registered widget is not shown', (tester) async {
    await _pump(tester, accepted: false, widgets: {'hr': (c, onOpen) => const Text('HR WIDGET')});
    expect(find.text(l10nEn.widgetNeedsConsent('HR Mini App')), findsOneWidget);
    expect(find.text(l10nEn.widgetAllow), findsOneWidget);
    expect(find.text('HR WIDGET'), findsNothing);
  });

  testWidgets('Allow asks for consent and then shows the registered widget', (tester) async {
    final dispatcher = await _pump(
      tester,
      accepted: false,
      widgets: {'hr': (c, onOpen) => const Text('HR WIDGET')},
    );
    await tester.tap(find.text(l10nEn.widgetAllow));
    await tester.pumpAndSettle();
    expect(dispatcher.asked, ['hr']);
    expect(find.text('HR WIDGET'), findsOneWidget);
    expect(find.text(l10nEn.widgetAllow), findsNothing);
  });

  testWidgets('with consent the registered widget shows, and tapping it opens the app', (tester) async {
    final opened = <String>[];
    await _pump(
      tester,
      opened: opened,
      widgets: {
        'hr': (c, onOpen) => GestureDetector(onTap: onOpen, child: const Text('HR WIDGET')),
      },
    );
    expect(find.text('HR WIDGET'), findsOneWidget);
    expect(find.byType(MiniAppWidgetCard), findsNothing);
    await tester.tap(find.text('HR WIDGET'));
    expect(opened, ['hr']);
  });

  testWidgets('a widget that throws while being built falls back to the generic card', (tester) async {
    final opened = <String>[];
    await _pump(
      tester,
      opened: opened,
      widgets: {'hr': (c, onOpen) => throw StateError('broken')},
    );
    expect(tester.takeException(), isNull);
    expect(find.widgetWithText(MiniAppWidgetCard, 'HR Mini App'), findsOneWidget);
    await tester.tap(find.text(l10nEn.homeWidgetOpen));
    expect(opened, ['hr']);
  });

  testWidgets('a package that registers no widget for the app falls back to the generic card', (tester) async {
    await _pump(tester, widgets: {});
    expect(find.widgetWithText(MiniAppWidgetCard, 'HR Mini App'), findsOneWidget);
  });

  testWidgets('a widget taller than the frame is clipped to it without overflowing', (tester) async {
    await _pump(
      tester,
      widgets: {'hr': (c, onOpen) => const SizedBox(height: 400, child: Text('TALL'))},
    );
    expect(tester.takeException(), isNull);
    expect(tester.getSize(find.byType(MiniAppHomeWidgetCard)).height, lessThanOrEqualTo(kHomeWidgetMaxHeight));
    expect(find.byType(ClipRRect), findsWidgets);
  });

  testWidgets('flipping the mock token mode re-creates the registered widget; the same mode does not', (tester) async {
    var created = 0;
    late ProviderContainer container;
    await _pump(
      tester,
      onContainer: (c) => container = c,
      widgets: {'hr': (c, onOpen) => _CountingWidget(() => created++)},
    );
    expect(created, 1);

    // Setting the mode it already has (the default, real) changes nothing.
    container.read(mockTokenModeProvider.notifier).set(MockTokenMode.real);
    await tester.pumpAndSettle();
    expect(created, 1);

    container.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
    await tester.pumpAndSettle();
    expect(created, 2);
    expect(find.text('COUNTING WIDGET'), findsOneWidget);

    container.read(mockTokenModeProvider.notifier).set(MockTokenMode.real);
    await tester.pumpAndSettle();
    expect(created, 3);
  });
}
