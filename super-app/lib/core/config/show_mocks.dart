import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Whether to show the mock token switch and mock mini apps.
/// Defaults to false for clean test and production builds.
const bool kShowMocks = bool.fromEnvironment('SHOW_MOCKS', defaultValue: false);

/// Riverpod provider for whether Home mixes in mock mini apps.
final showMocksProvider = Provider<bool>((ref) => kShowMocks);
