import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

import 'support/fake_home_widget_registry.dart';

MiniAppSummary _app(String method, {String appId = 'fsa_hr_miniapp', HomeWidgetSpec? widget}) =>
    MiniAppSummary(id: '1', appId: appId, name: 'App', integrationMethod: method, widget: widget);

const _hrSpec = HomeWidgetSpec(widgetClass: 'HrHomeWidget');

void main() {
  setUp(MiniAppRegistry.clearWidgetsForTest);
  tearDown(MiniAppRegistry.clearWidgetsForTest);

  group('MiniAppRegistry widgets', () {
    Widget builder(BuildContext context, VoidCallback onOpen) => const Text('hr');

    testWidgets('aliases resolve by exact normalized key', (tester) async {
      MiniAppRegistry.registerWidgetAliases(['fsa_hr_miniapp', 'miniapp_fsa_hr_abc'], builder);
      expect(MiniAppRegistry.hasWidget('fsa_hr_miniapp'), isTrue);
      expect(MiniAppRegistry.hasWidget('miniapp-fsa-hr-abc'), isTrue);
      expect(MiniAppRegistry.hasWidget(' MINIAPP_FSA_HR_ABC '), isTrue);
      expect(MiniAppRegistry.hasWidget('fsa_hr'), isFalse);
      expect(MiniAppRegistry.hasWidget('other'), isFalse);

      late Widget? built;
      await tester.pumpWidget(Builder(builder: (context) {
        built = MiniAppRegistry.buildWidget('miniapp-fsa-hr-abc', context, () {});
        return const SizedBox();
      }));
      expect(built, isA<Text>());
      expect((built as Text).data, 'hr');
    });

    test('lookup is exact: no substring or family matching', () {
      MiniAppRegistry.registerWidget('kyc', builder);
      expect(MiniAppRegistry.hasWidget('kyc'), isTrue);
      expect(MiniAppRegistry.hasWidget('kyc_other'), isFalse);
      expect(MiniAppRegistry.hasWidget('my_kyc'), isFalse);
      expect(MiniAppRegistry.hasWidget(''), isFalse);
    });

    testWidgets('buildWidget returns null for an unknown key and passes onOpen', (tester) async {
      var opened = 0;
      MiniAppRegistry.registerWidget('hr', (context, onOpen) {
        onOpen();
        return const SizedBox();
      });
      await tester.pumpWidget(Builder(builder: (context) {
        expect(MiniAppRegistry.buildWidget('nope', context, () {}), isNull);
        MiniAppRegistry.buildWidget('hr', context, () => opened++);
        return const SizedBox();
      }));
      expect(opened, 1);
    });

    test('clearWidgetsForTest empties the widget map', () {
      MiniAppRegistry.registerWidget('hr', builder);
      MiniAppRegistry.clearWidgetsForTest();
      expect(MiniAppRegistry.hasWidget('hr'), isFalse);
    });

    test('clearWidgetsForTest also marks the registry initialized, so a later lazy init cannot overwrite test widgets', () {
      MiniAppRegistry.clearWidgetsForTest();
      MiniAppRegistry.registerWidget('hr', builder);
      MiniAppRegistry.registeredKeys; // would run the generated registrations if not yet initialized
      expect(MiniAppRegistry.hasWidget('hr'), isTrue);
    });
  });

  group('StaticHomeWidgetRegistry', () {
    testWidgets('delegates to MiniAppRegistry and is the provider default', (tester) async {
      MiniAppRegistry.registerWidget('fsa_hr_miniapp', (context, onOpen) => const Text('hr'));
      final container = ProviderContainer();
      addTearDown(container.dispose);
      final registry = container.read(homeWidgetRegistryProvider);
      expect(registry, isA<StaticHomeWidgetRegistry>());
      expect(registry.has('fsa_hr_miniapp'), isTrue);
      expect(registry.has('kyc'), isFalse);
      await tester.pumpWidget(Builder(builder: (context) {
        expect(registry.build('fsa_hr_miniapp', context, () {}), isA<Text>());
        expect(registry.build('kyc', context, () {}), isNull);
        return const SizedBox();
      }));
    });
  });

  group('appHasHomeWidget', () {
    final registry = FakeHomeWidgetRegistry({'fsa_hr_miniapp': (context, onOpen) => const SizedBox()});

    test('true for a FLUTTER_PACKAGE app with a widgetClass registered under its appId', () {
      expect(appHasHomeWidget(_app('FLUTTER_PACKAGE', widget: _hrSpec), registry), isTrue);
    });

    test('false when any condition is missing', () {
      expect(appHasHomeWidget(_app('MOCK', widget: _hrSpec), registry), isFalse);
      expect(appHasHomeWidget(_app('FLUTTER_PACKAGE'), registry), isFalse);
      expect(appHasHomeWidget(_app('FLUTTER_PACKAGE', widget: const HomeWidgetSpec(viewId: 'v')), registry), isFalse);
      expect(appHasHomeWidget(_app('FLUTTER_PACKAGE', appId: 'kyc_other', widget: _hrSpec), registry), isFalse);
      expect(
        appHasHomeWidget(_app('DEEP_LINK', widget: const HomeWidgetSpec(url: 'https://example.com/w')), registry),
        isFalse,
      );
    });
  });
}
