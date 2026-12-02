import 'package:flutter/material.dart';
import 'miniapp_context.dart';

/// InheritedWidget that provides [MiniAppContext] down the widget tree.
class MiniAppContextScope extends InheritedWidget {
  final MiniAppContext appCtx;

  const MiniAppContextScope({
    super.key,
    required this.appCtx,
    required super.child,
  });

  static MiniAppContext? maybeOf(BuildContext context) {
    return context.dependOnInheritedWidgetOfExactType<MiniAppContextScope>()?.appCtx;
  }

  static MiniAppContext of(BuildContext context) {
    final appCtx = maybeOf(context);
    assert(appCtx != null, 'No MiniAppContextScope found in context');
    return appCtx!;
  }

  @override
  bool updateShouldNotify(covariant MiniAppContextScope oldWidget) {
    return appCtx != oldWidget.appCtx;
  }
}

/// The Super App, from anywhere inside a mini app:
/// `FSASuperApp.of(context).capabilities.getLocation()`.
abstract final class FSASuperApp {
  static MiniAppContext of(BuildContext context) => MiniAppContextScope.of(context);

  /// Null when not running inside the Super App or the sandbox runner.
  static MiniAppContext? maybeOf(BuildContext context) => MiniAppContextScope.maybeOf(context);
}

/// Base widget that every Flutter MiniApp MUST extend.
/// Replaces the traditional `void main() => runApp()` entrypoint.
abstract class MiniAppWidget extends StatelessWidget {
  const MiniAppWidget({super.key});

  /// Builds the MiniApp UI with the host SuperApp runtime context.
  Widget buildMiniApp(BuildContext context, MiniAppContext appCtx);

  @override
  Widget build(BuildContext context) {
    final appCtx = MiniAppContextScope.of(context);
    return buildMiniApp(context, appCtx);
  }
}

/// Standardized Top Navigation Bar conforming to the SuperApp design contract.
class FSASuperAppBar extends StatelessWidget implements PreferredSizeWidget {
  final String title;
  final MiniAppContext appCtx;
  final List<Widget>? actions;
  final Color? backgroundColor;

  const FSASuperAppBar({
    super.key,
    required this.title,
    required this.appCtx,
    this.actions,
    this.backgroundColor,
  });

  @override
  Size get preferredSize => const Size.fromHeight(kToolbarHeight);

  @override
  Widget build(BuildContext context) {
    return AppBar(
      title: Text(
        title,
        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 18),
      ),
      centerTitle: true,
      backgroundColor: backgroundColor,
      leading: IconButton(
        icon: const Icon(Icons.close_rounded),
        tooltip: 'Close MiniApp',
        onPressed: () => appCtx.navigation.close(),
      ),
      actions: actions,
    );
  }
}
