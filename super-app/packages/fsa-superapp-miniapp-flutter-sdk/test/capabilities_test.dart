import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart';

void main() {
  group('SuperAppCapabilities', () {
    late List<(String, Map<String, dynamic>)> calls;
    late Map<String, Object?> reply;

    SuperAppCapabilities caps() => SuperAppCapabilities(
          supportedCapabilities: const ['get_location', 'secure_storage'],
          invoke: (key, params) async {
            calls.add((key, params));
            return reply;
          },
        );

    setUp(() {
      calls = [];
      reply = {'ok': true, 'data': <String, Object?>{}};
    });

    test('canIUse uses the Super App key rules', () async {
      expect(await caps().canIUse('Get Location'), isTrue);
      expect(await caps().canIUse('scan_qr_code'), isFalse);
    });

    test('typed call sends the contract params and parses the result', () async {
      reply = {
        'ok': true,
        'data': {'latitude': 11.5, 'longitude': 104.9, 'accuracy': 5, 'altitude': 0, 'timestamp': 't'},
      };
      final r = await caps().getLocation(accuracy: GetLocationAccuracy.balanced);
      expect(calls.single.$1, 'get_location');
      expect(calls.single.$2, {'accuracy': 'balanced'});
      expect(r.latitude, 11.5);
      expect(r.accuracy, 5.0);
    });

    test('secure storage helpers', () async {
      reply = {'ok': true, 'data': {'value': 'v'}};
      expect(await caps().getSecureStorage('k'), 'v');
      expect(calls.single.$1, 'secure_storage');
      expect(calls.single.$2, {'action': 'get', 'key': 'k'});
    });

    test('not approved -> CapabilityUnsupportedException with the code', () async {
      reply = {
        'ok': false,
        'error': {'code': 'CAPABILITY_NOT_APPROVED', 'message': 'no', 'supportedCapabilities': ['get_location']},
      };
      await expectLater(
        caps().scanQRCode(),
        throwsA(isA<CapabilityUnsupportedException>()
            .having((e) => e.code, 'code', CapabilityErrorCodes.notApproved)
            .having((e) => e.supportedCapabilities, 'supported', ['get_location'])),
      );
    });

    test('other failures -> CapabilityException with the code', () async {
      reply = {'ok': false, 'error': {'code': 'CANCELLED', 'message': 'closed'}};
      await expectLater(
        caps().scanQRCode(),
        throwsA(isA<CapabilityException>().having((e) => e.code, 'code', CapabilityErrorCodes.cancelled)),
      );
    });
  });

  testWidgets('sandbox runner answers with the contract samples', (tester) async {
    late MiniAppContext ctx;
    await tester.pumpWidget(FSAMiniAppSandboxRunner(
      mockCapabilities: const ['scan_qr_code', 'secure_storage'],
      miniApp: Builder(builder: (context) {
        ctx = FSASuperApp.of(context);
        return const SizedBox();
      }),
    ));
    final scan = await ctx.capabilities.scanQRCode();
    expect(scan.value, capabilityExamples['scan_qr_code']!['value']);
    await ctx.capabilities.setSecureStorage('a', 'b');
    expect(await ctx.capabilities.getSecureStorage('a'), 'b');
    await expectLater(ctx.capabilities.getLocation(), throwsA(isA<CapabilityUnsupportedException>()));
    final user = await ctx.auth.getCurrentUser();
    expect(user.id, 'mock_user_001');
  });
}
