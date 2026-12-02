import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/cards/card_routes.dart';
import 'package:mobile_super_app/features/cards/presentation/card_scanner_screen.dart';

import 'support/fake_adapter.dart';
import 'support/l10n.dart';

/// The native camera, as mobile_scanner's method channel behaves: a stop or
/// dispose sent before the start has replied does nothing.
class _FakeCameraPlatform extends MobileScannerPlatform {
  final calls = <String>[];
  final startGate = Completer<void>();
  bool running = false;
  bool _started = false;

  @override
  Stream<BarcodeCapture?> get barcodesStream => const Stream.empty();

  @override
  Stream<TorchState> get torchStateStream => const Stream.empty();

  @override
  Stream<double> get zoomScaleStateStream => const Stream.empty();

  @override
  Widget buildCameraView() => const ColoredBox(color: Colors.black);

  @override
  Future<MobileScannerViewAttributes> start(StartOptions startOptions) async {
    calls.add('start');
    await startGate.future;
    _started = running = true;
    calls.add('started');
    return const MobileScannerViewAttributes(
      cameraDirection: CameraFacing.back,
      currentTorchMode: TorchState.off,
      size: Size(640, 480),
    );
  }

  @override
  Future<void> stop() async {
    calls.add('stop');
    if (_started) running = false;
  }

  @override
  Future<void> pause() async {
    calls.add('pause');
    if (_started) running = false;
  }

  @override
  Future<void> dispose() async {
    calls.add('dispose');
    if (_started) running = false;
  }
}

Future<_FakeCameraPlatform> _openScanner(WidgetTester tester) async {
  final platform = _FakeCameraPlatform();
  final original = MobileScannerPlatform.instance;
  MobileScannerPlatform.instance = platform;
  addTearDown(() => MobileScannerPlatform.instance = original);
  final c = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(InMemoryKeyValueStore()),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
  ]);
  addTearDown(c.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: c,
    child: MaterialApp.router(
      locale: testLocale,
      supportedLocales: l10nLocales,
      localizationsDelegates: l10nDelegates,
      routerConfig: GoRouter(routes: [
        GoRoute(
          path: '/',
          builder: (context, _) => Scaffold(
            body: Center(child: TextButton(onPressed: () => context.push(CardRoutes.scan), child: const Text('open'))),
          ),
        ),
        ...cardRoutes,
      ]),
    ),
  ));
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  expect(find.byType(CardScannerScreen), findsOneWidget);
  return platform;
}

void main() {
  testWidgets('closing the scanner while the camera is starting stops it once started', (tester) async {
    final platform = await _openScanner(tester);
    expect(platform.calls, ['start']);
    await tester.tap(find.byType(CloseButton));
    await tester.pumpAndSettle();
    platform.startGate.complete();
    await tester.pumpAndSettle();
    expect(platform.running, isFalse, reason: '${platform.calls}');
    expect(platform.calls.indexOf('stop'), greaterThan(platform.calls.indexOf('started')));
  });

  testWidgets('closing a running scanner stops and releases the camera', (tester) async {
    final platform = await _openScanner(tester);
    platform.startGate.complete();
    await tester.pumpAndSettle();
    expect(platform.running, isTrue);
    await tester.tap(find.byType(CloseButton));
    await tester.pumpAndSettle();
    expect(platform.running, isFalse);
    expect(platform.calls, containsAllInOrder(['start', 'started', 'dispose']));
  });
}
