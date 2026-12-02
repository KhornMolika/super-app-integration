import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/config/app_config.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_category.dart';

/// Each mock app's own icon and color, in the mockup's flat style.
const _ownIcons = <String, (IconData, Color)>{
  'mock.licence-application': (Icons.note_add, Color(0xFF2E7D32)),
  'mock.insurance-claims': (Icons.receipt_long, Color(0xFFEF6C00)),
  'mock.scheme-registration': (Icons.how_to_reg, Color(0xFF6A1B9A)),
  'mock.audit-filing': (Icons.fact_check, Color(0xFF1565C0)),
  'mock.trustee-licensing': (Icons.verified_user, Color(0xFF00838F)),
  'mock.policy-check': (Icons.policy, Color(0xFFF9A825)),
  'mock.contribution-calculator': (Icons.calculate, Color(0xFF8E24AA)),
  'mock.complaints': (Icons.feedback, Color(0xFFC62828)),
  'mock.licence-renewal': (Icons.autorenew, Color(0xFF2E7D32)),
  'mock.periodic-reports': (Icons.bar_chart, Color(0xFF1E88E5)),
  'mock.agent-registration': (Icons.badge, Color(0xFFEF6C00)),
  'mock.compliance-calendar': (Icons.calendar_month, Color(0xFF1E88E5)),
  'mock.licensed-entities': (Icons.domain, Color(0xFF37474F)),
  'mock.appointments': (Icons.event_available, Color(0xFF00897B)),
};

/// The app's own icon and color, if it has one (the mock apps do).
(IconData, Color)? miniAppOwnIcon(String appId) => _ownIcons[appId];

/// The app's accent color: its own icon color, else its category color.
Color miniAppAccentColor(MiniAppSummary app) =>
    (miniAppOwnIcon(app.appId) ?? miniAppCategoryVisual(app.category)).$2;

/// An app's icon: its logo (a bundled `assets/...` image or a catalog
/// http(s) URL), else its own icon, else its category icon on a tinted tile.
class MiniAppIcon extends StatelessWidget {
  const MiniAppIcon({super.key, required this.app, this.size = 44});

  final MiniAppSummary app;
  final double size;

  @override
  Widget build(BuildContext context) {
    final fallback = _iconFallback();
    final rawLogo = app.logo;
    final logo = AppConfig.resolveAssetUrl(rawLogo);
    if (logo != null && logo.isNotEmpty) {
      if (logo.startsWith('assets/')) {
        return ClipRRect(
          borderRadius: BorderRadius.circular(size * 0.23),
          child: Image.asset(logo, width: size, height: size, fit: BoxFit.contain, errorBuilder: (_, _, _) => fallback),
        );
      }
      if (logo.startsWith('data:')) {
        try {
          final comma = logo.indexOf(',');
          if (comma != -1) {
            final bytes = base64Decode(logo.substring(comma + 1).trim());
            return ClipRRect(
              borderRadius: BorderRadius.circular(size * 0.23),
              child: Image.memory(
                bytes,
                width: size,
                height: size,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => fallback,
              ),
            );
          }
        } catch (_) {}
      }
      final uri = Uri.tryParse(logo);
      if (uri != null && (uri.scheme == 'https' || uri.scheme == 'http')) {
        return ClipRRect(
          borderRadius: BorderRadius.circular(size * 0.23),
          child: Image.network(
            logo,
            width: size,
            height: size,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => fallback,
          ),
        );
      }
    }
    return fallback;
  }

  Widget _iconFallback() {
    final own = miniAppOwnIcon(app.appId);
    if (own != null) {
      return SizedBox.square(dimension: size, child: Icon(own.$1, color: own.$2, size: size * 0.8));
    }
    final (icon, color) = miniAppCategoryVisual(app.category);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(size * 0.23),
      ),
      child: Icon(icon, color: color, size: size * 0.55),
    );
  }
}
