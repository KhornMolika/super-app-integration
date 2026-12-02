import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/app_root.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_host_screen.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/cards/card_routes.dart';
import 'package:mobile_super_app/features/mini_apps/mini_app_routes.dart';

final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(
        path: '/',
        builder: (context, state) => const AppRoot(),
      ),
      GoRoute(
        path: '/miniapp/:appId',
        builder: (context, state) {
          final appId = state.pathParameters['appId'] ?? '';
          final extra = state.extra;
          final queryParams = state.uri.queryParameters;
          return MiniAppHostScreen(
            appId: appId,
            appData: extra,
            queryParams: queryParams,
          );
        },
      ),
      ...accountRoutes,
      ...cardRoutes,
      ...miniAppRoutes,
    ],
  );
});
