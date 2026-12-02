// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Khmer Central Khmer (`km`).
class AppLocalizationsKm extends AppLocalizations {
  AppLocalizationsKm([String locale = 'km']) : super(locale);

  @override
  String get appTitle => 'FSA Super App';

  @override
  String get languageKhmer => 'ខ្មែរ';

  @override
  String get languageEnglish => 'English';

  @override
  String get commonRetry => 'ព្យាយាមម្ដងទៀត';

  @override
  String get commonCancel => 'បោះបង់';

  @override
  String get commonDecline => 'បដិសេធ';

  @override
  String get commonAccept => 'ទទួលយក';

  @override
  String get commonProceed => 'បន្ត';

  @override
  String get splashLoading => 'កំពុងផ្ទុក...';

  @override
  String get errorNetwork =>
      'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេបានទេ។ សូមពិនិត្យការតភ្ជាប់របស់អ្នក ហើយព្យាយាមម្ដងទៀត។';

  @override
  String get errorTimeout => 'ម៉ាស៊ីនមេឆ្លើយតបយឺតពេក។ សូមព្យាយាមម្ដងទៀត។';

  @override
  String get errorSessionExpired =>
      'វគ្គរបស់អ្នកបានផុតកំណត់។ សូមចូលគណនីម្ដងទៀត។';

  @override
  String get errorRequestRejected => 'សំណើមិនត្រូវបានទទួលយកទេ។';

  @override
  String get errorRateLimited =>
      'ការព្យាយាមច្រើនពេក។ សូមរង់ចាំបន្តិច ហើយព្យាយាមម្ដងទៀត។';

