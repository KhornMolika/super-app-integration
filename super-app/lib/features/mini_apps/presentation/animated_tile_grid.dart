import 'package:flutter/material.dart';

/// A grid that animates changes to [ids]: tiles slide to their new cells,
/// added ones grow in, removed ones shrink out, and the grid's height follows.
/// Tiles are matched across rebuilds by id. It has [crossAxisCount] columns, or
/// [columnsForWidth] of its width (e.g. [Responsive.tileColumns]) when given.
class AnimatedTileGrid extends StatefulWidget {
  const AnimatedTileGrid({
    super.key,
    required this.ids,
    required this.itemBuilder,
    this.crossAxisCount = 4,
    this.columnsForWidth,
    this.spacing = 0,
    this.childAspectRatio = 1,
    this.duration = const Duration(milliseconds: 280),
  });

  final List<String> ids;
  final Widget Function(BuildContext context, String id) itemBuilder;
  final int crossAxisCount;
  final int Function(double width)? columnsForWidth;
  final double spacing;
  final double childAspectRatio;
  final Duration duration;

  static const curve = Curves.easeInOutCubic;

  @override
  State<AnimatedTileGrid> createState() => _AnimatedTileGridState();
}

class _AnimatedTileGridState extends State<AnimatedTileGrid> {
  /// Each tile as last built, so a removed one can still be shown leaving.
  final _built = <String, Widget>{};

  /// Removed ids still shrinking out, with the cell they left.
  final _leaving = <String, int>{};

  /// Ids added after the first build; they grow in.
  final _entering = <String>{};

  @override
  void didUpdateWidget(AnimatedTileGrid old) {
    super.didUpdateWidget(old);
    final now = widget.ids.toSet();
    for (final (i, id) in old.ids.indexed) {
      if (!now.contains(id)) _leaving[id] = i;
    }
    final before = old.ids.toSet();
    for (final id in widget.ids) {
      _leaving.remove(id);
      if (!before.contains(id)) _entering.add(id);
    }
  }

  void _gone(String id) {
    if (!mounted || !_leaving.containsKey(id)) return;
    setState(() {
      _leaving.remove(id);
      _built.remove(id);
    });
  }

  @override
  Widget build(BuildContext context) {
    for (final id in widget.ids) {
      _built[id] = widget.itemBuilder(context, id);
    }
    return LayoutBuilder(builder: (context, constraints) {
      final n = widget.columnsForWidth?.call(constraints.maxWidth) ?? widget.crossAxisCount;
      final width = (constraints.maxWidth - widget.spacing * (n - 1)) / n;
      final height = width / widget.childAspectRatio;
      Offset cell(int i) => Offset((i % n) * (width + widget.spacing), (i ~/ n) * (height + widget.spacing));
      final rows = (widget.ids.length / n).ceil();
      final gridHeight = rows == 0 ? 0.0 : rows * height + (rows - 1) * widget.spacing;

      Widget positioned(String id, int index, {required bool leaving}) {
        final at = cell(index);
        return AnimatedPositioned(
          key: ValueKey(id),
          duration: widget.duration,
          curve: AnimatedTileGrid.curve,
          left: at.dx,
          top: at.dy,
          width: width,
          height: height,
          child: _Cell(
            visible: !leaving,
            growIn: _entering.remove(id),
            duration: widget.duration,
            onGone: () => _gone(id),
            child: _built[id]!,
          ),
        );
      }

      return TweenAnimationBuilder<double>(
        tween: Tween(end: gridHeight),
        duration: widget.duration,
        curve: AnimatedTileGrid.curve,
        builder: (context, h, child) => SizedBox(height: h, child: child),
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            // Leaving tiles go underneath, so the ones sliding in cover them.
            for (final MapEntry(key: id, value: i) in _leaving.entries) positioned(id, i, leaving: true),
            for (final (i, id) in widget.ids.indexed) positioned(id, i, leaving: false),
          ],
        ),
      );
    });
  }
}

/// Grows and fades a tile in, or out once [visible] turns false (then calls
/// [onGone]). A leaving tile takes no taps and is hidden from screen readers.
class _Cell extends StatefulWidget {
  const _Cell({
    required this.visible,
    required this.growIn,
    required this.duration,
    required this.onGone,
    required this.child,
  });

  final bool visible;
  final bool growIn;
  final Duration duration;
  final VoidCallback onGone;
  final Widget child;

  @override
  State<_Cell> createState() => _CellState();
}

class _CellState extends State<_Cell> with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(
    vsync: this,
    duration: widget.duration,
    value: widget.growIn ? 0 : 1,
  );
  late final _curved = CurvedAnimation(parent: _controller, curve: AnimatedTileGrid.curve);
  late final _scale = Tween(begin: 0.6, end: 1.0).animate(_curved);

  @override
  void initState() {
    super.initState();
    if (widget.growIn) _controller.forward();
  }

  @override
  void didUpdateWidget(_Cell old) {
    super.didUpdateWidget(old);
    if (widget.visible && !old.visible) {
      _controller.forward();
    } else if (!widget.visible && old.visible) {
      _controller.reverse().whenComplete(() {
        if (!widget.visible) widget.onGone();
      });
    }
  }

  @override
  void dispose() {
    _curved.dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      ignoring: !widget.visible,
      child: ExcludeSemantics(
        excluding: !widget.visible,
        child: FadeTransition(
          opacity: _curved,
          child: ScaleTransition(scale: _scale, child: widget.child),
        ),
      ),
    );
  }
}
