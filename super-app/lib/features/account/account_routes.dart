import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/features/account/presentation/change_password_screen.dart';
import 'package:mobile_super_app/features/account/presentation/delete_account_screen.dart';
import 'package:mobile_super_app/features/account/presentation/legal_document_screen.dart';
import 'package:mobile_super_app/features/account/presentation/personal_info_screen.dart';
import 'package:mobile_super_app/features/account/presentation/security_screen.dart';
import 'package:mobile_super_app/features/account/presentation/settings_screen.dart';

/// Account sub-screens.
class AccountRoutes {
  const AccountRoutes._();
  static const personalInfo = '/account/personal-info';
  static const settings = '/account/settings';
  static String legal(String doc) => '/account/settings/legal/$doc';
  static const security = '/account/security';
  static const changePassword = '/account/security/password';
  static const deleteAccount = '/account/security/delete';
}

/// Registered in the app router (and in widget-test routers).
final List<RouteBase> accountRoutes = <RouteBase>[
  GoRoute(path: AccountRoutes.personalInfo, builder: (_, _) => const PersonalInfoScreen()),
  GoRoute(path: AccountRoutes.settings, builder: (_, _) => const SettingsScreen()),
  GoRoute(
    path: '/account/settings/legal/:doc',
    // An unknown document (null) says it is not available.
    builder: (_, state) => LegalDocumentScreen(doc: LegalDoc.values.asNameMap()[state.pathParameters['doc']]),
  ),
  GoRoute(path: AccountRoutes.security, builder: (_, _) => const SecurityScreen()),
  GoRoute(path: AccountRoutes.changePassword, builder: (_, _) => const ChangePasswordScreen()),
  GoRoute(path: AccountRoutes.deleteAccount, builder: (_, _) => const DeleteAccountScreen()),
];