  @override
  String errorRateLimitedMinutes(int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other:
          'ការព្យាយាមច្រើនពេក។ សូមព្យាយាមម្ដងទៀតក្នុងរយៈពេលប្រហែល $minutes នាទី។',
    );
    return '$_temp0';
  }

  @override
  String get errorServer => 'ម៉ាស៊ីនមេមានបញ្ហា។ សូមព្យាយាមម្ដងទៀតនៅពេលក្រោយ។';

  @override
  String get errorMalformed => 'ការឆ្លើយតបពីម៉ាស៊ីនមេមិនត្រឹមត្រូវ។';

  @override
  String get errorInsecure =>
      'កំណែនេះមិនអនុញ្ញាតឱ្យភ្ជាប់ទៅម៉ាស៊ីនមេដែលមិនប្រើ HTTPS ទេ។';

  @override
  String get errorUnknown => 'មានបញ្ហាអ្វីមួយ។ សូមព្យាយាមម្ដងទៀត។';

  @override
  String get nativeSdkUnavailable =>
      'សេវានេះមិនទាន់មាននៅក្នុងកំណែកម្មវិធីនេះនៅឡើយទេ';

  @override
  String get nativeSdkSignedOut => 'សូមចូលគណនីម្ដងទៀតដើម្បីប្រើសេវានេះ។';

  @override
  String get nativeSdkRefreshFailed =>
      'មិនអាចបន្តវគ្គរបស់អ្នកបានទេ។ សូមពិនិត្យការតភ្ជាប់ ហើយព្យាយាមម្ដងទៀត។';

  @override
  String get nativeSdkError => 'សេវាបានរាយការណ៍ពីកំហុសមួយ។';

  @override
  String nativeSdkErrorDetail(String detail) {
    return 'សេវាបានរាយការណ៍ពីកំហុស៖ $detail';
  }

  @override
  String get validationEmailRequired => 'សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលរបស់អ្នក';

  @override
  String get validationEmailInvalid => 'សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលដែលត្រឹមត្រូវ';

  @override
  String get validationNameRequired => 'សូមបញ្ចូលឈ្មោះរបស់អ្នក';

  @override
  String get validationNameTooLong => 'ឈ្មោះវែងពេក (អតិបរមា ១០០ តួអក្សរ)';

  @override
  String get validationPasswordRequired => 'សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក';

  @override
  String get validationNewPasswordRequired => 'សូមបញ្ចូលពាក្យសម្ងាត់';

  @override
  String get validationPasswordTooShort => 'ប្រើយ៉ាងហោចណាស់ ១០ តួអក្សរ';

  @override
  String get validationPasswordTooLong => 'ប្រើមិនលើសពី ១២៨ តួអក្សរ';

  @override
  String get validationPasswordSameAsEmail =>
      'ពាក្យសម្ងាត់ត្រូវតែខុសពីអ៊ីមែលរបស់អ្នក';

  @override
  String get validationTokenRequired => 'សូមបិទភ្ជាប់តំណ ឬលេខកូដពីអ៊ីមែល';

  @override
  String get passwordHint => 'យ៉ាងហោចណាស់ ១០ តួអក្សរ និងមិនដូចអ៊ីមែលរបស់អ្នក។';

  @override
  String get showPassword => 'បង្ហាញពាក្យសម្ងាត់';

  @override
  String get hidePassword => 'លាក់ពាក្យសម្ងាត់';

  @override
  String get fieldEmail => 'អ៊ីមែល';

  @override
  String get fieldPassword => 'ពាក្យសម្ងាត់';

  @override
  String get fieldFullName => 'ឈ្មោះពេញ';

  @override
  String get loginTitle => 'ចូលគណនី';

  @override
  String get loginSubtitle =>
      'សូមស្វាគមន៍ការត្រឡប់មកវិញ។ ចូលគណនីដើម្បីប្រើសេវារបស់អ្នក។';

  @override
  String get loginButton => 'ចូល';

  @override
  String get loginFailed =>
      'យើងមិនអាចឱ្យអ្នកចូលបានទេ។ សូមពិនិត្យអ៊ីមែល និងពាក្យសម្ងាត់ ហើយប្រាកដថាអ្នកបានផ្ទៀងផ្ទាត់អាសយដ្ឋានអ៊ីមែលរួចហើយ។';

  @override
  String get loginNoticeExpired =>
      'វគ្គរបស់អ្នកបានផុតកំណត់។ សូមចូលគណនីម្ដងទៀត។';

  @override
  String loginNoticeAccountDeleted(String date) {
    return 'គណនីរបស់អ្នកនឹងត្រូវលុបនៅថ្ងៃទី $date។ សូមចូលគណនីមុនថ្ងៃនោះ ដើម្បីស្ដារវាឡើងវិញ។';
  }

  @override
  String get loginNoticeAccountDeletedNoDate =>
      'គណនីរបស់អ្នកត្រូវបានកំណត់ពេលលុប។ សូមចូលគណនីម្ដងទៀតមុនពេលរយៈពេលអនុគ្រោះផុតកំណត់ ដើម្បីរក្សាគណនីនេះទុក។';

  @override
  String get loginNoAccount => 'មិនទាន់មានគណនីមែនទេ? ចុះឈ្មោះ';

  @override
  String get registerTitle => 'បង្កើតគណនី';

  @override
  String get registerSubtitle => 'បង្កើតគណនីរបស់អ្នក ដើម្បីប្រើប្រាស់សេវា។';

  @override
  String get registerButton => 'បង្កើតគណនី';

  @override
  String get registerCheckDetails => 'សូមពិនិត្យព័ត៌មានដែលអ្នកបានបញ្ចូល។';

  @override
  String get registerHaveAccount => 'មានគណនីរួចហើយមែនទេ? ចូល';

  @override
  String get verifyTitle => 'សូមពិនិត្យអ៊ីមែលរបស់អ្នក';

  @override
  String verifySubtitle(String email) {
    return 'ប្រសិនបើយើងអាចបង្កើតគណនីសម្រាប់ $email បាន យើងបានផ្ញើតំណផ្ទៀងផ្ទាត់ទៅអ៊ីមែលនោះហើយ។';
  }

  @override
  String get verifyTokenLabel => 'តំណ ឬលេខកូដផ្ទៀងផ្ទាត់';

  @override
  String get verifyPasswordLabel => 'ពាក្យសម្ងាត់ដែលអ្នកបានចុះឈ្មោះ';

  @override
  String get verifyPasswordHelper => 'សូមបញ្ចូលម្ដងទៀតដើម្បីបញ្ជាក់ថាជាអ្នក។';

  @override
  String get verifyButton => 'ផ្ទៀងផ្ទាត់អ៊ីមែល';

  @override
  String get verifyBackToSignIn => 'ត្រឡប់ទៅទំព័រចូល';

  @override
  String get verifySuccess =>
      'បានផ្ទៀងផ្ទាត់អ៊ីមែលហើយ។ ឥឡូវនេះអ្នកអាចចូលគណនីបានហើយ។';

  @override
  String get verifyFailed =>
      'តំណ ឬពាក្យសម្ងាត់មិនត្រូវគ្នា ឬតំណបានផុតកំណត់។ សូមពិនិត្យទាំងពីរ ឬចុះឈ្មោះម្ដងទៀតដើម្បីទទួលបានតំណថ្មី។';

  @override
  String get navHome => 'ទំព័រដើម';

  @override
  String get navMiniApps => 'មីនីអេប';

  @override
  String get navCards => 'កាត';

  @override
  String get navAccount => 'គណនី';

  @override
  String get homeMiniAppsSection => 'មីនីអេប';

  @override
  String get homeSeeMore => 'មើលបន្ថែម';

  @override
  String get homeRegulatorsSection => 'និយតករក្រោមឱវាទ អ.ស.ហ.';

  @override
  String get homeSearchHint => 'ស្វែងរក...';

  @override
  String get homeAccountTooltip => 'គណនី';

  @override
  String get homeNotificationsTooltip => 'ការជូនដំណឹង';

  @override
  String get homeCatalogLoadFailed =>
      'មិនអាចផ្ទុកមីនីអេបបានទេ។ សូមព្យាយាមម្ដងទៀត។';

  @override
  String get homeNoMiniApps => 'មិនទាន់មានមីនីអេបនៅឡើយទេ។';

  @override
  String get regulatorAppsEmpty => 'ស្ថាប័ននេះមិនទាន់មានមីនីអេបនៅឡើយទេ។';

  @override
  String get homeNoSearchResults =>
      'គ្មានមីនីអេបដែលត្រូវនឹងការស្វែងរករបស់អ្នកទេ។';

  @override
  String get homeServicesTitle => 'ចូលប្រើសេវារបស់យើង';

  @override
  String get homeServicesSubtitle =>
      'ស្នើសុំសេវា តាមដានសំណើ និងទទួលការជូនដំណឹង';

  @override
  String get homeCamDigiKeyButton => 'ចូលប្រើជាមួយ CamDigiKey >';

  @override
  String get homeBannerTagline => 'កម្មវិធីមួយ សម្រាប់សេវាជាច្រើន';

  @override
  String get homeSignedIn => 'បានចូលគណនី';

  @override
  String get homeWidgetSlotHint => 'ចុចឱ្យជាប់លើកម្មវិធី ហើយអូសមកទីនេះ';

  @override
  String get homeWidgetOpen => 'បើក';

  @override
  String get homeWorkspaceAddWidget => 'ដាក់ជាវិដជែត';

  @override
  String get homeWorkspaceRemoveWidget => 'ដកវិដជែតចេញ';

  @override
  String get homeWorkspaceMoveEarlier => 'ផ្លាស់ទីទៅមុខ';

  @override
  String get homeWorkspaceMoveLater => 'ផ្លាស់ទីទៅក្រោយ';

  @override
  String widgetNeedsConsent(String app) {
    return 'អនុញ្ញាតឱ្យ $app បង្ហាញសេចក្ដីសង្ខេបនៅលើទំព័រដើម។';
  }

  @override
  String get widgetAllow => 'អនុញ្ញាត';

  @override
  String get signOut => 'ចាកចេញ';

  @override
  String get deepLinkLeaveTitle => 'ចាកចេញពីកម្មវិធីបច្ចុប្បន្ន?';

  @override
  String get deepLinkLeaveBody =>
      'អ្នកហៀបនឹងបើកមីនីអេបមួយផ្សេងទៀត។ តើអ្នកចង់បន្តទេ?';

  @override
  String get deepLinkAppNotFound => 'រកមិនឃើញកម្មវិធីនេះក្នុងបញ្ជីទេ។';

  @override
  String termsDialogTitle(String appName) {
    return 'លក្ខខណ្ឌប្រើប្រាស់សម្រាប់ $appName';
  }

  @override
  String get miniAppInvalidId => 'លេខសម្គាល់មីនីអេបមិនត្រឹមត្រូវ។';

  @override
  String miniAppExternalOpenFailed(String target) {
    return 'មិនអាចបើកកម្មវិធីខាងក្រៅបានទេ៖ $target';
  }

  @override
  String get miniAppDefaultName => 'មីនីអេប';

  @override
  String miniAppUnavailableUntil(String version) {
    return 'មិនអាចប្រើបានទេ រហូតដល់ Super App v$version';
  }

  @override
  String get miniAppUnavailableFuture =>
      'មិនអាចប្រើបានទេ រហូតដល់កំណែ Super App នាពេលខាងមុខ';

  @override
  String get consentRequiredPermissions => 'ការអនុញ្ញាតដែលត្រូវការ';

  @override
  String get consentTerms => 'លក្ខខណ្ឌប្រើប្រាស់';

  @override
  String get consentPrivacy => 'គោលការណ៍ឯកជនភាព';

  @override
  String consentTermsTitle(String appName) {
    return 'លក្ខខណ្ឌសេវារបស់ $appName';
  }

  @override
  String consentPrivacyTitle(String appName) {
    return 'គោលការណ៍ឯកជនភាពរបស់ $appName';
  }

  @override
  String get consentAgreeOpen => 'យល់ព្រម និងបើក';

  @override
  String get consentVerifiedPartner => 'ដៃគូដែលបានផ្ទៀងផ្ទាត់';

  @override
  String get consentDefaultDescription =>
      'មីនីអេបដែលបានផ្ទៀងផ្ទាត់នេះដំណើរការយ៉ាងរលូននៅក្នុង Super App។';

  @override
  String get consentPermissionFallback => 'ការអនុញ្ញាត';

  @override
  String get standbyBadge => 'បានបញ្ចូលកញ្ចប់ (កំពុងរង់ចាំការបង្កើតឡើងវិញ)';

  @override
  String get standbyIdentifier => 'លេខសម្គាល់';

  @override
  String get standbyPackageName => 'ឈ្មោះកញ្ចប់';

  @override
  String get standbyPackageDeclared => 'បានប្រកាសតាម Git / Nexus';

  @override
  String get standbyVersion => 'កំណែ';

  @override
  String get standbyMethod => 'វិធីសាស្ត្រ';

  @override
  String get standbyMethodFlutter => 'កញ្ចប់ Flutter (AST Injection)';

  @override
  String get standbyBackHome => 'ត្រឡប់ទៅទំព័រដើម';

  @override
  String get termsNoText =>
      'អ្នកអភិវឌ្ឍមិនបានផ្ដល់អត្ថបទគោលការណ៍ជាក់លាក់ទេ។ សូមយោងទៅលក្ខខណ្ឌស្តង់ដាររបស់ FSA Super App។';

  @override
  String get termsUnderstand => 'ខ្ញុំយល់ហើយ';

  @override
  String webMiniAppOpening(String url) {
    return 'កំពុងបើកមីនីអេបវេប\n$url';
  }

  @override
  String get offlineBanner =>
      'គ្មានអ៊ីនធឺណិត — កំពុងបង្ហាញខ្លឹមសារដែលបានរក្សាទុក';

  @override
  String get offlineOpenMiniApp => 'សូមភ្ជាប់អ៊ីនធឺណិតដើម្បីបើកសេវានេះ។';

  @override
  String get offlineActionBlocked => 'សូមភ្ជាប់អ៊ីនធឺណិតដើម្បីធ្វើសកម្មភាពនេះ។';

  @override
  String lastUpdatedAt(String time) {
    return 'ធ្វើបច្ចុប្បន្នភាពចុងក្រោយ $time';
  }

  @override
  String get forceUpdateTitle => 'តម្រូវឱ្យធ្វើបច្ចុប្បន្នភាព';

  @override
  String get forceUpdateBody =>
      'កំណែកម្មវិធីនេះលែងត្រូវបានគាំទ្រហើយ។ សូមធ្វើបច្ចុប្បន្នភាពដើម្បីបន្តប្រើប្រាស់។';

  @override
  String get forceUpdateButton => 'ធ្វើបច្ចុប្បន្នភាពឥឡូវនេះ';

  @override
  String get updateAvailableTitle => 'មានកំណែថ្មី';

  @override
  String get updateAvailableBody =>
      'មានកំណែថ្មីនៃកម្មវិធី ដែលមានការកែលម្អ និងការជួសជុល។';

  @override
  String get updateLater => 'ពេលក្រោយ';

  @override
  String get updateNow => 'ធ្វើបច្ចុប្បន្នភាព';

  @override
  String get storeUnavailable =>
      'មិនអាចបើកហាងកម្មវិធីបានទេ។ សូមធ្វើបច្ចុប្បន្នភាពកម្មវិធីពីហាងកម្មវិធីរបស់អ្នក។';

  @override
  String get honorificMr => 'លោក';

  @override
  String get honorificMrs => 'លោកស្រី';

  @override
  String get honorificMiss => 'កញ្ញា';

  @override
  String get honorificHe => 'ឯកឧត្តម';

  @override
  String get honorificLokChumteav => 'លោកជំទាវ';

  @override
  String get honorificDr => 'បណ្ឌិត';

  @override
  String get accountPersonalInfo => 'ព័ត៌មានផ្ទាល់ខ្លួន និង ការងារ';

  @override
  String get accountLanguage => 'ភាសា';

  @override
  String get accountSettings => 'ការកំណត់';

  @override
  String get accountSecurity => 'សុវត្ថិភាព និងគណនី';

  @override
  String get accountStatusActive => 'កំពុងដំណើរការ';

  @override
  String get accountPosition => 'តួនាទី';

  @override
  String get accountUnit => 'អង្គភាព';

  @override
  String get accountStaffId => 'អត្តលេខ';

  @override
  String get accountVerified => 'បានផ្ទៀងផ្ទាត់';

  @override
  String get accountShare => 'ចែករំលែកព័ត៌មាន';

  @override
  String get accountChangePhoto => 'ប្ដូររូបថត';

  @override
  String get accountLoadFailed => 'មិនអាចផ្ទុកព័ត៌មានរបស់អ្នកបានទេ។';

  @override
  String labelWithColon(String label) {
    return '$label ៖';
  }

  @override
  String appVersionLabel(String version) {
    return 'កំណែ $version';
  }

  @override
  String get signOutConfirmTitle => 'ចាកចេញ?';

  @override
  String get signOutConfirmBody =>
      'អ្នកនឹងត្រូវចូលគណនីម្ដងទៀត ដើម្បីប្រើប្រាស់សេវារបស់អ្នក។';

  @override
  String shareStaffIdLine(String id) {
    return 'អត្តលេខ៖ $id';
  }

  @override
  String get fieldHonorific => 'គោរមងារ';

  @override
  String get fieldHonorificNone => 'គ្មាន';

  @override
  String get fieldEmailReadOnly => 'មិនអាចប្ដូរអ៊ីមែលរបស់អ្នកនៅទីនេះបានទេ។';

  @override
  String get validationStaffIdInvalid => 'ប្រើតែអក្សរ លេខ និងសញ្ញា - ប៉ុណ្ណោះ';

  @override
  String validationTooLong(int max) {
    return 'វែងពេក (អតិបរមា $max តួអក្សរ)';
  }

  @override
  String get profileSave => 'រក្សាទុក';

  @override
  String get profileSaved => 'ព័ត៌មានរបស់អ្នកត្រូវបានរក្សាទុក។';

  @override
  String get avatarTakePhoto => 'ថតរូប';

  @override
  String get avatarChooseGallery => 'ជ្រើសរើសពីវិចិត្រសាល';

  @override
  String get avatarRemove => 'លុបរូបថត';

  @override
  String get avatarUpdated => 'រូបថតប្រវត្តិរូបត្រូវបានធ្វើបច្ចុប្បន្នភាព។';

  @override
  String get avatarRemoved => 'រូបថតប្រវត្តិរូបត្រូវបានលុប។';

  @override
  String get errorCurrentPasswordIncorrect =>
      'ពាក្យសម្ងាត់បច្ចុប្បន្នរបស់អ្នកមិនត្រឹមត្រូវទេ។';

  @override
  String get errorPasswordIncorrect => 'ពាក្យសម្ងាត់របស់អ្នកមិនត្រឹមត្រូវទេ។';

  @override
  String get errorPasswordReused =>
      'សូមជ្រើសរើសពាក្យសម្ងាត់ដែលអ្នកមិនទាន់ប្រើ។';

  @override
  String get errorImageTooLarge =>
      'រូបភាពនោះធំពេក។ សូមជ្រើសរើសរូបភាពតូចជាង ២ MB។';

  @override
  String get errorImageType => 'អនុញ្ញាតតែរូបភាព JPEG, PNG ឬ WebP ប៉ុណ្ណោះ។';

  @override
  String get legalPrivacyPolicy => 'គោលការណ៍ឯកជនភាព';

  @override
  String get legalTerms => 'លក្ខខណ្ឌប្រើប្រាស់';

  @override
  String get legalNotAvailable => 'ឯកសារនេះមិនទាន់មាននៅឡើយទេ។';

  @override
  String get legalOpenInBrowser => 'បើកក្នុងកម្មវិធីរុករក';

  @override
  String get legalOpenedInBrowser => 'បានបើកក្នុងកម្មវិធីរុករករបស់អ្នក។';

  @override
  String get legalOpenFailed =>
      'មិនអាចបើកកម្មវិធីរុករកបានទេ។ សូមព្យាយាមម្ដងទៀត។';

  @override
  String get legalLoadFailed =>
      'មិនអាចផ្ទុកទំព័រនេះបានទេ។ សូមពិនិត្យការតភ្ជាប់ ហើយព្យាយាមម្ដងទៀត។';

  @override
  String get changePasswordTitle => 'ប្ដូរពាក្យសម្ងាត់';

  @override
  String get changePasswordRequiredTitle => 'ជ្រើសរើសពាក្យសម្ងាត់របស់អ្នក';

  @override
  String get changePasswordRequiredBody =>
      'គណនីរបស់អ្នកត្រូវបានបង្កើតដោយពាក្យសម្ងាត់ដែលអ្នកផ្សេងបានជ្រើសរើស។ សូមកំណត់ពាក្យសម្ងាត់ផ្ទាល់ខ្លួនដើម្បីបន្ត។';

  @override
  String get fieldCurrentPassword => 'ពាក្យសម្ងាត់បច្ចុប្បន្ន';

  @override
  String get fieldNewPassword => 'ពាក្យសម្ងាត់ថ្មី';

  @override
  String get fieldConfirmPassword => 'បញ្ជាក់ពាក្យសម្ងាត់ថ្មី';

  @override
  String get validationPasswordMismatch => 'ពាក្យសម្ងាត់មិនដូចគ្នាទេ';

  @override
  String get changePasswordSuccess =>
      'បានប្ដូរពាក្យសម្ងាត់ហើយ។ ឧបករណ៍ផ្សេងទៀតត្រូវបានចាកចេញ។';

  @override
  String get deleteAccountTitle => 'លុបគណនី';

  @override
  String get deleteAccountHeading => 'មុនពេលលុបគណនីរបស់អ្នក';

  @override
  String get deleteAccountPointSignOut =>
      'អ្នកនឹងត្រូវចាកចេញពីឧបករណ៍ទាំងអស់របស់អ្នកភ្លាមៗ។';

  @override
  String get deleteAccountPointGrace =>
      'អ្នកអាចស្ដារគណនីរបស់អ្នកវិញ ដោយចូលគណនីក្នុងរយៈពេល ៣០ ថ្ងៃ។';

  @override
  String get deleteAccountPointPermanent =>
      'ក្រោយ ៣០ ថ្ងៃ ព័ត៌មានផ្ទាល់ខ្លួន រូបថត និងវគ្គរបស់អ្នកនឹងត្រូវលុបជាអចិន្ត្រៃយ៍។';

  @override
  String get deleteAccountUnderstand => 'ខ្ញុំយល់ហើយ';

  @override
  String get deleteAccountButton => 'លុបគណនីរបស់ខ្ញុំ';

  @override
  String get deleteAccountDialogTitle => 'លុបគណនីរបស់អ្នក?';

  @override
  String get deleteAccountDialogBody =>
      'អ្នកនឹងត្រូវចាកចេញពីគ្រប់ឧបករណ៍។ សូមចូលគណនីក្នុងរយៈពេល ៣០ ថ្ងៃ ប្រសិនបើអ្នកប្ដូរចិត្ត។';

  @override
  String get deleteAccountConfirm => 'លុប';

  @override
  String get accountRestoredNotice =>
      'សូមស្វាគមន៍ការត្រឡប់មកវិញ — ការលុបគណនីរបស់អ្នកត្រូវបានលុបចោល។';

  @override
  String get filterAll => 'ទាំងអស់';

  @override
  String get comingSoon => 'នឹងមានឆាប់ៗនេះ';

  @override
  String get miniAppsSearchHint => 'ស្វែងរកមីនីអេប';

  @override
  String get miniAppCategoryLicensing => 'អាជ្ញាបណ្ណ';

  @override
  String get miniAppCategoryReporting => 'ការរាយការណ៍';

  @override
  String get miniAppCategoryInsurance => 'ធានារ៉ាប់រង';

  @override
  String get miniAppCategorySocialSecurity => 'សន្តិសុខសង្គម';

  @override
  String get miniAppCategoryServices => 'សេវា';

  @override
  String get miniAppCategoryOther => 'ផ្សេងៗ';

  @override
  String get regulatorNameFsa => 'អាជ្ញាធរសេវាហិរញ្ញវត្ថុមិនមែនធនាគារ';

  @override
  String get regulatorNameAcar => 'និយតករគណនេយ្យ និងសវនកម្ម';

  @override
  String get regulatorNameIrc => 'និយតករធានារ៉ាប់រងកម្ពុជា';

  @override
  String get regulatorNameSsr => 'និយតករសន្តិសុខសង្គម';

  @override
  String get regulatorNameTr => 'និយតករបរធនបាលកិច្ច';

  @override
  String get regulatorNameFtc => 'មជ្ឈមណ្ឌលបច្ចេកវិទ្យាហិរញ្ញវត្ថុ';

  @override
  String get regulatorNameIau => 'អង្គភាពសវនកម្មផ្ទៃក្នុង';

  @override
  String get regulatorNameRpr => 'និយតករអាជីវកម្មអចលនវត្ថនិងបញ្ចាំ';

  @override
  String get regulatorNameSer => 'និយតករមូលបត្រកម្ពុជា';

  @override
  String get miniAppsLayoutSettings => 'ការកំណត់ផ្ទាំងកម្មវិធី';

  @override
  String get miniAppsHiddenSection => 'កម្មវិធីបានលាក់ទុក';

  @override
  String miniAppsHideApp(String app) {
    return 'លាក់ $app';
  }

  @override
  String miniAppsShowApp(String app) {
    return 'បង្ហាញ $app';
  }

  @override
  String get miniAppsNoVisibleApps => 'គ្មានកម្មវិធីនៅលើផ្ទាំងទេ។';

  @override
  String get miniAppsNoHiddenApps => 'គ្មានកម្មវិធីបានលាក់ទុកទេ។';

  @override
  String get miniAppsLayoutSave => 'រក្សាទុក';

  @override
  String get miniAppsLayoutSaved => 'បានរក្សាទុកការកំណត់ផ្ទាំង។';

  @override
  String get regulatorsHeading => 'អង្គភាពក្រោមឱវាទ អ.ស.ហ.';

  @override
  String get miniAppsFilterTooltip => 'តម្រង';

  @override
  String get miniAppsFilterTitle => 'ចម្រោះ';

  @override
  String get miniAppsFilterRegulators => 'ប្រភេទស្ថាប័ន ឬ និយតករ';

  @override
  String get miniAppsFilterServiceType => 'ប្រភេទសេវា';

  @override
  String get miniAppsFilterApply => 'ច្រោះព័ត៌មាន';

  @override
  String get miniAppsAllHidden =>
      'កម្មវិធីទាំងអស់ត្រូវបានលាក់។ សូមបើកការកំណត់ផ្ទាំងកម្មវិធី ដើម្បីបង្ហាញវាវិញ។';

  @override
  String get cardsReportedLost => 'បានរាយការណ៍ថាបាត់';

  @override
  String get cardScreenTitle => 'កាត';

  @override
  String cardImageLabel(String type, String holder, String side) {
    return '$type, $holder, $side';
  }

  @override
  String get cardSideFront => 'ផ្នែកខាងមុខ';

  @override
  String get cardSideBack => 'ផ្នែកខាងក្រោយ';

  @override
  String get cardTurnOver => 'បង្វិលកាត';

  @override
  String get cardReportLost => 'រាយការណ៍បាត់កាត';

  @override
  String get cardLostReported => 'បានរាយការណ៍បាត់កាត';

  @override
  String get cardReportLostTitle => 'រាយការណ៍ថាកាតនេះបាត់?';

  @override
  String get cardReportLostBody =>
      'កាតនៅតែមាននៅក្នុងកាបូបរបស់អ្នក ដោយសម្គាល់ថាបាត់។';

  @override
  String get cardReportLostConfirm => 'រាយការណ៍បាត់';

  @override
  String get cardMarkedLost => 'បានសម្គាល់កាតថាបាត់។';

  @override
  String get cardShare => 'ចែករំលែកកាត';

  @override
  String get cardDownload => 'ទាញយកកាត';

  @override
  String get cardSaved => 'បានរក្សាទុកក្នុងរូបថត។';

  @override
  String get cardSaveFailed => 'មិនអាចរក្សាទុកកាតបានទេ។';

  @override
  String get cardShareFailed => 'មិនអាចចែករំលែកកាតបានទេ។';

  @override
  String get cardNotInWallet => 'កាតនេះលែងមាននៅក្នុងកាបូបរបស់អ្នកហើយ។';

  @override
  String get cardScanTitle => 'ស្កេន QR កាត';

  @override
  String get cardScanHint => 'តម្រង់កាមេរ៉ាទៅកូដ QR នៅលើកាតរបស់អ្នក។';

  @override
  String get cardScanFromPhoto => 'ពីរូបថត';

  @override
  String get cardScanTorch => 'ពិល';

  @override
  String get cardScanNotFsa => 'កូដ QR នេះមិនមែនជាកាត អ.ស.ហ. ទេ។';

  @override
  String get cardScanNoQr => 'រកមិនឃើញកូដ QR នៅក្នុងរូបថតនោះទេ។';

  @override
  String get cardScanAlreadyAdded => 'កាតនេះមាននៅក្នុងកាបូបរបស់អ្នករួចហើយ។';

  @override
  String get cardScanPermissionDenied =>
      'ការចូលប្រើកាមេរ៉ាត្រូវបានបិទ។ សូមបើកវានៅក្នុងការកំណត់ ដើម្បីស្កេន ឬជ្រើសរើសរូបថត។';

  @override
  String get cardScanCameraError =>
      'កាមេរ៉ាមិនអាចចាប់ផ្ដើមបានទេ។ អ្នកនៅតែអាចជ្រើសរើសរូបថតបាន។';

  @override
  String get cardScanOpenSettings => 'បើកការកំណត់';

  @override
  String get cardPreviewTitle => 'បន្ថែមកាតនេះ?';

  @override
  String get cardsAdd => 'បន្ថែមកាត';

  @override
  String get cardAdded => 'បានបន្ថែមកាត។';

  @override
  String get cardsHeading => 'កាតរបស់ខ្ញុំ';

  @override
  String get cardsEmpty =>
      'បន្ថែមកាតសម្គាល់ខ្លួន អ.ស.ហ. របស់អ្នក ដោយស្កេនកូដ QR នៅលើកាត។';

  @override
  String get cardsScanToAdd => 'ស្កេន QR ដើម្បីបន្ថែមកាត';

  @override
  String get cardsMoreTooltip => 'ជម្រើសបន្ថែម';

  @override
  String get cardsRemove => 'ដកកាតចេញ';

  @override
  String get cardsRemoveTitle => 'ដកកាតនេះចេញ?';

  @override
  String get cardsRemoveBody => 'អ្នកអាចបន្ថែមវាម្ដងទៀតដោយស្កេនកូដ QR របស់វា។';

  @override
  String get cardsRemoveConfirm => 'ដកចេញ';

  @override
  String get cardsRemoved => 'បានដកកាតចេញ។';
}
