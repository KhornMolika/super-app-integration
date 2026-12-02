import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/presentation/login_screen.dart';
import 'package:mobile_super_app/features/auth/presentation/register_screen.dart';
import 'package:mobile_super_app/features/auth/presentation/verify_email_screen.dart';

import 'support/fake_adapter.dart';
import 'support/l10n.dart';

Future<void> _pumpKm(WidgetTester tester, Widget screen, double scale) async {
  tester.view.physicalSize = const Size(360, 720);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(500))),
  ]);
  addTearDown(c.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp(
      locale: const Locale('km'),
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: screen,
    ),
  ));
  await tester.pump();
}

void main() {
  for (final scale in [1.0, 1.3]) {
    testWidgets('Khmer auth screens do not overflow at 360 dp, scale $scale', (tester) async {
      await _pumpKm(tester, const LoginScreen(), scale);
      expect(tester.takeException(), isNull);
      await _pumpKm(tester, const RegisterScreen(), scale);
      expect(tester.takeException(), isNull);
      await _pumpKm(tester, const VerifyEmailScreen(email: 'someone.long@example.com'), scale);
      expect(tester.takeException(), isNull);
    });
  }
}
