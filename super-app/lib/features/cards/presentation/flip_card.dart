import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Shows [front] or [back] and turns over with a 3D flip around the
/// vertical axis when tapped or swiped sideways (a tap mid-turn turns it
/// back). [onSideChanged] reports the side showing once a turn passes
/// halfway. Screen readers hear [semanticLabel] for the side showing and
/// can tap (hint [turnOverHint]) to turn it over.
class FlipCard extends StatefulWidget {
  const FlipCard({
    super.key,
    required this.front,
    required this.back,
    required this.semanticLabel,
    required this.turnOverHint,
    this.onSideChanged,
    this.duration = const Duration(milliseconds: 400),
  });

  final Widget front;
  final Widget back;
  final String Function(bool showingBack) semanticLabel;
  final String turnOverHint;
  final ValueChanged<bool>? onSideChanged;
  final Duration duration;

  @override
  State<FlipCard> createState() => _FlipCardState();
}

class _FlipCardState extends State<FlipCard> with SingleTickerProviderStateMixin {
  /// 0 shows the front, 1 the back; values in between are mid-turn.
  late final _controller = AnimationController(vsync: this, duration: widget.duration)..addListener(_onTick);
  bool _showingBack = false;

  /// The side the current (or last) turn is heading to.
  bool _targetBack = false;

  /// The sign of the rotation, so a swipe turns the card the way the finger went.
  double _direction = 1;

  /// Horizontal distance of the drag in progress.
  double _dragDx = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onTick() {
    final back = _controller.value >= 0.5;
    if (back == _showingBack) return;
    setState(() => _showingBack = back);
    widget.onSideChanged?.call(back);
  }

  void _turn({required bool leftward}) {
    _targetBack = !_targetBack;
    // A turn already under way keeps its direction, so reversing is smooth.
    if (!_controller.isAnimating) _direction = (leftward ? 1.0 : -1.0) * (_targetBack ? 1 : -1);
    _targetBack ? _controller.forward() : _controller.reverse();
  }

  void _onDragEnd(DragEndDetails details) {
    final velocity = details.primaryVelocity ?? 0;
    if (_dragDx.abs() > 40 || velocity.abs() > 300) {
      _turn(leftward: (_dragDx.abs() > 40 ? _dragDx : velocity) < 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: widget.semanticLabel(_showingBack),
      onTapHint: widget.turnOverHint,
      onTap: () => _turn(leftward: true),
      excludeSemantics: true,
      child: GestureDetector(
        onTap: () => _turn(leftward: true),
        onHorizontalDragStart: (_) => _dragDx = 0,
        onHorizontalDragUpdate: (details) => _dragDx += details.primaryDelta ?? 0,
        onHorizontalDragEnd: _onDragEnd,
        child: AnimatedBuilder(
          animation: _controller,
          builder: (context, _) {
            final back = _controller.value >= 0.5;
            return Transform(
              alignment: Alignment.center,
              transform: Matrix4.identity()
                ..setEntry(3, 2, 0.0012) // perspective
                ..rotateY(_controller.value * math.pi * _direction),
              // The back is turned around once more, so it doesn't read mirrored.
              child: back
                  ? Transform(alignment: Alignment.center, transform: Matrix4.rotationY(math.pi), child: widget.back)
                  : widget.front,
            );
          },
        ),
      ),
    );
  }
}

/// Two dots under the card, as in the mockup: a wide green one for the side
/// showing, a small grey one for the other.
class CardSideDots extends StatelessWidget {
  const CardSideDots({super.key, required this.showingBack});

  final bool showingBack;

  @override
  Widget build(BuildContext context) {
    Widget dot(Key key, {required bool current}) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 3),
          child: AnimatedContainer(
            key: key,
            duration: const Duration(milliseconds: 200),
            width: current ? 20 : 8,
            height: 4,
            decoration: BoxDecoration(
              color: current ? HomeScreen.primaryGreen : Colors.grey.shade300,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
        );
    return ExcludeSemantics(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          dot(const ValueKey('cardDotFront'), current: !showingBack),
          dot(const ValueKey('cardDotBack'), current: showingBack),
        ],
      ),
    );
  }
}
