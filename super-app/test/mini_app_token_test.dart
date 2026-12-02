import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';

/// A package widget that accepts the super app token provider.
class _TakesToken extends StatelessWidget {
  const _TakesToken({required this.onOpen, this.getSuperAppToken});
  final VoidCallback onOpen;
  final SuperAppTokenProvider? getSuperAppToken;

  @override
  Widget build(BuildContext context) => const SizedBox();
}

/// A package widget that has no token parameter.
class _NoToken extends StatelessWidget {
  _NoToken({required this.onOpen}) {
    built++;
  }
  static int built = 0;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) => const SizedBox();
}

/// A package widget that accepts the token but whose constructor body throws
/// a NoSuchMethodError for its own reasons.
class _ThrowsInside extends StatelessWidget {
  _ThrowsInside({required this.onOpen, this.getSuperAppToken}) {
    calls.add(getSuperAppToken != null);
    throw NoSuchMethodError.withInvocation(this, Invocation.method(#boom, const []));
  }
  static final calls = <bool>[];
  final VoidCallback onOpen;
  final SuperAppTokenProvider? getSuperAppToken;

  @override
  Widget build(BuildContext context) => const SizedBox();
}

/// A package widget whose token parameter has the wrong type.
class _WrongTokenType extends StatelessWidget {
  const _WrongTokenType({required this.onOpen, this.getSuperAppToken});
  final VoidCallback onOpen;
  final int? getSuperAppToken;

  @override
  Widget build(BuildContext context) => const SizedBox();
}

void main() {
  setUp(() {
    resetPackageWidgetMemo();
    _NoToken.built = 0;
    _ThrowsInside.calls.clear();
  });

  group('MockMiniAppTokenService', () {
    test('real mode (the default) and valid both give the valid mock; invalid gives the invalid one', () async {
      final container = ProviderContainer(overrides: [
        miniAppTokenServiceProvider.overrideWith((ref) => MockMiniAppTokenService(ref, latency: Duration.zero)),
      ]);
      addTearDown(container.dispose);
      final service = container.read(miniAppTokenServiceProvider);

      expect(container.read(mockTokenModeProvider), MockTokenMode.real);
      expect(await service.exchange('a'), kMockValidMiniAppToken);

      container.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
      expect(container.read(mockTokenModeProvider), MockTokenMode.invalid);
      expect(await service.exchange('a'), kMockInvalidMiniAppToken);

      container.read(mockTokenModeProvider.notifier).set(MockTokenMode.valid);
      expect(await service.exchange('a'), kMockValidMiniAppToken);
    });

    test('the two mock tokens are different', () {
      expect(kMockValidMiniAppToken, isNot(kMockInvalidMiniAppToken));
      expect(kMockValidMiniAppToken, endsWith('.mock-valid-signature'));
      expect(kMockInvalidMiniAppToken, endsWith('.mock-invalid-signature'));
    });

    testWidgets('first exchange per app and mode waits the latency, later ones are cached', (tester) async {
      final container = ProviderContainer(overrides: [
        miniAppTokenServiceProvider.overrideWith((ref) => MockMiniAppTokenService(ref)),
      ]);
      addTearDown(container.dispose);
      final service = container.read(miniAppTokenServiceProvider);

      String? first;
      service.exchange('a').then((t) => first = t);
      await tester.pump(const Duration(milliseconds: 299));
      expect(first, isNull);
      await tester.pump(const Duration(milliseconds: 1));
      expect(first, kMockValidMiniAppToken);

      // Same app and mode: answered without waiting for the latency.
      String? second;
      service.exchange('a').then((t) => second = t);
      await tester.pump();
      expect(second, kMockValidMiniAppToken);

      // A different app waits again.
      String? other;
      service.exchange('b').then((t) => other = t);
      await tester.pump(const Duration(milliseconds: 299));
      expect(other, isNull);
      await tester.pump(const Duration(milliseconds: 1));
      expect(other, kMockValidMiniAppToken);

      // A different mode for the same app waits again too.
      container.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
      String? invalid;
      service.exchange('a').then((t) => invalid = t);
      await tester.pump(const Duration(milliseconds: 299));
      expect(invalid, isNull);
      await tester.pump(const Duration(milliseconds: 1));
      expect(invalid, kMockInvalidMiniAppToken);

      // And switching back is cached from the first round.
      container.read(mockTokenModeProvider.notifier).set(MockTokenMode.real);
      String? back;
      service.exchange('a').then((t) => back = t);
      await tester.pump();
      expect(back, kMockValidMiniAppToken);
    });

    testWidgets('a custom latency is honoured', (tester) async {
      final container = ProviderContainer(overrides: [
        miniAppTokenServiceProvider.overrideWith(
          (ref) => MockMiniAppTokenService(ref, latency: const Duration(seconds: 2)),
        ),
      ]);
      addTearDown(container.dispose);

      String? token;
      container.read(miniAppTokenServiceProvider).exchange('a').then((t) => token = t);
      await tester.pump(const Duration(milliseconds: 1999));
      expect(token, isNull);
      await tester.pump(const Duration(milliseconds: 1));
      expect(token, kMockValidMiniAppToken);
    });
  });

  group('superAppTokenProvider', () {
    testWidgets("inside a nested ProviderScope it follows the root container's mode", (tester) async {
      final root = ProviderContainer(overrides: [
        miniAppTokenServiceProvider.overrideWith((ref) => MockMiniAppTokenService(ref)),
      ]);
      addTearDown(root.dispose);
      late SuperAppTokenProvider getToken;

      await tester.pumpWidget(UncontrolledProviderScope(
        container: root,
        child: ProviderScope(
          child: Builder(builder: (context) {
            getToken = superAppTokenProvider(context, 'a');
            return const SizedBox();
          }),
        ),
      ));

      Future<String> exchange() async {
        final future = getToken();
        await tester.pump(const Duration(milliseconds: 300));
        return future;
      }

      expect(await exchange(), kMockValidMiniAppToken);
      root.read(mockTokenModeProvider.notifier).set(MockTokenMode.invalid);
      expect(await exchange(), kMockInvalidMiniAppToken);
    });
  });

  group('buildPackageWidget', () {
    const onOpenKey = #onOpen;
    Future<String> provider() async => kMockValidMiniAppToken;

    testWidgets('passes the provider to a constructor that accepts it', (tester) async {
      final widget = buildPackageWidget(_TakesToken.new, {onOpenKey: () {}}, provider) as _TakesToken;
      expect(widget.getSuperAppToken, same(provider));
      expect(packageWidgetAcceptsToken(_TakesToken.new), isTrue);

      // The memoed path keeps passing it.
      final again = buildPackageWidget(_TakesToken.new, {onOpenKey: () {}}, provider) as _TakesToken;
      expect(again.getSuperAppToken, same(provider));
    });

    testWidgets('builds a constructor without a token parameter, and remembers that', (tester) async {
      expect(packageWidgetAcceptsToken(_NoToken.new), isNull);

      final widget = buildPackageWidget(_NoToken.new, {onOpenKey: () {}}, provider);
      expect(widget, isA<_NoToken>());
      expect(_NoToken.built, 1);
      expect(packageWidgetAcceptsToken(_NoToken.new), isFalse);

      // The second build skips the token attempt and still works.
      final again = buildPackageWidget(_NoToken.new, {onOpenKey: () {}}, provider);
      expect(again, isA<_NoToken>());
      expect(_NoToken.built, 2);
      expect(packageWidgetAcceptsToken(_NoToken.new), isFalse);
    });

    testWidgets('a constructor that throws NoSuchMethodError inside is not swallowed or memoed', (tester) async {
      expect(
        () => buildPackageWidget(_ThrowsInside.new, {onOpenKey: () {}}, provider),
        throwsA(isA<NoSuchMethodError>()),
      );
      // Once with the token, once without, then it rethrew.
      expect(_ThrowsInside.calls, [true, false]);
      expect(packageWidgetAcceptsToken(_ThrowsInside.new), isNull);

      // Not retried in a loop: the next build does exactly the same two attempts.
      expect(
        () => buildPackageWidget(_ThrowsInside.new, {onOpenKey: () {}}, provider),
        throwsA(isA<NoSuchMethodError>()),
      );
      expect(_ThrowsInside.calls, [true, false, true, false]);
    });

    testWidgets('a wrongly typed token parameter is a contract violation, not a fallback', (tester) async {
      expect(
        () => buildPackageWidget(_WrongTokenType.new, {onOpenKey: () {}}, provider),
        throwsA(isA<TypeError>()),
      );
      expect(packageWidgetAcceptsToken(_WrongTokenType.new), isNull);
    });

    testWidgets('resetPackageWidgetMemo clears the memo', (tester) async {
      buildPackageWidget(_TakesToken.new, {onOpenKey: () {}}, provider);
      buildPackageWidget(_NoToken.new, {onOpenKey: () {}}, provider);
      expect(packageWidgetAcceptsToken(_TakesToken.new), isTrue);
      expect(packageWidgetAcceptsToken(_NoToken.new), isFalse);

      resetPackageWidgetMemo();
      expect(packageWidgetAcceptsToken(_TakesToken.new), isNull);
      expect(packageWidgetAcceptsToken(_NoToken.new), isNull);
    });
  });
}
