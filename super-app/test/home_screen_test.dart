import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/config/show_mocks.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/platform/share_service.dart';
import 'package:mobile_super_app/core/storage/tnc_store.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/catalog/data/cached_catalog.dart';
import 'package:mobile_super_app/features/cards/presentation/cards_tab.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';
import 'package:mobile_super_app/features/home/workspace/mini_app_widget_card.dart';
import 'package:mobile_super_app/features/home/workspace/widget_slot.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout_store.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_tile.dart';
import 'package:mobile_super_app/features/mini_apps/data/mock_mini_apps.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_icon.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_apps_tab.dart';

import 'support/account_harness.dart'
    show FakeExternalLauncher, FakeShareService, profileJson;
import 'support/catalog_fixture.dart';
import 'support/fake_adapter.dart';
import 'support/fake_home_widget_registry.dart';
import 'support/fake_tnc_store.dart';
import 'support/l10n.dart';
import 'support/pull_to_refresh.dart';

class _RecordingLauncher extends NativeSdkLauncher {
  _RecordingLauncher(this.status);
  final NativeSdkStatus status;
  final calls = <String>[];

  @override
  Future<NativeSdkResult> present({
    required String appId,
    required String userId,
    required String jwtToken,
    String? className,
  }) async {
    calls.add('$appId|$userId');
    return NativeSdkResult(status);
  }
}

Map<String, Object?> _page(List<Map<String, Object?>> items) => {
  'items': items,
  'total': items.length,
  'limit': 50,
  'offset': 0,
};

Future<ProviderContainer> _pumpHome(
  WidgetTester tester,
  FakeAdapter adapter, {
  NativeSdkLauncher? launcher,
  TncStore? tncStore,
  Size size = const Size(700, 900),
  double textScale = 1.0,
  bool useRouter = false,
  Locale locale = testLocale,
  bool signIn = true,
  bool showMocks = true,
  Future<void> Function(ProviderContainer c)? beforePump,
  HomeWidgetRegistry? homeWidgets,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(
    overrides: [
      tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
      httpAdapterProvider.overrideWithValue(adapter),
      tncStoreProvider.overrideWithValue(tncStore ?? InMemoryTncStore()),
      // The Account tab reads these; keep the platform channels out of the tests.
      appVersionProvider.overrideWith(
        (ref) async => const AppVersion('1.0.6', '12'),
      ),
      shareServiceProvider.overrideWithValue(FakeShareService()),
      externalLauncherProvider.overrideWithValue(FakeExternalLauncher()),
      // No token-exchange server here: mini apps get the mock token.
      miniAppTokenServiceProvider.overrideWith((ref) => MockMiniAppTokenService(ref, latency: Duration.zero)),
      showMocksProvider.overrideWithValue(showMocks),
      if (launcher != null)
        nativeSdkLauncherProvider.overrideWithValue(launcher),
      if (homeWidgets != null)
        homeWidgetRegistryProvider.overrideWithValue(homeWidgets),
    ],
  );
  addTearDown(container.dispose);
  if (signIn) {
    await container
        .read(sessionManagerProvider)
        .signIn(AuthSession.fromJson(sessionJson()));
  }
  if (beforePump != null) await beforePump(container);
  Widget scaleText(BuildContext context, Widget? child) => MediaQuery(
    data: MediaQuery.of(
      context,
    ).copyWith(textScaler: TextScaler.linear(textScale)),
    child: child!,
  );
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: useRouter
          ? MaterialApp.router(
              locale: locale,
              supportedLocales: l10nLocales,
              localizationsDelegates: l10nDelegates,
              builder: scaleText,
              routerConfig: GoRouter(
                routes: [
                  GoRoute(path: '/', builder: (_, _) => const HomeScreen()),
                  GoRoute(
                    path: '/miniapp/:appId',
                    builder: (_, s) => Scaffold(
                      body: Text('miniapp:${s.pathParameters['appId']}'),
                    ),
                  ),
                  ...miniAppRoutes,
                ],
              ),
            )
          : MaterialApp(
              locale: locale,
              supportedLocales: l10nLocales,
              localizationsDelegates: l10nDelegates,
              builder: scaleText,
              home: const HomeScreen(),
            ),
    ),
  );
  return container;
}

/// Name of the first mock app, which Home always shows after the real catalog.
final _firstMock = mockMiniApps.first.name;

/// Lets the fake HTTP round-trip finish (pumpAndSettle would spin on the
/// auto-playing carousel).
/// An empty catalog, and the regulators [keys] from `GET /mobile/regulators`.
FakeAdapter _emptyWithRegulators([List<String> keys = const ['ftc', 'irc']]) => FakeAdapter(
  (r) => r.path.endsWith('/mobile/regulators') ? regulatorsReply(keys) : FakeReply(200, _page([])),
);

