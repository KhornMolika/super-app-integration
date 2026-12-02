import 'dart:math' as math;

import 'package:flutter/rendering.dart';

/// One set of layout rules for phones, tablets and the web build (/preview/),
/// so every screen grows the same way:
///
///  * phone (under 600 dp): 4 columns and a bottom bar, exactly as before;
///  * tablet (600 dp and up): more columns, about one per [_tileExtent] dp;
///  * wide (840 dp and up): a side navigation rail instead of the bottom bar;
///  * very wide: content stops at [maxContentWidth] and is centered, so a
///    desktop browser does not stretch four tiles across the whole screen.
abstract final class Responsive {
  /// From here on the bottom bar becomes a side rail (Material "expanded").
  static const double railBreakpoint = 840;

  /// Widest the scrolling content gets; wider windows center it.
  static const double maxContentWidth = 1040;

  /// Each app tile is about this wide once there is room for more than four.
  static const double _tileExtent = 112;

  /// Each regulator card is about this wide once there is room for more than four.
  static const double _regulatorExtent = 128;

  /// Columns of app tiles for a grid [width] dp wide: 4 on phones, up to 8.
  static int tileColumns(double width) => _columns(width, _tileExtent, max: 8);

  /// Columns of regulator cards for a grid [width] dp wide: 4 on phones, up to 6.
  static int regulatorColumns(double width) =>
      _columns(width, _regulatorExtent, max: 6);

  static int _columns(double width, double extent, {required int max}) {
    if (!width.isFinite || width <= 0) return 4;
    return (width / extent).floor().clamp(4, max);
  }

  /// Whether a window [width] dp wide gets the side rail.
  static bool useRail(double width) => width >= railBreakpoint;

  /// Extra horizontal inset that keeps content at most [maxContentWidth] wide
  /// and centered in a [width] dp viewport (0 on phones and tablets).
  static double centeringInset(double width) =>
      width.isFinite ? math.max(0, (width - maxContentWidth) / 2) : 0;

  /// [base] padding plus [centeringInset] on both sides: for a list view that
  /// should keep its content centered and at most [maxContentWidth] wide.
  static EdgeInsets centeredPadding(double width, EdgeInsets base) {
    final inset = centeringInset(width);
    return base.copyWith(left: base.left + inset, right: base.right + inset);
  }
}

/// A [SliverGridDelegateWithFixedCrossAxisCount] whose column count follows
/// the grid's width ([Responsive.tileColumns] or [Responsive.regulatorColumns]).
class ResponsiveGridDelegate extends SliverGridDelegate {
  const ResponsiveGridDelegate.tiles({
    this.mainAxisSpacing = 12,
    this.crossAxisSpacing = 12,
    this.childAspectRatio = 0.8,
  }) : columnsFor = Responsive.tileColumns;

  const ResponsiveGridDelegate.regulators({
    this.mainAxisSpacing = 12,
    this.crossAxisSpacing = 12,
    this.childAspectRatio = 1,
  }) : columnsFor = Responsive.regulatorColumns;

  final int Function(double width) columnsFor;
  final double mainAxisSpacing;
  final double crossAxisSpacing;
  final double childAspectRatio;

  @override
  SliverGridLayout getLayout(SliverConstraints constraints) {
    return SliverGridDelegateWithFixedCrossAxisCount(
      crossAxisCount: columnsFor(constraints.crossAxisExtent),
      mainAxisSpacing: mainAxisSpacing,
      crossAxisSpacing: crossAxisSpacing,
      childAspectRatio: childAspectRatio,
    ).getLayout(constraints);
  }

  @override
  bool shouldRelayout(ResponsiveGridDelegate oldDelegate) =>
      oldDelegate.columnsFor != columnsFor ||
      oldDelegate.mainAxisSpacing != mainAxisSpacing ||
      oldDelegate.crossAxisSpacing != crossAxisSpacing ||
      oldDelegate.childAspectRatio != childAspectRatio;
}
