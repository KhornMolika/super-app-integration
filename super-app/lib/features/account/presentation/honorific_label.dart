import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

String honorificLabel(AppLocalizations l, Honorific h) => switch (h) {
      Honorific.mr => l.honorificMr,
      Honorific.mrs => l.honorificMrs,
      Honorific.miss => l.honorificMiss,
      Honorific.he => l.honorificHe,
      Honorific.lokChumteav => l.honorificLokChumteav,
      Honorific.dr => l.honorificDr,
    };
