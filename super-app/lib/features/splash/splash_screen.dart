import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Brief branded screen shown while the stored session is restored.
///
/// The bar fills over [duration] (the minimum time the splash stays up). It
/// waits at [holdAt] until [ready] says the work behind the splash is done,
/// then finishes at 100%. If that work is slow, it keeps creeping toward 99%
/// so the screen never looks frozen.
class SplashScreen extends StatefulWidget {
  const SplashScreen({
    super.key,
    this.duration = const Duration(milliseconds: 1500),
    this.ready = false,
  });

  /// How long the bar takes to fill when [ready] arrives in time.
  final Duration duration;

  /// The session restore is done; the bar may reach 100%.
  final bool ready;

  /// Where the bar waits while not [ready].
  static const holdAt = 0.9;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with TickerProviderStateMixin {
  static const _finish = Duration(milliseconds: 200);
  static const _creep = Duration(seconds: 20);
  static const _creepTo = 0.99;

  late final AnimationController _progress = AnimationController(vsync: this);

  /// Time on screen as a 0..1 share of [SplashScreen.duration]; ticker time,
  /// so it stays in step with [_progress].
  late final AnimationController _clock =
      AnimationController(vsync: this, duration: widget.duration)..forward();

  @override
  void initState() {
    super.initState();
    _progress.addStatusListener(_onStatus);
    _advance();
  }

  /// Reached the hold point (or a creep leg) and still waiting: keep creeping.
  void _onStatus(AnimationStatus status) {
    if (status == AnimationStatus.completed &&
        !widget.ready &&
        _progress.value < _creepTo) {
      _startCreep();
    }
  }

  @override
  void didUpdateWidget(SplashScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.ready != oldWidget.ready) _advance();
  }

  void _advance() {
    final remaining = widget.duration * (1 - _clock.value);
    if (widget.ready) {
      _progress.animateTo(
        1,
        duration: remaining > _finish ? remaining : _finish,
        curve: Curves.easeOut,
      );
    } else if (remaining > Duration.zero && _progress.value < SplashScreen.holdAt) {
      _progress.animateTo(SplashScreen.holdAt, duration: remaining, curve: Curves.easeOut);
    } else {
      _startCreep();
    }
  }

  void _startCreep() {
    _progress.animateTo(_creepTo, duration: _creep, curve: Curves.easeOutCubic);
  }

  @override
  void dispose() {
    _progress.dispose();
    _clock.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: HomeScreen.primaryGreen,
      body: Stack(
        children: [
          // Background Watermark (Optional)
          Positioned.fill(
            child: Opacity(
              opacity: 0.1,
              child: Image.asset(
                'assets/images/bg-img.png',
                fit: BoxFit.cover,
                errorBuilder: (context, error, stackTrace) => const SizedBox(),
              ),
            ),
          ),

          SafeArea(
            child: Column(
              children: [
                const Spacer(flex: 2),

                // Logo
                Center(
                  child: Image.asset(
                    'assets/images/logo-round.png',
                    width: 200,
                    height: 200,
                    errorBuilder: (context, error, stackTrace) => const Icon(
                      Icons.shield,
                      size: 100,
                      color: Colors.white,
                    ),
                  ),
                ),

                const SizedBox(height: 24),

                // Titles
                const Text(
                  'FSA',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 40,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'SUPPERAPP',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    letterSpacing: 1.2,
                  ),
                ),
                const SizedBox(height: 12),
                const Text(
                  'ONE APP, In Many Service',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 14,
                  ),
                ),

                const Spacer(flex: 3),

                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: AnimatedBuilder(
                    animation: _progress,
                    builder: (context, _) =>
                        SplashProgressBar(value: _progress.value),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  context.l10n.splashLoading,
                  style: const TextStyle(color: Colors.white, fontSize: 13),
                ),

                const SizedBox(height: 16),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// White pill with a dark-green fill and a centred percentage. The label is
/// white where it sits over the fill and green over the white track, so it
/// stays readable at any value.
class SplashProgressBar extends StatelessWidget {
  const SplashProgressBar({super.key, required this.value});

  /// 0..1.
  final double value;

  static const fillColor = Color(0xFF144A1F);
  static const _outerRadius = 7.0;
  static const _inset = 2.0;
  static const _innerRadius = _outerRadius - _inset;

  @override
  Widget build(BuildContext context) {
    final fraction = value.clamp(0.0, 1.0);
    final percent = '${(fraction * 100).round()}%';

    Widget label(Color color) => Center(
          child: Text(
            percent,
            maxLines: 1,
            textScaler: TextScaler.noScaling,
            style: TextStyle(
              color: color,
              fontSize: 11,
              fontWeight: FontWeight.bold,
              height: 1,
            ),
          ),
        );

    return Semantics(
      label: context.l10n.splashLoading,
      value: percent,
      child: ExcludeSemantics(
        child: Container(
          height: 22,
          padding: const EdgeInsets.all(_inset),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(_outerRadius),
          ),
          child: Stack(
            fit: StackFit.expand,
            children: [
              label(fillColor),
              ClipRRect(
                clipper: _FillClipper(fraction, _innerRadius),
                child: ColoredBox(
                  color: fillColor,
                  child: label(Colors.white),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Clips the fill (and its white label) to the leading [fraction] of the track.
class _FillClipper extends CustomClipper<RRect> {
  _FillClipper(this.fraction, this.radius);

  final double fraction;
  final double radius;

  @override
  RRect getClip(Size size) => RRect.fromLTRBR(
        0,
        0,
        size.width * fraction,
        size.height,
        Radius.circular(radius),
      );

  @override
  bool shouldReclip(_FillClipper oldClipper) =>
      oldClipper.fraction != fraction || oldClipper.radius != radius;
}
