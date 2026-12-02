// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'FSA Super App';

  @override
  String get languageKhmer => 'ខ្មែរ';

  @override
  String get languageEnglish => 'English';

  @override
  String get commonRetry => 'Retry';

  @override
  String get commonCancel => 'Cancel';

  @override
  String get commonDecline => 'Decline';

  @override
  String get commonAccept => 'Accept';

  @override
  String get commonProceed => 'Proceed';

  @override
  String get splashLoading => 'Loading...';

  @override
  String get errorNetwork =>
      'Can\'t reach the server. Check your connection and try again.';

  @override
  String get errorTimeout =>
      'The server took too long to respond. Please try again.';

  @override
  String get errorSessionExpired =>
      'Your session has expired. Please sign in again.';

  @override
  String get errorRequestRejected => 'The request was not accepted.';

  @override
  String get errorRateLimited =>
      'Too many attempts. Please wait a while and try again.';

  @override
  String errorRateLimitedMinutes(int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: 'Too many attempts. Try again in about $minutes minutes.',
      one: 'Too many attempts. Try again in about 1 minute.',
    );
    return '$_temp0';
  }

  @override
  String get errorServer => 'The server had a problem. Please try again later.';

  @override
  String get errorMalformed => 'Unexpected response from the server.';

  @override
  String get errorInsecure =>
      'This build refuses to talk to a non-HTTPS server.';

  @override
  String get errorUnknown => 'Something went wrong. Please try again.';

  @override
  String get nativeSdkUnavailable =>
      'This service isn\'t available in this app version yet';

  @override
  String get nativeSdkSignedOut => 'Please sign in again to use this service.';

  @override
  String get nativeSdkRefreshFailed =>
      'Couldn\'t refresh your session. Check your connection and try again.';

  @override
  String get nativeSdkError => 'The service reported an error.';

  @override
  String nativeSdkErrorDetail(String detail) {
    return 'The service reported an error: $detail';
  }

  @override
  String get validationEmailRequired => 'Enter your email address';

  @override
  String get validationEmailInvalid => 'Enter a valid email address';

  @override
  String get validationNameRequired => 'Enter your name';

  @override
  String get validationNameTooLong => 'Name is too long (100 characters max)';

  @override
  String get validationPasswordRequired => 'Enter your password';

  @override
  String get validationNewPasswordRequired => 'Enter a password';

  @override
  String get validationPasswordTooShort => 'Use at least 10 characters';

  @override
  String get validationPasswordTooLong => 'Use at most 128 characters';

  @override
  String get validationPasswordSameAsEmail =>
      'Password must be different from your email';

  @override
  String get validationTokenRequired => 'Paste the link or code from the email';

  @override
  String get passwordHint =>
      'At least 10 characters, and not the same as your email.';

  @override
  String get showPassword => 'Show password';

  @override
  String get hidePassword => 'Hide password';

  @override
  String get fieldEmail => 'Email';

  @override
  String get fieldPassword => 'Password';

  @override
  String get fieldFullName => 'Full name';

  @override
  String get loginTitle => 'Sign in';

  @override
  String get loginSubtitle => 'Welcome back. Sign in to use your services.';

  @override
  String get loginButton => 'Sign in';

  @override
  String get loginFailed =>
      'We couldn\'t sign you in. Check your email and password, and make sure you\'ve verified your email address.';

  @override
  String get loginNoticeExpired =>
      'Your session expired. Please sign in again.';

  @override
  String loginNoticeAccountDeleted(String date) {
    return 'Your account will be deleted on $date. Sign in before then to restore it.';
  }

  @override
  String get loginNoticeAccountDeletedNoDate =>
      'Your account is scheduled for deletion. Sign in again before the grace period ends to keep it.';

  @override
  String get loginNoAccount => 'Don\'t have an account? Register';

  @override
  String get registerTitle => 'Create account';

  @override
  String get registerSubtitle => 'Create your account to use the services.';

  @override
  String get registerButton => 'Create account';

  @override
  String get registerCheckDetails => 'Please check the details you entered.';

  @override
  String get registerHaveAccount => 'Already have an account? Sign in';

  @override
  String get verifyTitle => 'Check your email';

  @override
  String verifySubtitle(String email) {
    return 'If we can create an account for $email, we\'ve sent it a verification link.';
  }

  @override
  String get verifyTokenLabel => 'Verification link or code';

  @override
  String get verifyPasswordLabel => 'Password you registered with';

  @override
  String get verifyPasswordHelper => 'Re-enter it to confirm it is you.';

  @override
  String get verifyButton => 'Verify email';

  @override
  String get verifyBackToSignIn => 'Back to sign in';

  @override
  String get verifySuccess => 'Email verified. You can sign in now.';

  @override
  String get verifyFailed =>
      'That link or password didn\'t match, or the link has expired. Check both, or register again to get a new link.';

  @override
  String get navHome => 'Home';

  @override
  String get navMiniApps => 'Mini apps';

  @override
  String get navCards => 'Cards';

  @override
  String get navAccount => 'Account';

  @override
  String get homeMiniAppsSection => 'Mini apps';

  @override
  String get homeSeeMore => 'See more';

  @override
  String get homeRegulatorsSection => 'Regulators under FSA supervision';

  @override
  String get homeSearchHint => 'Search...';

  @override
  String get homeAccountTooltip => 'Account';

  @override
  String get homeNotificationsTooltip => 'Notifications';

  @override
  String get homeCatalogLoadFailed =>
      'Could not load mini apps. Please try again.';

  @override
  String get homeNoMiniApps => 'No mini apps are available yet.';

  @override
  String get regulatorAppsEmpty => 'This organization has no mini apps yet.';

  @override
  String get homeNoSearchResults => 'No mini apps match your search.';

  @override
  String get homeServicesTitle => 'Access our services';

  @override
  String get homeServicesSubtitle =>
      'Request services, track requests and receive notifications';

  @override
  String get homeCamDigiKeyButton => 'Sign in with CamDigiKey >';

  @override
  String get homeBannerTagline => 'One app for many services';

  @override
  String get homeSignedIn => 'Signed in';

  @override
  String get homeWidgetSlotHint => 'Hold an app and drag it here';

  @override
  String get homeWidgetOpen => 'Open';

  @override
  String get homeWorkspaceAddWidget => 'Add as widget';

  @override
  String get homeWorkspaceRemoveWidget => 'Remove widget';

  @override
  String get homeWorkspaceMoveEarlier => 'Move earlier';

  @override
  String get homeWorkspaceMoveLater => 'Move later';

  @override
  String widgetNeedsConsent(String app) {
    return 'Allow $app to show its summary on Home.';
  }

  @override
  String get widgetAllow => 'Allow';

  @override
  String get signOut => 'Sign out';

  @override
  String get deepLinkLeaveTitle => 'Leave current app?';

  @override
  String get deepLinkLeaveBody =>
      'You are about to open another mini app. Do you want to proceed?';

  @override
  String get deepLinkAppNotFound => 'App not found in catalog.';

  @override
  String termsDialogTitle(String appName) {
    return 'Terms & Conditions for $appName';
  }

  @override
  String get miniAppInvalidId => 'Invalid mini app identifier.';

  @override
  String miniAppExternalOpenFailed(String target) {
    return 'Could not open external app: $target';
  }

  @override
  String get miniAppDefaultName => 'Mini App';

  @override
  String miniAppUnavailableUntil(String version) {
    return 'Unavailable until Super App v$version';
  }

  @override
  String get miniAppUnavailableFuture =>
      'Unavailable until a future Super App release';

  @override
  String get consentRequiredPermissions => 'REQUIRED PERMISSIONS';

  @override
  String get consentTerms => 'Terms & Conditions';

  @override
  String get consentPrivacy => 'Privacy Policy';

  @override
  String consentTermsTitle(String appName) {
    return '$appName Terms of Service';
  }

  @override
  String consentPrivacyTitle(String appName) {
    return '$appName Privacy Policy';
  }

  @override
  String get consentAgreeOpen => 'Agree & Open';

  @override
  String get consentVerifiedPartner => 'Verified Partner';

  @override
  String get consentDefaultDescription =>
      'This verified Mini App runs seamlessly inside the Super App environment.';

  @override
  String get consentPermissionFallback => 'Permission';

  @override
  String get standbyBadge => 'Package Injected (Awaiting Container Rebuild)';

  @override
  String get standbyIdentifier => 'Identifier';

  @override
  String get standbyPackageName => 'Package Name';

  @override
  String get standbyPackageDeclared => 'Declared via Git / Nexus';

  @override
  String get standbyVersion => 'Version';

  @override
  String get standbyMethod => 'Method';

  @override
  String get standbyMethodFlutter => 'Flutter Package (AST Injection)';

  @override
  String get standbyBackHome => 'Back to Home';

  @override
  String get termsNoText =>
      'No specific policy text was provided by the developer. Please refer to standard FSA Super App terms.';

  @override
  String get termsUnderstand => 'I Understand';

  @override
  String webMiniAppOpening(String url) {
    return 'Opening Web Mini App\n$url';
  }

  @override
  String get offlineBanner => 'You\'re offline — showing saved content';

  @override
  String get offlineOpenMiniApp =>
      'Connect to the internet to open this service.';

  @override
  String get offlineActionBlocked => 'Connect to the internet to do this.';

  @override
  String lastUpdatedAt(String time) {
    return 'Last updated $time';
  }

  @override
  String get forceUpdateTitle => 'Update required';

  @override
  String get forceUpdateBody =>
      'This version of the app is no longer supported. Please update to continue.';

  @override
  String get forceUpdateButton => 'Update now';

  @override
  String get updateAvailableTitle => 'Update available';

  @override
  String get updateAvailableBody =>
      'A new version of the app is available with improvements and fixes.';

  @override
  String get updateLater => 'Later';

  @override
  String get updateNow => 'Update';

  @override
  String get storeUnavailable =>
      'Could not open the store. Please update the app from your app store.';

  @override
  String get honorificMr => 'Mr.';

  @override
  String get honorificMrs => 'Mrs.';

  @override
  String get honorificMiss => 'Miss';

  @override
  String get honorificHe => 'H.E.';

  @override
  String get honorificLokChumteav => 'Lok Chumteav';

  @override
  String get honorificDr => 'Dr.';

  @override
  String get accountPersonalInfo => 'Personal & work information';

  @override
  String get accountLanguage => 'Language';

  @override
  String get accountSettings => 'Settings';

  @override
  String get accountSecurity => 'Security & account';

  @override
  String get accountStatusActive => 'Active';

  @override
  String get accountPosition => 'Position';

  @override
  String get accountUnit => 'Unit';

  @override
  String get accountStaffId => 'Staff ID';

  @override
  String get accountVerified => 'Verified';

  @override
  String get accountShare => 'Share profile';

  @override
  String get accountChangePhoto => 'Change photo';

  @override
  String get accountLoadFailed => 'Couldn\'t load your profile.';

  @override
  String labelWithColon(String label) {
    return '$label:';
  }

  @override
  String appVersionLabel(String version) {
    return 'Version $version';
  }

  @override
  String get signOutConfirmTitle => 'Sign out?';

  @override
  String get signOutConfirmBody =>
      'You\'ll need to sign in again to use your services.';

  @override
  String shareStaffIdLine(String id) {
    return 'Staff ID: $id';
  }

  @override
  String get fieldHonorific => 'Title';

  @override
  String get fieldHonorificNone => 'None';

  @override
  String get fieldEmailReadOnly => 'Your email can\'t be changed here.';

  @override
  String get validationStaffIdInvalid => 'Use letters, digits and dashes only';

  @override
  String validationTooLong(int max) {
    return 'Too long ($max characters max)';
  }

  @override
  String get profileSave => 'Save';

  @override
  String get profileSaved => 'Your information was saved.';

  @override
  String get avatarTakePhoto => 'Take photo';

  @override
  String get avatarChooseGallery => 'Choose from gallery';

  @override
  String get avatarRemove => 'Remove photo';

  @override
  String get avatarUpdated => 'Profile photo updated.';

  @override
  String get avatarRemoved => 'Profile photo removed.';

  @override
  String get errorCurrentPasswordIncorrect =>
      'Your current password is incorrect.';

  @override
  String get errorPasswordIncorrect => 'Your password is incorrect.';

  @override
  String get errorPasswordReused =>
      'Choose a password you\'re not already using.';

  @override
  String get errorImageTooLarge =>
      'That image is too large. Choose one under 2 MB.';

  @override
  String get errorImageType => 'Only JPEG, PNG or WebP images are allowed.';

  @override
  String get legalPrivacyPolicy => 'Privacy policy';

  @override
  String get legalTerms => 'Terms & conditions';

  @override
  String get legalNotAvailable => 'This document is not available yet.';

  @override
  String get legalOpenInBrowser => 'Open in browser';

  @override
  String get legalOpenedInBrowser => 'Opened in your browser.';

  @override
  String get legalOpenFailed => 'Couldn\'t open the browser. Please try again.';

  @override
  String get legalLoadFailed =>
      'Couldn\'t load this page. Check your connection and try again.';

  @override
  String get changePasswordTitle => 'Change password';

  @override
  String get changePasswordRequiredTitle => 'Choose your password';

  @override
  String get changePasswordRequiredBody =>
      'Your account was set up with a password someone else chose. Set your own to continue.';

  @override
  String get fieldCurrentPassword => 'Current password';

  @override
  String get fieldNewPassword => 'New password';

  @override
  String get fieldConfirmPassword => 'Confirm new password';

  @override
  String get validationPasswordMismatch => 'Passwords don\'t match';

  @override
  String get changePasswordSuccess =>
      'Password changed. Other devices were signed out.';

  @override
  String get deleteAccountTitle => 'Delete account';

  @override
  String get deleteAccountHeading => 'Before you delete your account';

  @override
  String get deleteAccountPointSignOut =>
      'You\'ll be signed out on all your devices right away.';

  @override
  String get deleteAccountPointGrace =>
      'You can restore your account by signing in within 30 days.';

  @override
  String get deleteAccountPointPermanent =>
      'After 30 days your profile, photo and sessions are permanently deleted.';

  @override
  String get deleteAccountUnderstand => 'I understand';

  @override
  String get deleteAccountButton => 'Delete my account';

  @override
  String get deleteAccountDialogTitle => 'Delete your account?';

  @override
  String get deleteAccountDialogBody =>
      'You\'ll be signed out everywhere. Sign in within 30 days if you change your mind.';

  @override
  String get deleteAccountConfirm => 'Delete';

  @override
  String get accountRestoredNotice =>
      'Welcome back — your account deletion was cancelled.';

  @override
  String get filterAll => 'All';

  @override
  String get comingSoon => 'Coming soon';

  @override
  String get miniAppsSearchHint => 'Search mini apps';

  @override
  String get miniAppCategoryLicensing => 'Licensing';

  @override
  String get miniAppCategoryReporting => 'Reporting';

  @override
  String get miniAppCategoryInsurance => 'Insurance';

  @override
  String get miniAppCategorySocialSecurity => 'Social security';

  @override
  String get miniAppCategoryServices => 'Services';

  @override
  String get miniAppCategoryOther => 'Other';

  @override
  String get regulatorNameFsa => 'Non-Bank Financial Services Authority';

  @override
  String get regulatorNameAcar => 'Accounting and Auditing Regulator';

  @override
  String get regulatorNameIrc => 'Insurance Regulator of Cambodia';

  @override
  String get regulatorNameSsr => 'Social Security Regulator';

  @override
  String get regulatorNameTr => 'Trust Regulator';

  @override
  String get regulatorNameFtc => 'FinTech Center';

  @override
  String get regulatorNameIau => 'Internal Audit Unit';

  @override
  String get regulatorNameRpr => 'Real Estate & Pawnshop Regulator';

  @override
  String get regulatorNameSer =>
      'Securities and Exchange Regulator of Cambodia';

  @override
  String get miniAppsLayoutSettings => 'App layout settings';

  @override
  String get miniAppsHiddenSection => 'Hidden apps';

  @override
  String miniAppsHideApp(String app) {
    return 'Hide $app';
  }

  @override
  String miniAppsShowApp(String app) {
    return 'Show $app';
  }

  @override
  String get miniAppsNoVisibleApps => 'No apps on the tab.';

  @override
  String get miniAppsNoHiddenApps => 'No hidden apps.';

  @override
  String get miniAppsLayoutSave => 'Save';

  @override
  String get miniAppsLayoutSaved => 'Layout saved.';

  @override
  String get regulatorsHeading =>
      'Organizations under the supervision of the FSA';

  @override
  String get miniAppsFilterTooltip => 'Filter';

  @override
  String get miniAppsFilterTitle => 'Filter';

  @override
  String get miniAppsFilterRegulators => 'Institution type or regulator';

  @override
  String get miniAppsFilterServiceType => 'Service type';

  @override
  String get miniAppsFilterApply => 'Apply filter';

  @override
  String get miniAppsAllHidden =>
      'All apps are hidden. Open App layout settings to show them.';

  @override
  String get cardsReportedLost => 'Reported lost';

  @override
  String get cardScreenTitle => 'Card';

  @override
  String cardImageLabel(String type, String holder, String side) {
    return '$type, $holder, $side';
  }

  @override
  String get cardSideFront => 'front';

  @override
  String get cardSideBack => 'back';

  @override
  String get cardTurnOver => 'Turn over';

  @override
  String get cardReportLost => 'Report lost card';

  @override
  String get cardLostReported => 'Lost card reported';

  @override
  String get cardReportLostTitle => 'Report this card as lost?';

  @override
  String get cardReportLostBody =>
      'The card stays in your wallet, marked as lost.';

  @override
  String get cardReportLostConfirm => 'Report lost';

  @override
  String get cardMarkedLost => 'Card marked as lost.';

  @override
  String get cardShare => 'Share card';

  @override
  String get cardDownload => 'Download card';

  @override
  String get cardSaved => 'Saved to Photos.';

  @override
  String get cardSaveFailed => 'Couldn\'t save the card.';

  @override
  String get cardShareFailed => 'Couldn\'t share the card.';

  @override
  String get cardNotInWallet => 'This card is no longer in your wallet.';

  @override
  String get cardScanTitle => 'Scan card QR';

  @override
  String get cardScanHint => 'Point the camera at the QR code on your card.';

  @override
  String get cardScanFromPhoto => 'From photo';

  @override
  String get cardScanTorch => 'Flashlight';

  @override
  String get cardScanNotFsa => 'This QR code isn\'t an FSA card.';

  @override
  String get cardScanNoQr => 'No QR code found in that photo.';

  @override
  String get cardScanAlreadyAdded => 'This card is already in your wallet.';

  @override
  String get cardScanPermissionDenied =>
      'Camera access is off. Turn it on in Settings to scan, or pick a photo.';

  @override
  String get cardScanCameraError =>
      'The camera couldn\'t start. You can still pick a photo.';

  @override
  String get cardScanOpenSettings => 'Open Settings';

  @override
  String get cardPreviewTitle => 'Add this card?';

  @override
  String get cardsAdd => 'Add card';

  @override
  String get cardAdded => 'Card added.';

  @override
  String get cardsHeading => 'My cards';

  @override
  String get cardsEmpty =>
      'Add your FSA ID card by scanning the QR code on it.';

  @override
  String get cardsScanToAdd => 'Scan QR to add card';

  @override
  String get cardsMoreTooltip => 'More options';

  @override
  String get cardsRemove => 'Remove card';

  @override
  String get cardsRemoveTitle => 'Remove this card?';

  @override
  String get cardsRemoveBody => 'You can add it again by scanning its QR code.';

  @override
  String get cardsRemoveConfirm => 'Remove';

  @override
  String get cardsRemoved => 'Card removed.';
}