Future<void> _load(WidgetTester tester, [int frames = 10]) async {
  for (var i = 0; i < frames; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

/// Removes the (autoplaying) carousel so no timers outlive the test.
Future<void> _dispose(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
}

void main() {
  testWidgets('loading state then catalog data', (tester) async {
    final adapter = FakeAdapter(
      (r) async => FakeReply(
        200,
        _page([
          {
            'id': '1',
            'appId': 'spa.booking',
            'name': 'Spa',
            'integrationMethod': 'NATIVE_SDK',
          },
          {
            'id': '2',
            'appId': 'shop',
            'name': 'Shop',
            'integrationMethod': 'WEBVIEW',
          },
        ]),
        const {},
        const Duration(milliseconds: 20),
      ),
    );
    await _pumpHome(tester, adapter);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump();
    expect(find.text('Spa'), findsOneWidget);
    expect(find.text('Shop'), findsOneWidget);
    expect(adapter.requests.first.authorization, 'Bearer access-1');
    await _dispose(tester);
  });

  testWidgets(
    'with mocks disabled (default SHOW_MOCKS=false), only real catalog apps show',
    (tester) async {
      await _pumpHome(
        tester,
        FakeAdapter(
          (r) => FakeReply(
            200,
            _page([
              {
                'id': '1',
                'appId': 'spa.booking',
                'name': 'Spa',
                'integrationMethod': 'NATIVE_SDK',
              },
            ]),
          ),
        ),
        showMocks: false,
      );
      await _load(tester);
      expect(find.text('Spa'), findsOneWidget);
      expect(find.text(_firstMock), findsNothing);
      await _dispose(tester);
    },
  );

  testWidgets(
    'with mocks disabled, an empty catalog shows the empty message, not mock apps',
    (tester) async {
      await _pumpHome(
        tester,
        FakeAdapter((r) => FakeReply(200, _page([]))),
        showMocks: false,
      );
      await _load(tester);
      expect(find.text(_firstMock), findsNothing);
      expect(find.text(l10nEn.homeNoMiniApps), findsOneWidget);
      await _dispose(tester);
    },
  );

  testWidgets(
    'an empty catalog shows just the mock apps, without the empty message',
    (tester) async {
      await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
      await _load(tester);
      expect(find.text(_firstMock), findsOneWidget);
      expect(find.text(l10nEn.homeNoMiniApps), findsNothing);
      await _dispose(tester);
    },
  );

  testWidgets(
    'Home shows eight apps at most: real catalog apps first, then mock apps fill the rest',
    (tester) async {
      await _pumpHome(
        tester,
        FakeAdapter(
          (r) => FakeReply(
            200,
            _page([
              {
                'id': '1',
                'appId': 'spa.booking',
                'name': 'Spa',
                'integrationMethod': 'NATIVE_SDK',
              },
            ]),
          ),
        ),
      );
      await _load(tester);
      final spa = tester.getTopLeft(find.text('Spa'));
      final mock = tester.getTopLeft(find.text(_firstMock));
      expect(spa.dy == mock.dy ? spa.dx < mock.dx : spa.dy < mock.dy, isTrue);
      for (final app in mockMiniApps.take(7)) {
        expect(find.text(app.name), findsOneWidget, reason: app.name);
      }
      expect(find.text(mockMiniApps[7].name), findsNothing);
      await _dispose(tester);
    },
  );

  testWidgets(
    'with eight or more real apps, Home shows only the first eight real ones',
    (tester) async {
      await _pumpHome(
        tester,
        FakeAdapter(
          (r) => FakeReply(
            200,
            _page([
              for (var i = 1; i <= 9; i++)
                {
                  'id': '$i',
                  'appId': 'app.$i',
                  'name': 'Real $i',
                  'integrationMethod': 'NATIVE_SDK',
                },
            ]),
          ),
        ),
      );
      await _load(tester);
      for (var i = 1; i <= 8; i++) {
        expect(find.text('Real $i'), findsOneWidget);
      }
      expect(find.text('Real 9'), findsNothing);
      expect(find.text(_firstMock), findsNothing);
      await _dispose(tester);
    },
  );

  testWidgets(
    'Home can be arranged only once the catalog has loaded, and not while searching',
    (tester) async {
      await _pumpHome(
        tester,
        FakeAdapter(
          (r) async => FakeReply(
            200,
            _page([]),
            const {},
            const Duration(milliseconds: 20),
          ),
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.byType(WidgetSlot, skipOffstage: false), findsOneWidget);
      expect(find.byType(LongPressDraggable<String>), findsNothing);
      // The catalog's spinner sits under the Mini apps header, below the slot.
      final header = tester.getRect(
        find.descendant(
          of: find.byType(CustomScrollView),
          matching: find.text(l10nEn.homeMiniAppsSection),
        ),
      );
      expect(
        tester.getRect(find.byType(WidgetSlot, skipOffstage: false)).bottom,
        lessThanOrEqualTo(header.top),
      );
      expect(
        tester.getRect(find.byType(CircularProgressIndicator)).top,
        greaterThanOrEqualTo(header.bottom),
      );
      await _load(tester);
      expect(find.byType(LongPressDraggable<String>), findsWidgets);

      await tester.enterText(find.byType(TextField), 'claim');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _load(tester);
      expect(find.byType(WidgetSlot, skipOffstage: false), findsNothing);
      expect(find.byType(LongPressDraggable<String>), findsNothing);
      await _dispose(tester);
    },
  );

  testWidgets(
    'the Widget Slot sits above the Mini apps header; searching keeps the header, without the slot',
    (tester) async {
      // "Mini apps" is also a bottom-nav label: look inside Home's scroll view.
      final sectionHeader = find.descendant(
        of: find.byType(CustomScrollView),
        matching: find.text(l10nEn.homeMiniAppsSection),
      );
      await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
      await _load(tester);
      final slot = tester.getRect(find.byType(WidgetSlot, skipOffstage: false));
      final header = tester.getRect(sectionHeader);
      final firstTile = tester.getRect(find.text(_firstMock));
      expect(slot.bottom, lessThanOrEqualTo(header.top));
      expect(header.bottom, lessThanOrEqualTo(firstTile.top));

      await tester.enterText(find.byType(TextField), 'claim');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _load(tester);
      expect(find.byType(WidgetSlot, skipOffstage: false), findsNothing);
      expect(sectionHeader, findsOneWidget);
      await _dispose(tester);
    },
  );

  testWidgets("Home restores the user's saved layout", (tester) async {
    await _pumpHome(
      tester,
      FakeAdapter(
        (r) => FakeReply(
          200,
          _page([
            {
              'id': '1',
              'appId': 'hr',
              'name': 'HR Mini App',
              'integrationMethod': 'FLUTTER_PACKAGE',
              'widget': {'widgetClass': 'HrHomeWidget'},
            },
          ]),
        ),
      ),
      tncStore: InMemoryTncStore({'hr'}),
      homeWidgets: FakeHomeWidgetRegistry({
        'hr': (c, onOpen) => const Text('HR WIDGET'),
      }),
      beforePump: (c) => c
          .read(workspaceLayoutStoreProvider)
          .write('user-1', const WorkspaceLayout(widgetAppId: 'hr')),
    );
    await _load(tester);
    expect(find.text('HR WIDGET'), findsOneWidget);
    expect(find.byType(MiniAppWidgetCard), findsNothing);
    // The widget app leaves the grid, so the ninth app backfills Home's eighth cell.
    expect(find.text(mockMiniApps[7].name), findsOneWidget);
    await _dispose(tester);
  });

  testWidgets('a saved layout with an app that has no Home widget in the slot shows it in the grid', (
    tester,
  ) async {
    await _pumpHome(
      tester,
      FakeAdapter((r) => FakeReply(200, _page([]))),
      beforePump: (c) => c
          .read(workspaceLayoutStoreProvider)
          .write('user-1', WorkspaceLayout(widgetAppId: mockMiniApps.first.appId)),
    );
    await _load(tester);
    expect(find.byType(MiniAppWidgetCard), findsNothing);
    // The slot is empty, so hidden.
    expect(find.text(l10nEn.homeWidgetSlotHint), findsNothing);
    expect(find.text(_firstMock), findsOneWidget);
    await _dispose(tester);
  });

  testWidgets('a mock app says it is coming soon and never launches', (
    tester,
  ) async {
    final launcher = _RecordingLauncher(NativeSdkStatus.completed);
    await _pumpHome(
      tester,
      FakeAdapter((r) => FakeReply(200, _page([]))),
      launcher: launcher,
      useRouter: true,
    );
    await _load(tester);
    await tester.tap(find.text(_firstMock));
    await _load(tester);
    expect(find.widgetWithText(SnackBar, l10nEn.comingSoon), findsOneWidget);
    expect(find.text('Agree & Open'), findsNothing);
    expect(launcher.calls, isEmpty);
    expect(find.byType(HomeScreen), findsOneWidget);
    await _dispose(tester);
  });

  testWidgets('search also filters the mock apps', (tester) async {
    await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
    await _load(tester);
    Future<void> search(String text) async {
      await tester.enterText(find.byType(TextField), text);
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _load(tester);
    }

    final claims = mockMiniApps.firstWhere(
      (a) => a.appId == 'mock.insurance-claims',
    );
    await search('CLAIM');
    expect(find.text(claims.name), findsOneWidget);
    expect(find.text(_firstMock), findsNothing);

    await search('zzz');
    expect(find.text(l10nEn.homeNoSearchResults), findsOneWidget);
    await _dispose(tester);
  });

  Future<void> scrollToRegulators(WidgetTester tester) =>
      tester.scrollUntilVisible(
        find.text(l10nEn.homeRegulatorsSection),
        300,
        scrollable: find
            .descendant(
              of: find.byType(CustomScrollView),
              matching: find.byType(Scrollable),
            )
            .first,
      );

  testWidgets('signed in, Home has no CamDigiKey sign-in card', (tester) async {
    await _pumpHome(tester, _emptyWithRegulators());
    await _load(tester);
    await scrollToRegulators(tester);
    expect(find.text(l10nEn.homeRegulatorsSection), findsOneWidget);
    expect(find.text(l10nEn.homeServicesTitle), findsNothing);
    expect(find.text(l10nEn.homeCamDigiKeyButton), findsNothing);
    await _dispose(tester);
  });

  testWidgets(
    'signed out, the CamDigiKey card is still there for a future guest Home',
    (tester) async {
      await _pumpHome(tester, _emptyWithRegulators(), signIn: false);
      await _load(tester);
      await scrollToRegulators(tester);
      expect(find.text(l10nEn.homeServicesTitle), findsOneWidget);
      expect(find.text(l10nEn.homeCamDigiKeyButton), findsOneWidget);
      await _dispose(tester);
    },
  );

  testWidgets('the Regulators section lists the backend regulators; tapping one opens its mini apps',
      (tester) async {
    await _pumpHome(tester, _emptyWithRegulators(['ftc', 'irc', 'serc']), useRouter: true);
    await _load(tester);
    await scrollToRegulators(tester);
    for (final k in ['ftc', 'irc', 'serc']) {
      expect(find.byKey(ValueKey('homeRegulator:$k')), findsOneWidget, reason: k);
    }
    // To the bottom, clear of the bottom navigation bar.
    await tester.drag(find.byType(CustomScrollView).first, const Offset(0, -3000));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('homeRegulator:irc')));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.regulatorNameIrc), findsWidgets);
    expect(find.text(l10nEn.regulatorAppsEmpty), findsOneWidget);
    await _dispose(tester);
  });

  testWidgets('with no regulator list, Home has no Regulators section', (tester) async {
    await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
    await _load(tester);
    // To the bottom, where the section would be.
    await tester.drag(find.byType(CustomScrollView).first, const Offset(0, -3000));
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.homeRegulatorsSection), findsNothing);
    await _dispose(tester);
  });

  testWidgets('See more opens the Mini apps tab', (tester) async {
    await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
    await _load(tester);
    await tester.tap(find.text(l10nEn.homeSeeMore));
    await _load(tester);
    expect(
      tester
          .widget<BottomNavigationBar>(find.byType(BottomNavigationBar))
          .currentIndex,
      1,
    );
    expect(find.byType(MiniAppsTab), findsOneWidget);
    await _dispose(tester);
  });

  testWidgets('the bottom nav is green with white items', (tester) async {
    await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
    await _load(tester);
    final nav = tester.widget<BottomNavigationBar>(
      find.byType(BottomNavigationBar),
    );
    expect(nav.backgroundColor, HomeScreen.primaryGreen);
    expect(nav.selectedItemColor, Colors.white);
    expect(nav.unselectedItemColor, Colors.white.withValues(alpha: 0.7));
    await _dispose(tester);
  });

  testWidgets(
    "Home uses the shared header; tiles show each app's own icon and name in the app language",
    (tester) async {
      await _pumpHome(
        tester,
        FakeAdapter((r) => FakeReply(200, _page([]))),
        locale: const Locale('km'),
      );
      await _load(tester);
      final first = mockMiniApps.first;
      expect(find.byType(FsaSliverAppBar), findsOneWidget);
      expect(find.text(first.nameKm!), findsOneWidget);
      expect(find.byIcon(miniAppOwnIcon(first.appId)!.$1), findsOneWidget);
      await _dispose(tester);
    },
  );

  testWidgets('a failed catalog is hidden while mock apps fill Home', (
    tester,
  ) async {
    await _pumpHome(
      tester,
      FakeAdapter((r) => FakeReply(500, {'message': 'boom'})),
    );
    await _load(tester);
    expect(find.text(_firstMock), findsOneWidget);
    expect(
      find.text('The server had a problem. Please try again later.'),
      findsNothing,
    );
    expect(find.text('Retry'), findsNothing);
    // Not editable: a mock-only list must never overwrite the saved order.
    expect(find.byType(LongPressDraggable<String>), findsNothing);
    await _dispose(tester);
  });

  testWidgets(
    'with no mock app to show, a failed catalog shows the error and Retry recovers',
    (tester) async {
      var fail = true;
      final adapter = FakeAdapter(
        (r) => fail
            ? FakeReply(500, {'message': 'boom'})
            : FakeReply(
                200,
                _page([
                  {
                    'id': '1',
                    'appId': 'a',
                    'name': 'Recovered',
                    'integrationMethod': 'NATIVE_SDK',
                  },
                ]),
              ),
      );
      await _pumpHome(tester, adapter);
      await _load(tester);
      await tester.enterText(find.byType(TextField), 'zzz');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _load(tester);
      expect(
        find.text('The server had a problem. Please try again later.'),
        findsOneWidget,
      );
      fail = false;
      await tester.tap(find.text('Retry'));
      await _load(tester);
      expect(find.text('Recovered'), findsOneWidget);
      await _dispose(tester);
    },
  );

  testWidgets(
    'tapping NATIVE_SDK asks for consent, then launches with appId and user id',
    (tester) async {
      final launcher = _RecordingLauncher(NativeSdkStatus.unavailable);
      final adapter = FakeAdapter(
        (r) => FakeReply(
          200,
          _page([
            {
              'id': '1',
              'appId': 'spa.booking',
              'name': 'Spa',
              'integrationMethod': 'NATIVE_SDK',
            },
          ]),
        ),
      );
      await _pumpHome(tester, adapter, launcher: launcher);
      await _load(tester);
      await tester.tap(find.text('Spa'));
      await _load(tester);
      expect(find.text('Agree & Open'), findsOneWidget);
      await tester.tap(find.text('Agree & Open'));
      await _load(tester);
      expect(launcher.calls, ['spa.booking|user-1']);
      expect(
        find.text("This service isn't available in this app version yet"),
        findsOneWidget,
      );
      await _dispose(tester);
    },
  );

  testWidgets(
    'consent sheet gates the launch until accepted, then is remembered',
    (tester) async {
      final launcher = _RecordingLauncher(NativeSdkStatus.completed);
      final store = InMemoryTncStore();
      final adapter = FakeAdapter(
        (r) => FakeReply(
          200,
          _page([
            {
              'id': '1',
              'appId': 'spa.booking',
              'name': 'Spa',
              'integrationMethod': 'NATIVE_SDK',
              'termsAndConditions': 'Be nice.',
            },
          ]),
        ),
      );
      await _pumpHome(tester, adapter, launcher: launcher, tncStore: store);
      await _load(tester);

      await tester.tap(find.text('Spa'));
      await _load(tester);
      expect(find.text('Agree & Open'), findsOneWidget);
      expect(launcher.calls, isEmpty);

      await tester.tap(find.text('Decline'));
      await _load(tester);
      expect(launcher.calls, isEmpty);
      expect(await store.hasAccepted('spa.booking'), isFalse);

      await tester.tap(find.text('Spa'));
      await _load(tester);
      await tester.tap(find.text('Agree & Open'));
      await _load(tester);
      expect(launcher.calls, ['spa.booking|user-1']);
      expect(await store.hasAccepted('spa.booking'), isTrue);

      await tester.tap(find.text('Spa'));
      await _load(tester);
      expect(find.text('Agree & Open'), findsNothing);
      expect(launcher.calls, hasLength(2));
      await _dispose(tester);
    },
  );

  testWidgets(
    'non-native integration requires consent and does not launch native SDK',
    (tester) async {
      final launcher = _RecordingLauncher(NativeSdkStatus.completed);
      final adapter = FakeAdapter(
        (r) => FakeReply(
          200,
          _page([
            {
              'id': '2',
              'appId': 'shop',
              'name': 'Shop',
              'integrationMethod': 'WEBVIEW',
            },
          ]),
        ),
      );
      await _pumpHome(tester, adapter, launcher: launcher, useRouter: true);
      await _load(tester);
      await tester.tap(find.text('Shop'));
      await _load(tester);
      expect(find.text('Agree & Open'), findsOneWidget);
      await tester.tap(find.text('Agree & Open'));
      await _load(tester);
      expect(launcher.calls, isEmpty);
      await _dispose(tester);
    },
  );

  testWidgets(
    'offline: shows the cached catalog with "Last updated" and blocks launching',
    (tester) async {
      final launcher = _RecordingLauncher(NativeSdkStatus.completed);
      final adapter = FakeAdapter(
        (r) => throw DioException.connectionError(
          requestOptions: RequestOptions(path: r.path),
          reason: 'down',
        ),
      );
      await _pumpHome(
        tester,
        adapter,
        launcher: launcher,
        beforePump: (c) async {
          await c
              .read(cacheStoreProvider)
              .write(
                'user-1',
                CachedCatalog.cacheKey,
                _page([
                  {
                    'id': '1',
                    'appId': 'spa.booking',
                    'name': 'Spa',
                    'integrationMethod': 'NATIVE_SDK',
                  },
                ]),
              );
        },
      );
      await _load(tester);
      expect(find.text('Spa'), findsOneWidget);
      expect(find.textContaining('Last updated'), findsOneWidget);
      // Slot, then the Mini apps header, then the hint (it dates the catalog, not the widget), then the grid.
      final header = tester.getRect(
        find.descendant(
          of: find.byType(CustomScrollView),
          matching: find.text(l10nEn.homeMiniAppsSection),
        ),
      );
      final hint = tester.getRect(find.textContaining('Last updated'));
      expect(
        tester.getRect(find.byType(WidgetSlot, skipOffstage: false)).bottom,
        lessThanOrEqualTo(header.top),
      );
      expect(header.bottom, lessThanOrEqualTo(hint.top));
      expect(
        hint.bottom,
        lessThanOrEqualTo(tester.getRect(find.text('Spa')).top),
      );
      await tester.tap(find.text('Spa'));
      await _load(tester);
      expect(find.text(l10nEn.offlineOpenMiniApp), findsOneWidget);
      expect(find.text('Agree & Open'), findsNothing);
      expect(launcher.calls, isEmpty);
      await _dispose(tester);
    },
  );

  testWidgets(
    'offline tap re-probes the catalog; a success clears the offline state',
    (tester) async {
      var down = true;
      final adapter = FakeAdapter((r) {
        if (down) {
          throw DioException.connectionError(
            requestOptions: RequestOptions(path: r.path),
            reason: 'down',
          );
        }
        return FakeReply(
          200,
          _page([
            {
              'id': '1',
              'appId': 'spa.booking',
              'name': 'Spa',
              'integrationMethod': 'NATIVE_SDK',
            },
          ]),
        );
      });
      final c = await _pumpHome(
        tester,
        adapter,
        beforePump: (c) async {
          await c
              .read(cacheStoreProvider)
              .write(
                'user-1',
                CachedCatalog.cacheKey,
                _page([
                  {
                    'id': '1',
                    'appId': 'spa.booking',
                    'name': 'Spa',
                    'integrationMethod': 'NATIVE_SDK',
                  },
                ]),
              );
        },
      );
      await _load(tester);
      expect(c.read(networkStatusProvider), NetworkState.offline);
      final before = adapter.count('/mobile/mini-apps');

      down =
          false; // the backend is reachable again, but no connectivity event fires
      await tester.tap(find.text('Spa'));
      await _load(tester);

      expect(find.text(l10nEn.offlineOpenMiniApp), findsOneWidget);
      expect(adapter.count('/mobile/mini-apps'), greaterThan(before));
      expect(c.read(networkStatusProvider), NetworkState.online);
      await _dispose(tester);
    },
  );

  testWidgets('home renders Khmer labels by locale', (tester) async {
    await _pumpHome(
      tester,
      FakeAdapter((r) => FakeReply(200, _page([]))),
      locale: const Locale('km'),
    );
    await _load(tester);
    expect(find.text(l10nKm.navHome), findsOneWidget);
    expect(find.text(l10nKm.homeSeeMore), findsOneWidget);
    expect(find.text(mockMiniApps.first.nameKm!), findsOneWidget);
    await _dispose(tester);
  });

  testWidgets(
    'the Account tab (and the app-bar icon) opens the account screen; sign out works',
    (tester) async {
      final adapter = FakeAdapter(
        (r) => r.path == '/mobile/auth/logout'
            ? FakeReply(204)
            : FakeReply(200, _page([])),
      );
      final c = await _pumpHome(tester, adapter);
      await _load(tester);
      await tester.tap(find.byTooltip('Account'));
      await _load(tester);
      expect(find.text(l10nEn.accountSecurity), findsOneWidget);
      expect(find.text(l10nEn.appVersionLabel('1.0.6')), findsOneWidget);
      await tester.tap(find.text(l10nEn.signOut));
      await _load(tester);
      await tester.tap(find.widgetWithText(FilledButton, l10nEn.signOut));
      await _load(tester);
      expect(c.read(sessionManagerProvider).status, SessionStatus.signedOut);
      expect(adapter.count('/mobile/auth/logout'), 1);
      await _dispose(tester);
    },
  );

  testWidgets(
    'the Account tab is built lazily; Home keeps its state and does not refetch on return',
    (tester) async {
      final adapter = FakeAdapter(
        (r) => r.path == '/mobile/me'
            ? FakeReply(200, profileJson())
            : FakeReply(200, _page([])),
      );
      await _pumpHome(tester, adapter);
      await _load(tester);
      expect(adapter.count('/mobile/me'), 0);
      expect(find.text(l10nEn.accountSecurity), findsNothing);
      // Home state that must survive a round trip to the Account tab.
      await tester.enterText(find.byType(TextField), 'spa');
      final catalogRequests = adapter.count('/mobile/mini-apps');
      expect(catalogRequests, greaterThan(0));

      await tester.tap(find.text(l10nEn.navAccount));
      await _load(tester);
      expect(adapter.count('/mobile/me'), 1);
      expect(find.text(l10nEn.accountSecurity), findsOneWidget);

      await tester.tap(find.text(l10nEn.navHome));
      await _load(tester);
      expect(find.text(l10nEn.accountSecurity), findsNothing);
      expect(find.text(_firstMock), findsOneWidget);
      expect(find.text('spa'), findsOneWidget);
      expect(adapter.count('/mobile/mini-apps'), catalogRequests);
      expect(adapter.count('/mobile/me'), 1);
      await _dispose(tester);
    },
  );

  testWidgets(
    'system back on the Account tab goes to the Home tab instead of leaving',
    (tester) async {
      final adapter = FakeAdapter(
        (r) => r.path == '/mobile/me'
            ? FakeReply(200, profileJson())
            : FakeReply(200, _page([])),
      );
      await _pumpHome(tester, adapter);
      await _load(tester);
      await tester.tap(find.text(l10nEn.navAccount));
      await _load(tester);
      expect(find.text(l10nEn.accountSecurity), findsOneWidget);

      await tester.binding.handlePopRoute();
      await _load(tester);
      expect(
        tester
            .widget<BottomNavigationBar>(find.byType(BottomNavigationBar))
            .currentIndex,
        0,
      );
      expect(find.text(l10nEn.accountSecurity), findsNothing);
      expect(find.text(_firstMock), findsOneWidget);
      // On Home itself, back is not intercepted (the system may leave the app).
      final scope = tester.widget<PopScope>(
        find.ancestor(
          of: find.byType(BottomNavigationBar),
          matching: find.byWidgetPredicate((w) => w is PopScope),
        ),
      );
      expect(scope.canPop, isTrue);
      await _dispose(tester);
    },
  );

  testWidgets(
    'the Mini apps and Cards tabs are built on first visit, kept, and back returns Home',
    (tester) async {
      await _pumpHome(tester, FakeAdapter((r) => FakeReply(200, _page([]))));
      await _load(tester);
      int tab() => tester
          .widget<BottomNavigationBar>(find.byType(BottomNavigationBar))
          .currentIndex;
      Future<void> tapNav(String label) async {
        await tester.tap(
          find.descendant(
            of: find.byType(BottomNavigationBar),
            matching: find.text(label),
          ),
        );
        await _load(tester);
      }

      expect(find.byType(MiniAppsTab, skipOffstage: false), findsNothing);
      expect(find.byType(CardsTab, skipOffstage: false), findsNothing);

      await tapNav(l10nEn.navMiniApps);
      expect(tab(), 1);
      expect(find.byType(MiniAppsTab), findsOneWidget);

      await tapNav(l10nEn.navCards);
      expect(tab(), 2);
      expect(find.byType(CardsTab), findsOneWidget);
      expect(find.byType(MiniAppsTab), findsNothing);
      expect(find.byType(MiniAppsTab, skipOffstage: false), findsOneWidget);

      await tester.binding.handlePopRoute();
      await _load(tester);
      expect(tab(), 0);
      expect(find.text(_firstMock), findsOneWidget);
      await _dispose(tester);
    },
  );

  group('pull to refresh', () {
    Map<String, Object?> app(String appId, String name) =>
        {'id': appId, 'appId': appId, 'name': name, 'integrationMethod': 'NATIVE_SDK'};

    testWidgets('refetches the catalog and the regulators: a newly approved app appears', (tester) async {
      var items = [app('spa', 'Spa')];
      final adapter = FakeAdapter(
        (r) => r.path.endsWith('/mobile/regulators') ? regulatorsReply(['ftc']) : FakeReply(200, _page(items)),
      );
      await _pumpHome(tester, adapter);
      await _load(tester);
      expect(find.text('Shop'), findsNothing);

      items = [app('spa', 'Spa'), app('shop', 'Shop')];
      await pullDown(tester);
      await _load(tester, 40);
      expect(find.text('Spa'), findsOneWidget);
      expect(find.text('Shop'), findsOneWidget);
      expect(adapter.count('/mobile/mini-apps'), 2);
      expect(adapter.count('/mobile/regulators'), 2);
      await _dispose(tester);
    }, variant: bothPlatforms);

    testWidgets('rebuilds the Widget Slot widget, so it loads its data again', (tester) async {
      var mounts = 0;
      await _pumpHome(
        tester,
        FakeAdapter(
          (r) => FakeReply(
            200,
            _page([
              {
                'id': '1',
                'appId': 'hr',
                'name': 'HR Mini App',
                'integrationMethod': 'FLUTTER_PACKAGE',
                'widget': {'widgetClass': 'HrHomeWidget'},
              },
            ]),
          ),
        ),
        tncStore: InMemoryTncStore({'hr'}),
        homeWidgets: FakeHomeWidgetRegistry({'hr': (c, onOpen) => _MountCounter(onMount: () => mounts++)}),
        beforePump: (c) => c.read(workspaceLayoutStoreProvider).write('user-1', const WorkspaceLayout(widgetAppId: 'hr')),
      );
      await _load(tester);
      expect(find.text('mounted'), findsOneWidget);
      final before = mounts;

      await pullDown(tester);
      await _load(tester, 40);
      expect(find.text('mounted'), findsOneWidget);
      expect(mounts, before + 1);
      await _dispose(tester);
    });

    testWidgets('while searching, refetches the search results', (tester) async {
      final adapter = FakeAdapter((r) => FakeReply(200, _page([app('claims', 'Claims')])));
      await _pumpHome(tester, adapter);
      await _load(tester);
      await tester.enterText(find.byType(TextField), 'claim');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await _load(tester);
      final searches = adapter.requests.where((r) => r.query['q'] == 'claim').length;

      await pullDown(tester);
      await _load(tester, 40);
      expect(adapter.requests.where((r) => r.query['q'] == 'claim'), hasLength(searches + 1));
      expect(find.text('Claims'), findsOneWidget);
      await _dispose(tester);
    });

    testWidgets('a failed refresh keeps the apps and says why', (tester) async {
      var fail = false;
      await _pumpHome(
        tester,
        FakeAdapter((r) => fail ? FakeReply(500, {'message': 'boom'}) : FakeReply(200, _page([app('spa', 'Spa')]))),
      );
      await _load(tester);
      expect(find.byType(LongPressDraggable<String>), findsWidgets);

      fail = true;
      await pullDown(tester);
      await _load(tester, 40);
      expect(find.text('Spa'), findsOneWidget);
      expect(find.text(l10nEn.errorServer), findsOneWidget);
      // Still the real list: arranging stays possible.
      expect(find.byType(LongPressDraggable<String>), findsWidgets);
      await _dispose(tester);
    });
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('no overflow at 360 dp, text scale $scale', (tester) async {
      final adapter = FakeAdapter(
        (r) => FakeReply(
          200,
          _page([
            {
              'id': '1',
              'appId': 'a',
              'name': 'A rather long mini app name',
              'integrationMethod': 'NATIVE_SDK',
            },
          ]),
        ),
      );
      await _pumpHome(
        tester,
        adapter,
        size: const Size(360, 780),
        textScale: scale,
      );
      await _load(tester);
      expect(tester.takeException(), isNull);
      await _dispose(tester);
    });
  }

  group('responsive layout (phone, tablet, desktop browser)', () {
    Future<Rect> firstTile(WidgetTester tester, Size size) async {
      await _pumpHome(tester, _emptyWithRegulators(), size: size);
      await _load(tester);
      return tester.getRect(find.byType(WorkspaceTile).first);
    }

    testWidgets('phone: bottom bar and 4 columns, as before', (tester) async {
      final tile = await firstTile(tester, const Size(390, 844));
      expect(find.byType(BottomNavigationBar), findsOneWidget);
      expect(find.byType(NavigationRail), findsNothing);
      // (390 - 2 * 16 - 3 * 12) / 4
      expect(tile.width, moreOrLessEquals(80.5, epsilon: 0.5));
      await _dispose(tester);
    });

    testWidgets('tablet portrait: bottom bar and more columns', (tester) async {
      final tile = await firstTile(tester, const Size(834, 1194));
      expect(find.byType(BottomNavigationBar), findsOneWidget);
      // 802 dp of grid: 7 columns of about 104 dp
      expect(tile.width, moreOrLessEquals((802 - 6 * 12) / 7, epsilon: 0.5));
      await _dispose(tester);
    });

    testWidgets('desktop browser: side rail, content centered and capped', (tester) async {
      final tile = await firstTile(tester, const Size(1440, 900));
      expect(find.byType(NavigationRail), findsOneWidget);
      expect(find.byType(BottomNavigationBar), findsNothing);
      final rail = tester.getRect(find.byType(NavigationRail));
      // The content (1040 dp) is centered in what the rail leaves
      final body = 1440 - rail.width;
      final contentLeft = rail.width + (body - 1040) / 2;
      expect(tile.left, moreOrLessEquals(contentLeft + 16, epsilon: 0.5));
      // 1008 dp of grid: 8 columns
      expect(tile.width, moreOrLessEquals((1008 - 7 * 12) / 8, epsilon: 0.5));
      await _dispose(tester);
    });

    testWidgets('desktop browser: the rail switches tabs like the bottom bar', (tester) async {
      await _pumpHome(tester, _emptyWithRegulators(), size: const Size(1440, 900));
      await _load(tester);
      await tester.tap(find.descendant(of: find.byType(NavigationRail), matching: find.byIcon(Icons.grid_view_outlined)));
      await _load(tester);
      expect(find.byType(MiniAppsTab), findsOneWidget);
      await _dispose(tester);
    });
  });
}

/// A Home widget that counts how often it is mounted.
class _MountCounter extends StatefulWidget {
  const _MountCounter({required this.onMount});
  final VoidCallback onMount;

  @override
  State<_MountCounter> createState() => _MountCounterState();
}

class _MountCounterState extends State<_MountCounter> {
  @override
  void initState() {
    super.initState();
    widget.onMount();
  }

  @override
  Widget build(BuildContext context) => const Text('mounted');

}
