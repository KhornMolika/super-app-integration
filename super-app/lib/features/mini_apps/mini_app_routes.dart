import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_layout_screen.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulator_apps_screen.dart';

class MiniAppRoutes {
  const MiniAppRoutes._();
  static const layout = '/mini-apps/layout';

  /// One organization's apps, by its regulator key (e.g. `irc`).
  static String regulator(String key) => '/mini-apps/regulators/${Uri.encodeComponent(key)}';
}

/// Registered in the app router (and in widget-test routers).
final List<RouteBase> miniAppRoutes = <RouteBase>[
  GoRoute(path: MiniAppRoutes.layout, builder: (_, _) => const MiniAppLayoutScreen()),
  GoRoute(
    path: '/mini-apps/regulators/:key',
    builder: (_, state) => RegulatorAppsScreen(regulatorKey: state.pathParameters['key']!),
  ),
];
