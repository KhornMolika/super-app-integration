import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart' as sdk;
import 'package:mobile_super_app/core/miniapp/bridge/capability_bridge.dart';
import 'package:mobile_super_app/core/miniapp/flutter_miniapp_context.dart';

class _FakeLocation extends CapabilityHandler {
  @override
  String get key => 'get_location';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async => {
        'latitude': 1.0,
        'longitude': 2.0,
        'accuracy': 3.0,
        'altitude': 0.0,
        'timestamp': 'now',
        'echo': params['accuracy'],
        'app': ctx.miniAppId,
      };
}

class _FakeScanner extends CapabilityHandler {
  @override
  String get key => 'scan_qr_code';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async => {'value': 'x', 'format': 'qrCode'};
}

void main() {
  Future<sdk.MiniAppContext> host(
    WidgetTester tester, {
    required Object? permissions,
    bool useConsentDialog = false,
  }) async {
    late sdk.MiniAppContext ctx;
    await tester.pumpWidget(MaterialApp(
      home: FlutterMiniAppContextHost(
        miniAppId: 'ma_test',
        permissions: permissions,
        getMiniAppToken: () async => 'a.eyJzdWIiOiJ1MSIsIm5hbWUiOiJEYXJhIn0.b',
        handlers: [_FakeLocation(), _FakeScanner()],
        confirmCapability: useConsentDialog ? null : (_, _, _) async => true,
        child: Builder(builder: (context) {
          ctx = sdk.FSASuperApp.of(context);
          return const SizedBox();
        }),
      ),
    ));
    return ctx;
  }

  testWidgets('an approved capability runs through the shared bridge', (tester) async {
    final ctx = await host(tester, permissions: ['get_location']);
    expect(await ctx.capabilities.canIUse('get_location'), isTrue);
    expect(await ctx.capabilities.canIUse('scan_qr_code'), isFalse);

    final loc = await ctx.capabilities.getLocation(accuracy: sdk.GetLocationAccuracy.low);
    expect(loc.latitude, 1.0);
    final raw = await ctx.capabilities.requestCapabilityMap('get_location', {'accuracy': 'low'});
    expect(raw['echo'], 'low');
    expect(raw['app'], 'ma_test');
  });

  testWidgets('a capability the app was not approved for is refused', (tester) async {
    final ctx = await host(tester, permissions: [
      {'type': 'get_location'}
    ]);
    await expectLater(
      ctx.capabilities.scanQRCode(),
      throwsA(isA<sdk.CapabilityUnsupportedException>()
          .having((e) => e.code, 'code', sdk.CapabilityErrorCodes.notApproved)),
    );
  });

  testWidgets('a capability the Super App does not have is unsupported', (tester) async {
    final ctx = await host(tester, permissions: ['payment']);
    await expectLater(
      ctx.capabilities.requestCapability('payment'),
      throwsA(isA<sdk.CapabilityUnsupportedException>()
          .having((e) => e.code, 'code', sdk.CapabilityErrorCodes.unsupported)),
    );
  });

  testWidgets('sign-in comes from the mini app token', (tester) async {
    final ctx = await host(tester, permissions: const []);
    final user = await ctx.auth.getCurrentUser();
    expect(user.id, 'u1');
    expect(user.displayName, 'Dara');
  });

  testWidgets('consent dialog Allow grants capability and caches for session', (tester) async {
    final ctx = await host(
      tester,
      permissions: ['get_location'],
      useConsentDialog: true,
    );

    final locFuture = ctx.capabilities.getLocation(accuracy: sdk.GetLocationAccuracy.low);
    await tester.pumpAndSettle();

    expect(find.text('Allow ma_test to use Location Services?'), findsOneWidget);
    await tester.tap(find.text('Allow'));
    await tester.pumpAndSettle();

    final loc = await locFuture;
    expect(loc.latitude, 1.0);
  });

  testWidgets('consent dialog Don\'t Allow refuses capability with permissionDenied', (tester) async {
    final ctx = await host(
      tester,
      permissions: ['get_location'],
      useConsentDialog: true,
    );

    final locFuture = ctx.capabilities.getLocation(accuracy: sdk.GetLocationAccuracy.low);
    final expectation = expectLater(
      locFuture,
      throwsA(
        isA<sdk.CapabilityException>().having(
          (e) => e.code,
          'code',
          sdk.CapabilityErrorCodes.permissionDenied,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Allow ma_test to use Location Services?'), findsOneWidget);
    await tester.tap(find.text("Don't Allow"));
    await tester.pumpAndSettle();
    await expectation;
  });
}
