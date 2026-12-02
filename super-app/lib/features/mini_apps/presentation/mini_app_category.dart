import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Localized heading for a catalog category key; an unknown key is shown as
/// is, and a missing one as "Other".
String miniAppCategoryLabel(AppLocalizations l, String? category) => switch (category) {
      'licensing' => l.miniAppCategoryLicensing,
      'reporting' => l.miniAppCategoryReporting,
      'insurance' => l.miniAppCategoryInsurance,
      'social_security' => l.miniAppCategorySocialSecurity,
      'services' => l.miniAppCategoryServices,
      null || '' => l.miniAppCategoryOther,
      final String other => other,
    };

/// Icon and accent color standing in for an app logo, by category.
(IconData, Color) miniAppCategoryVisual(String? category) => switch (category) {
      'licensing' => (Icons.verified_outlined, HomeScreen.primaryGreen),
      'reporting' => (Icons.assessment_outlined, const Color(0xFF1565C0)),
      'insurance' => (Icons.health_and_safety_outlined, const Color(0xFFE65100)),
      'social_security' => (Icons.groups_outlined, const Color(0xFF6A1B9A)),
      'services' => (Icons.support_agent, const Color(0xFF00838F)),
      _ => (Icons.dashboard_outlined, HomeScreen.primaryGreen),
    };
