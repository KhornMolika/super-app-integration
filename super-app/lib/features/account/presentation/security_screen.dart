import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';

class SecurityScreen extends StatelessWidget {
  const SecurityScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return AccountSubpage(
      title: l.accountSecurity,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          AccountTile(
            icon: Icons.lock_outline,
            title: l.changePasswordTitle,
            onTap: () => context.push(AccountRoutes.changePassword),
          ),
          const SizedBox(height: 12),
          AccountTile(
            icon: Icons.delete_forever_outlined,
            title: l.deleteAccountTitle,
            destructive: true,
            onTap: () => context.push(AccountRoutes.deleteAccount),
          ),
        ],
      ),
    );
  }
}
