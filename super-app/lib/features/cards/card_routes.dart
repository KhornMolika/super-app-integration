import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/features/cards/presentation/card_scanner_screen.dart';
import 'package:mobile_super_app/features/cards/presentation/card_screen.dart';

class CardRoutes {
  const CardRoutes._();

  static const scan = '/cards/scan';
  static String card(String number) => '/cards/${Uri.encodeComponent(number)}';
}

/// Registered in the app router (and in widget-test routers). The scan route
/// comes first, so `/cards/scan` isn't read as a card number.
final List<RouteBase> cardRoutes = <RouteBase>[
  GoRoute(path: CardRoutes.scan, builder: (_, _) => const CardScannerScreen()),
  GoRoute(
    path: '/cards/:number',
    // A card that isn't in the wallet says so.
    builder: (_, state) => CardScreen(number: state.pathParameters['number'] ?? ''),
  ),
];
