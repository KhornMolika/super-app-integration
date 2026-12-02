import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

/// Where Home finds the widgets Flutter Package mini apps supply. A seam so
/// tests can inject their own widgets.
abstract interface class HomeWidgetRegistry {
  /// Whether a widget is registered for exactly this catalog app id.
  bool has(String appId);

  /// The app's widget, or null when none is registered.
  Widget? build(String appId, BuildContext context, VoidCallback onOpen);
}

/// The widgets compiled into the app, registered through [MiniAppRegistry].
class StaticHomeWidgetRegistry implements HomeWidgetRegistry {
  const StaticHomeWidgetRegistry();

  @override
  bool has(String appId) => MiniAppRegistry.hasWidget(appId);

  @override
  Widget? build(String appId, BuildContext context, VoidCallback onOpen) =>
      MiniAppRegistry.buildWidget(appId, context, onOpen);
}

final homeWidgetRegistryProvider = Provider<HomeWidgetRegistry>((ref) => const StaticHomeWidgetRegistry());

/// Whether [app] has a Home widget this build can show: a Flutter Package app
/// the catalog says provides one, whose package is registered here.
bool appHasHomeWidget(MiniAppSummary app, HomeWidgetRegistry registry) =>
    app.integrationMethod == 'FLUTTER_PACKAGE' &&
    (app.widget?.widgetClass?.isNotEmpty ?? false) &&
    registry.has(app.appId);
