import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';

/// Debug-only header switch for the token the super app hands a mini app:
/// on = the real exchanged token, off = one every mini app must reject. Its
/// texts are developer UI, so they are English only and not localized.
class MockTokenSwitch extends ConsumerWidget {
  const MockTokenSwitch({Key? key}) : super(key: key ?? const Key('mock-token-switch'));

  static const _tooltip = 'Mini app token';
  static const _labelStyle = TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600);

  // Fixed text boxes (wide enough for "Token" / "Invalid" at text scale 1.0) so the control keeps one size
  // when toggled and never grows with the font: the text scales down inside its box instead.
  static const _labelWidth = 38.0;
  static const _wordWidth = 42.0;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final valid = ref.watch(mockTokenModeProvider) != MockTokenMode.invalid;
    final word = valid ? 'Real' : 'Invalid';
    void set(bool value) =>
        ref.read(mockTokenModeProvider.notifier).set(value ? MockTokenMode.real : MockTokenMode.invalid);

    return Semantics(
      container: true,
      excludeSemantics: true,
      label: '$_tooltip: ${valid ? 'real' : 'invalid'}',
      toggled: valid,
      onTap: () => set(!valid),
      child: Tooltip(
        message: _tooltip,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const _FittedText('Token', width: _labelWidth, alignment: Alignment.centerRight),
            Switch(
              value: valid,
              onChanged: set,
              materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
              activeThumbColor: Colors.white,
              activeTrackColor: Colors.white.withValues(alpha: 0.45),
              inactiveThumbColor: Colors.white,
              inactiveTrackColor: Colors.black.withValues(alpha: 0.25),
              trackOutlineColor: WidgetStatePropertyAll(Colors.white.withValues(alpha: 0.6)),
            ),
            _FittedText(word, width: _wordWidth, alignment: Alignment.centerLeft),
          ],
        ),
      ),
    );
  }
}

/// One line of [MockTokenSwitch] text in a fixed-width box; larger text (a long
/// word, a big system font) shrinks to fit rather than widening the header.
class _FittedText extends StatelessWidget {
  const _FittedText(this.text, {required this.width, required this.alignment});

  final String text;
  final double width;
  final Alignment alignment;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: width,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        alignment: alignment,
        child: Text(text, style: MockTokenSwitch._labelStyle, maxLines: 1, softWrap: false),
      ),
    );
  }
}
