import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// One entry of `GET /mobile/regulators`: an organization a mini app can be
/// filtered by. [key] is the lowercased organization code, the same value as
/// [MiniAppSummary.regulator].
class Regulator {
  const Regulator({required this.key, required this.name});

  final String key;

  /// Backend name, shown when the app has no translation for [key].
  final String name;

  /// Null when [json] has no key or name.
  static Regulator? fromJson(Object? json) {
    if (json is! Map) return null;
    final key = json['key'];
    final name = json['name'];
    if (key is! String || key.trim().isEmpty || name is! String || name.trim().isEmpty) return null;
    return Regulator(key: key.trim().toLowerCase(), name: name.trim());
  }

  Map<String, Object?> toJson() => {'key': key, 'name': name};
}

/// Bundled logo of a regulator key, or null when the app has none. FTC has no
/// logo of its own and shows the FSA seal, as on Home; SERC's logo is a JPEG.
String? regulatorLogo(String key) => switch (key) {
      'fsa' => 'assets/images/logo-round.png',
      'ftc' => 'assets/images/fsa-logo.png',
      'serc' => 'assets/images/serc-regulator.jpg',
      'acar' || 'irc' || 'ssr' || 'tr' || 'iau' || 'rpr' => 'assets/images/$key-regulator.png',
      _ => null,
    };

/// Localized regulator name, else the backend's.
String regulatorName(AppLocalizations l, Regulator r) => switch (r.key) {
      'fsa' => l.regulatorNameFsa,
      'ftc' => l.regulatorNameFtc,
      'acar' => l.regulatorNameAcar,
      'irc' => l.regulatorNameIrc,
      'ssr' => l.regulatorNameSsr,
      'tr' => l.regulatorNameTr,
      'iau' => l.regulatorNameIau,
      'rpr' => l.regulatorNameRpr,
      'serc' => l.regulatorNameSer,
      _ => r.name,
    };

/// A regulator's bundled logo; an organization the app has no logo for (one
/// added in the back office later) shows a building icon instead.
class RegulatorLogo extends StatelessWidget {
  const RegulatorLogo(this.regulator, {super.key});

  final Regulator regulator;

  @override
  Widget build(BuildContext context) {
    final asset = regulatorLogo(regulator.key);
    final fallback = FittedBox(child: Icon(Icons.account_balance_outlined, color: Colors.grey.shade500));
    if (asset == null) return fallback;
    return Image.asset(asset, fit: BoxFit.contain, errorBuilder: (_, _, _) => fallback);
  }
}

/// White rounded card with a regulator's logo, named for screen readers and
/// in a tooltip. With [selected] set it is a toggle (green border when on),
/// as on the Mini apps tab; without, a plain button, as on Home.
class RegulatorCard extends StatelessWidget {
  const RegulatorCard({super.key, required this.regulator, required this.onTap, this.selected});

  final Regulator regulator;
  final VoidCallback onTap;
  final bool? selected;

  @override
  Widget build(BuildContext context) {
    final name = regulatorName(context.l10n, regulator);
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(12),
      side: BorderSide(color: selected ?? false ? HomeScreen.primaryGreen : Colors.transparent, width: 2),
    );
    return Tooltip(
      excludeFromSemantics: true,
      message: name,
      child: Semantics(
        button: true,
        selected: selected,
        label: name,
        // excludeSemantics drops the InkWell's own tap action, so expose it here.
        onTap: onTap,
        excludeSemantics: true,
        child: Material(
          color: Colors.white,
          shape: shape,
          child: InkWell(
            customBorder: shape,
            onTap: onTap,
            child: Padding(padding: const EdgeInsets.all(8), child: RegulatorLogo(regulator)),
          ),
        ),
      ),
    );
  }
}
