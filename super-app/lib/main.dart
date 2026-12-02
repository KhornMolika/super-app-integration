import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:mobile_super_app/app/app_coordinator.dart';
import 'package:mobile_super_app/app/router.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/l10n/locale_controller.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/update/force_update_gate.dart';
import 'package:mobile_super_app/core/widgets/offline_banner.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile_super_app/core/config/app_config.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppConfig.initPersistedUrl();
  final prefs = await SharedPreferences.getInstance();
  final container = ProviderContainer(
    overrides: [
      keyValueStoreProvider.overrideWithValue(SharedPrefsKeyValueStore(prefs)),
    ],
  );
  container.read(appCoordinatorProvider).start();
  runApp(UncontrolledProviderScope(container: container, child: const MyApp()));
}

class MyApp extends ConsumerWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    return MaterialApp.router(
      onGenerateTitle: (context) => context.l10n.appTitle,
      debugShowCheckedModeBanner: false,
      locale: ref.watch(localeProvider),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: HomeScreen.primaryGreen),
        useMaterial3: true,
        textTheme: GoogleFonts.kantumruyProTextTheme(
          Theme.of(context).textTheme,
        ),
      ),
      builder: (context, child) => OfflineBanner(
        child: ForceUpdateGate(child: child ?? const SizedBox.shrink()),
      ),
      routerConfig: router,
    );
  }
}
