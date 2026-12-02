import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_host_screen.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';
import 'package:mobile_super_app/core/miniapp/widgets/mini_app_simulator_view.dart';

class _TrustRegulatorLikeWidget extends StatelessWidget {
  const _TrustRegulatorLikeWidget({this.onExit});
  final VoidCallback? onExit;

  @override
  Widget build(BuildContext context) => const Text('TrustRegulatorMounted');
}

class _TokenAcceptingWidget extends StatelessWidget {
  const _TokenAcceptingWidget({
    this.onExit,
    this.getSuperAppToken,
  });

  final VoidCallback? onExit;
  final SuperAppTokenProvider? getSuperAppToken;

  @override
  Widget build(BuildContext context) => const Text('TokenAcceptingMounted');
}

void main() {
  setUp(MiniAppRegistry.clearForTest);
  tearDown(MiniAppRegistry.clearForTest);

  group('MiniAppRegistry.findMatchingKey', () {
    test('resolves exact and normalized aliases for ma_flutter_trust_regulator', () {
      MiniAppRegistry.registerAliases(
        [
          'ma_flutter_trust_regulator',
          'app_trust_regulator',
          'flutter_artifact',
          'Flutter Artifact',
          '1726d951-d4ea-40f5-be2b-0d7451987b87',
        ],
        (context, arguments) => const _TrustRegulatorLikeWidget(),
      );

      expect(MiniAppRegistry.findMatchingKey('ma_flutter_trust_regulator'), 'ma_flutter_trust_regulator');
      expect(MiniAppRegistry.findMatchingKey('ma-flutter-trust-regulator'), 'ma_flutter_trust_regulator');
      expect(MiniAppRegistry.findMatchingKey(' Flutter Artifact '), 'flutter artifact');
      expect(MiniAppRegistry.findMatchingKey('flutter_artifact'), 'flutter_artifact');
      expect(
        MiniAppRegistry.findMatchingKey('1726d951-d4ea-40f5-be2b-0d7451987b87'),
        '1726d951_d4ea_40f5_be2b_0d7451987b87',
      );
    });

    test('matches exact space-to-underscore slug without substring matching', () {
      MiniAppRegistry.register('flutter_artifact', (context, arguments) => const SizedBox());
      expect(MiniAppRegistry.findMatchingKey('Flutter Artifact'), 'flutter_artifact');
      expect(MiniAppRegistry.findMatchingKey('artifact'), isNull);
      expect(MiniAppRegistry.findMatchingKey('flutter'), isNull);
    });

    test('rejects cross-app family and substring collisions', () {
      MiniAppRegistry.registerAliases(
        ['sc_public_miniapp', 'ma_flutter_kyc', 'sc_private_miniapp'],
        (context, arguments) => const SizedBox(),
      );

      expect(MiniAppRegistry.findMatchingKey('Flutter Artifact'), isNull);
      expect(MiniAppRegistry.findMatchingKey('flutter_artifact'), isNull);
      expect(MiniAppRegistry.findMatchingKey('ma_flutter_trust_regulator'), isNull);
      expect(MiniAppRegistry.findMatchingKey('artifact'), isNull);
      expect(MiniAppRegistry.findMatchingKey('kyc'), isNull);
      expect(MiniAppRegistry.findMatchingKey('public'), isNull);
      expect(MiniAppRegistry.findMatchingKey('private'), isNull);
      expect(MiniAppRegistry.findMatchingKey('loyalty'), isNull);
      expect(MiniAppRegistry.findMatchingKey('a'), isNull);
      expect(MiniAppRegistry.findMatchingKey('   '), isNull);
    });
  });

  group('buildPackageWidget', () {
    testWidgets('supports TrustRegulatorAppEntry-shaped and MiniAppEntry-shaped constructors', (tester) async {
      resetPackageWidgetMemo();
      var exited = false;
      var tokenCalls = 0;

      Future<String> tokenProvider() async {
        tokenCalls++;
        return 'tok_123';
      }

      final trustWidget = buildPackageWidget(
        _TrustRegulatorLikeWidget.new,
        {#onExit: () => exited = true},
        tokenProvider,
      );
      expect(trustWidget, isA<_TrustRegulatorLikeWidget>());
      expect(packageWidgetAcceptsToken(_TrustRegulatorLikeWidget.new), isFalse);
      (trustWidget as _TrustRegulatorLikeWidget).onExit?.call();
      expect(exited, isTrue);

      final tokenWidget = buildPackageWidget(
        _TokenAcceptingWidget.new,
        {#onExit: () {}},
        tokenProvider,
      );
      expect(tokenWidget, isA<_TokenAcceptingWidget>());
      expect(packageWidgetAcceptsToken(_TokenAcceptingWidget.new), isTrue);
      await (tokenWidget as _TokenAcceptingWidget).getSuperAppToken?.call();
      expect(tokenCalls, 1);
    });
  });

  group('MiniAppHostScreen diagnostics & resolution', () {
    testWidgets('renders registered ma_flutter_trust_regulator widget', (tester) async {
      MiniAppRegistry.registerAliases(
        ['ma_flutter_trust_regulator', 'Flutter Artifact'],
        (context, arguments) => const _TrustRegulatorLikeWidget(),
      );

      await tester.pumpWidget(
        const ProviderScope(
          child: MaterialApp(
            home: MiniAppHostScreen(
              appId: 'app_trust_1',
              appData: {
                'id': 'uuid-trust-1',
                'appId': 'app_trust_1',
                'name': 'Flutter Artifact',
                'integrationMethod': 'FLUTTER_PACKAGE',
                'integrationConfig': {
                  'packageName': 'ma_flutter_trust_regulator',
                },
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('TrustRegulatorMounted'), findsOneWidget);
      expect(find.byType(MiniAppSimulatorView), findsNothing);
    });

    testWidgets('renders _NotInThisBuildNotice with candidateKeys and registeredKeys when missing', (tester) async {
      MiniAppRegistry.register('sc_public_miniapp', (context, arguments) => const SizedBox());

      await tester.pumpWidget(
        const ProviderScope(
          child: MaterialApp(
            home: MiniAppHostScreen(
              appId: 'app_trust_1',
              queryParams: {'pkg': 'reg_pkg_override'},
              appData: {
                'id': 'uuid-trust-1',
                'appId': 'app_trust_1',
                'name': 'Flutter Artifact',
                'integrationMethod': 'FLUTTER_PACKAGE',
                'integrationConfig': {
                  'packageName': 'ma_flutter_trust_regulator',
                },
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(MiniAppSimulatorView), findsOneWidget);
      expect(
        find.textContaining('Flutter Artifact is not in this Super App build'),
        findsOneWidget,
      );
      expect(
        find.textContaining('Tried keys: reg_pkg_override, ma_flutter_trust_regulator, app_trust_1, uuid-trust-1, Flutter Artifact'),
        findsOneWidget,
      );
      expect(
        find.textContaining('Registered in build: sc_public_miniapp'),
        findsOneWidget,
      );
    });
  });
}
