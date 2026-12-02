import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/account/presentation/legal_document_screen.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return AccountSubpage(
      title: l.accountSettings,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          AccountTile(
            icon: Icons.privacy_tip_outlined,
            title: l.legalPrivacyPolicy,
            onTap: () => context.push(AccountRoutes.legal(LegalDoc.privacy.name)),
          ),
          const SizedBox(height: 12),
          AccountTile(
            icon: Icons.description_outlined,
            title: l.legalTerms,
            onTap: () => context.push(AccountRoutes.legal(LegalDoc.terms.name)),
          ),
        ],
      ),
    );
  }
}
