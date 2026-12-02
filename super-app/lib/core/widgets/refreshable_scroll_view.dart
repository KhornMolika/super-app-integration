import 'package:flutter/cupertino.dart' show CupertinoSliverRefreshControl;
import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// A sliver scroll view the user can pull down to reload, native on each
/// platform: on iOS and macOS the content bounces down to reveal a
/// [CupertinoSliverRefreshControl] under [header] (a pinned app bar stays
/// put); elsewhere a Material [RefreshIndicator] drops in [edgeOffset] below
/// the top. Either way the spinner stays until [onRefresh] completes, and the
/// view is always scrollable, so the pull works however short the content (a
/// spinner, an empty list, an error message).
class RefreshableScrollView extends StatelessWidget {
  const RefreshableScrollView({
    super.key,
    required this.onRefresh,
    required this.slivers,
    this.header = const [],
    this.edgeOffset = 0,
  });

  final RefreshCallback onRefresh;

  /// Slivers above the refresh control, such as a pinned app bar.
  final List<Widget> header;
  final List<Widget> slivers;

  /// Where the Material spinner appears: the height of a pinned [header].
  final double edgeOffset;

  @override
  Widget build(BuildContext context) {
    final cupertino = switch (Theme.of(context).platform) {
      TargetPlatform.iOS || TargetPlatform.macOS => true,
      _ => false,
    };
    // The header (app bar) spans the window; the content stops at
    // Responsive.maxContentWidth and is centered, so a tablet in landscape or a
    // desktop browser (/preview/) does not stretch it edge to edge.
    final view = LayoutBuilder(
      builder: (context, constraints) {
        final inset = Responsive.centeringInset(constraints.maxWidth);
        return CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            ...header,
            if (cupertino) CupertinoSliverRefreshControl(onRefresh: onRefresh),
            if (inset == 0)
              ...slivers
            else
              SliverPadding(
                padding: EdgeInsets.symmetric(horizontal: inset),
                sliver: SliverMainAxisGroup(slivers: slivers),
              ),
          ],
        );
      },
    );
    if (cupertino) return view;
    return RefreshIndicator(
      onRefresh: onRefresh,
      edgeOffset: edgeOffset,
      color: HomeScreen.primaryGreen,
      child: view,
    );
  }
}

/// Says that a pull-to-refresh failed while the screen keeps showing what it
/// had (so its own error state does not appear).
void showRefreshFailed(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}
