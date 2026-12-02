import 'package:flutter/widgets.dart';
import 'package:mobile_super_app/core/miniapp/home_widget_registry.dart';
import 'package:mobile_super_app/core/miniapp/mini_app_registry.dart';

/// A [HomeWidgetRegistry] for tests: [builders] maps an exact app id to the
/// widget it provides.
class FakeHomeWidgetRegistry implements HomeWidgetRegistry {
  FakeHomeWidgetRegistry(this.builders);

  final Map<String, MiniAppHomeWidgetBuilder> builders;

  @override
  bool has(String appId) => builders.containsKey(appId);

  @override
  Widget? build(String appId, BuildContext context, VoidCallback onOpen) =>
      builders[appId]?.call(context, onOpen);
}
