import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/locale_controller.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/platform/avatar_picker.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/platform/share_service.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/presentation/account_screen.dart';
import 'package:mobile_super_app/features/account/presentation/legal_document_screen.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'fake_adapter.dart';
import 'l10n.dart';

class FakeExternalLauncher implements ExternalLauncher {
  final opened = <Uri>[];
  bool result = true;
  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return result;
  }
}

class FakeShareService implements ShareService {
  final shared = <String>[];

  /// When set, [shareText] throws it instead of recording the text.
  Object? error;

  @override
  Future<void> shareText(String text, {String? subject}) async {
    if (error != null) throw error!;
    shared.add(text);
  }
}

Map<String, Object?> profileJson({
  String name = 'Ann',
  String? honorific = 'MRS',
  String? position = 'Officer',
  String? unit = 'Non-Bank Financial Services Authority',
  String? staffId = '1870200369',
  String? avatarVersion,
}) =>
    {
      'id': 'user-1', 'email': 'a@b.co', 'name': name, 'emailVerified': true,
      'createdAt': '2026-01-01T00:00:00.000Z', 'status': 'ACTIVE', 'honorific': honorific,
      'position': position, 'organizationUnit': unit, 'staffId': staffId,
      'avatarVersion': avatarVersion,
    };

class FakeAvatarPicker implements AvatarPicker {
  PickedImage? next;
  AvatarSource? lastSource;

  /// When set, [pick] throws it (e.g. a denied camera permission).
  Object? error;

  @override
  Future<PickedImage?> pick(AvatarSource source) async {
    lastSource = source;
    if (error != null) throw error!;
    return next;
  }
}

class AccountHarness {
  AccountHarness(this.container, this.launcher, this.share, this.picker, this.kv, this.router);
  final ProviderContainer container;
  final FakeExternalLauncher launcher;
  final FakeShareService share;
  final FakeAvatarPicker picker;
  final InMemoryKeyValueStore kv;
  final GoRouter router;
}

/// Pumps [home] (default: AccountScreen) at '/' with the account routes,
/// a signed-in session and every platform dependency faked.
Future<AccountHarness> pumpAccount(
  WidgetTester tester,
  FakeAdapter adapter, {
  Widget? home,
  Locale locale = testLocale,
  Size size = const Size(400, 900),
  double textScale = 1.0,
  List<Override> overrides = const [],
  Future<void> Function(ProviderContainer c)? beforePump,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final launcher = FakeExternalLauncher();
  final share = FakeShareService();
  final picker = FakeAvatarPicker();
  final kv = InMemoryKeyValueStore({AppPreferences.localeKey: locale.languageCode});
  final container = ProviderContainer(overrides: [
    keyValueStoreProvider.overrideWithValue(kv),
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(adapter),
    appVersionProvider.overrideWith((ref) async => const AppVersion('1.0.6', '12')),
    externalLauncherProvider.overrideWithValue(launcher),
    shareServiceProvider.overrideWithValue(share),
    avatarPickerProvider.overrideWithValue(picker),
    legalWebViewBuilderProvider.overrideWithValue((url) => Text('webview:$url')),
    ...overrides,
  ]);
  addTearDown(container.dispose);
  await container.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson()));
  if (beforePump != null) await beforePump(container);
  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, _) => Scaffold(body: home ?? const AccountScreen())),
    ...accountRoutes,
  ]);
  addTearDown(router.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: Consumer(
      builder: (context, ref, _) => MaterialApp.router(
        locale: ref.watch(localeProvider),
        supportedLocales: l10nLocales,
        localizationsDelegates: l10nDelegates,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        routerConfig: router,
      ),
    ),
  ));
  await settle(tester);
  return AccountHarness(container, launcher, share, picker, kv, router);
}

/// A few frames for fake HTTP round-trips and route transitions
/// (pumpAndSettle can spin on progress indicators).
Future<void> settle(WidgetTester tester, [int frames = 12]) async {
  for (var i = 0; i < frames; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}
