import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_km.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('km'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In en, this message translates to:
  /// **'FSA Super App'**
  String get appTitle;

  /// No description provided for @languageKhmer.
  ///
  /// In en, this message translates to:
  /// **'ខ្មែរ'**
  String get languageKhmer;

  /// No description provided for @languageEnglish.
  ///
  /// In en, this message translates to:
  /// **'English'**
  String get languageEnglish;

  /// No description provided for @commonRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get commonRetry;

  /// No description provided for @commonCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get commonCancel;

  /// No description provided for @commonDecline.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get commonDecline;

  /// No description provided for @commonAccept.
  ///
  /// In en, this message translates to:
  /// **'Accept'**
  String get commonAccept;

  /// No description provided for @commonProceed.
  ///
  /// In en, this message translates to:
  /// **'Proceed'**
  String get commonProceed;

  /// No description provided for @splashLoading.
  ///
  /// In en, this message translates to:
  /// **'Loading...'**
  String get splashLoading;

  /// No description provided for @errorNetwork.
  ///
  /// In en, this message translates to:
  /// **'Can\'t reach the server. Check your connection and try again.'**
  String get errorNetwork;

  /// No description provided for @errorTimeout.
  ///
  /// In en, this message translates to:
  /// **'The server took too long to respond. Please try again.'**
  String get errorTimeout;

  /// No description provided for @errorSessionExpired.
  ///
  /// In en, this message translates to:
  /// **'Your session has expired. Please sign in again.'**
  String get errorSessionExpired;

  /// No description provided for @errorRequestRejected.
  ///
  /// In en, this message translates to:
  /// **'The request was not accepted.'**
  String get errorRequestRejected;

  /// No description provided for @errorRateLimited.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Please wait a while and try again.'**
  String get errorRateLimited;

  /// No description provided for @errorRateLimitedMinutes.
  ///
  /// In en, this message translates to:
  /// **'{minutes, plural, =1{Too many attempts. Try again in about 1 minute.} other{Too many attempts. Try again in about {minutes} minutes.}}'**
  String errorRateLimitedMinutes(int minutes);

  /// No description provided for @errorServer.
  ///
  /// In en, this message translates to:
  /// **'The server had a problem. Please try again later.'**
  String get errorServer;

  /// No description provided for @errorMalformed.
  ///
  /// In en, this message translates to:
  /// **'Unexpected response from the server.'**
  String get errorMalformed;

  /// No description provided for @errorInsecure.
  ///
  /// In en, this message translates to:
  /// **'This build refuses to talk to a non-HTTPS server.'**
  String get errorInsecure;

  /// No description provided for @errorUnknown.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Please try again.'**
  String get errorUnknown;

  /// No description provided for @nativeSdkUnavailable.
  ///
  /// In en, this message translates to:
  /// **'This service isn\'t available in this app version yet'**
  String get nativeSdkUnavailable;

  /// No description provided for @nativeSdkSignedOut.
  ///
  /// In en, this message translates to:
  /// **'Please sign in again to use this service.'**
  String get nativeSdkSignedOut;

  /// No description provided for @nativeSdkRefreshFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t refresh your session. Check your connection and try again.'**
  String get nativeSdkRefreshFailed;

  /// No description provided for @nativeSdkError.
  ///
  /// In en, this message translates to:
  /// **'The service reported an error.'**
  String get nativeSdkError;

  /// No description provided for @nativeSdkErrorDetail.
  ///
  /// In en, this message translates to:
  /// **'The service reported an error: {detail}'**
  String nativeSdkErrorDetail(String detail);

  /// No description provided for @validationEmailRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter your email address'**
  String get validationEmailRequired;

  /// No description provided for @validationEmailInvalid.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid email address'**
  String get validationEmailInvalid;

  /// No description provided for @validationNameRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter your name'**
  String get validationNameRequired;

  /// No description provided for @validationNameTooLong.
  ///
  /// In en, this message translates to:
  /// **'Name is too long (100 characters max)'**
  String get validationNameTooLong;

  /// No description provided for @validationPasswordRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter your password'**
  String get validationPasswordRequired;

  /// No description provided for @validationNewPasswordRequired.
  ///
  /// In en, this message translates to:
  /// **'Enter a password'**
  String get validationNewPasswordRequired;

  /// No description provided for @validationPasswordTooShort.
  ///
  /// In en, this message translates to:
  /// **'Use at least 10 characters'**
  String get validationPasswordTooShort;

  /// No description provided for @validationPasswordTooLong.
  ///
  /// In en, this message translates to:
  /// **'Use at most 128 characters'**
  String get validationPasswordTooLong;

  /// No description provided for @validationPasswordSameAsEmail.
  ///
  /// In en, this message translates to:
  /// **'Password must be different from your email'**
  String get validationPasswordSameAsEmail;

  /// No description provided for @validationTokenRequired.
  ///
  /// In en, this message translates to:
  /// **'Paste the link or code from the email'**
  String get validationTokenRequired;

  /// No description provided for @passwordHint.
  ///
  /// In en, this message translates to:
  /// **'At least 10 characters, and not the same as your email.'**
  String get passwordHint;

  /// No description provided for @showPassword.
  ///
  /// In en, this message translates to:
  /// **'Show password'**
  String get showPassword;

  /// No description provided for @hidePassword.
  ///
  /// In en, this message translates to:
  /// **'Hide password'**
  String get hidePassword;

  /// No description provided for @fieldEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get fieldEmail;

  /// No description provided for @fieldPassword.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get fieldPassword;

  /// No description provided for @fieldFullName.
  ///
  /// In en, this message translates to:
  /// **'Full name'**
  String get fieldFullName;

  /// No description provided for @loginTitle.
  ///
  /// In en, this message translates to:
  /// **'Sign in'**
  String get loginTitle;

  /// No description provided for @loginSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Welcome back. Sign in to use your services.'**
  String get loginSubtitle;

  /// No description provided for @loginButton.
  ///
  /// In en, this message translates to:
  /// **'Sign in'**
  String get loginButton;

  /// No description provided for @loginFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t sign you in. Check your email and password, and make sure you\'ve verified your email address.'**
  String get loginFailed;

  /// No description provided for @loginNoticeExpired.
  ///
  /// In en, this message translates to:
  /// **'Your session expired. Please sign in again.'**
  String get loginNoticeExpired;

  /// No description provided for @loginNoticeAccountDeleted.
  ///
  /// In en, this message translates to:
  /// **'Your account will be deleted on {date}. Sign in before then to restore it.'**
  String loginNoticeAccountDeleted(String date);

  /// No description provided for @loginNoticeAccountDeletedNoDate.
  ///
  /// In en, this message translates to:
  /// **'Your account is scheduled for deletion. Sign in again before the grace period ends to keep it.'**
  String get loginNoticeAccountDeletedNoDate;

  /// No description provided for @loginNoAccount.
  ///
  /// In en, this message translates to:
  /// **'Don\'t have an account? Register'**
  String get loginNoAccount;

  /// No description provided for @registerTitle.
  ///
  /// In en, this message translates to:
  /// **'Create account'**
  String get registerTitle;

  /// No description provided for @registerSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Create your account to use the services.'**
  String get registerSubtitle;

  /// No description provided for @registerButton.
  ///
  /// In en, this message translates to:
  /// **'Create account'**
  String get registerButton;

  /// No description provided for @registerCheckDetails.
  ///
  /// In en, this message translates to:
  /// **'Please check the details you entered.'**
  String get registerCheckDetails;

  /// No description provided for @registerHaveAccount.
  ///
  /// In en, this message translates to:
  /// **'Already have an account? Sign in'**
  String get registerHaveAccount;

  /// No description provided for @verifyTitle.
  ///
  /// In en, this message translates to:
  /// **'Check your email'**
  String get verifyTitle;

  /// No description provided for @verifySubtitle.
  ///
  /// In en, this message translates to:
  /// **'If we can create an account for {email}, we\'ve sent it a verification link.'**
  String verifySubtitle(String email);

  /// No description provided for @verifyTokenLabel.
  ///
  /// In en, this message translates to:
  /// **'Verification link or code'**
  String get verifyTokenLabel;

  /// No description provided for @verifyPasswordLabel.
  ///
  /// In en, this message translates to:
  /// **'Password you registered with'**
  String get verifyPasswordLabel;

  /// No description provided for @verifyPasswordHelper.
  ///
  /// In en, this message translates to:
  /// **'Re-enter it to confirm it is you.'**
  String get verifyPasswordHelper;

  /// No description provided for @verifyButton.
  ///
  /// In en, this message translates to:
  /// **'Verify email'**
  String get verifyButton;

  /// No description provided for @verifyBackToSignIn.
  ///
  /// In en, this message translates to:
  /// **'Back to sign in'**
  String get verifyBackToSignIn;

  /// No description provided for @verifySuccess.
  ///
  /// In en, this message translates to:
  /// **'Email verified. You can sign in now.'**
  String get verifySuccess;

  /// No description provided for @verifyFailed.
  ///
  /// In en, this message translates to:
  /// **'That link or password didn\'t match, or the link has expired. Check both, or register again to get a new link.'**
  String get verifyFailed;

  /// No description provided for @navHome.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get navHome;

  /// No description provided for @navMiniApps.
  ///
  /// In en, this message translates to:
  /// **'Mini apps'**
  String get navMiniApps;

  /// No description provided for @navCards.
  ///
  /// In en, this message translates to:
  /// **'Cards'**
  String get navCards;

  /// No description provided for @navAccount.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get navAccount;

  /// No description provided for @homeMiniAppsSection.
  ///
  /// In en, this message translates to:
  /// **'Mini apps'**
  String get homeMiniAppsSection;

  /// No description provided for @homeSeeMore.
  ///
  /// In en, this message translates to:
  /// **'See more'**
  String get homeSeeMore;

  /// No description provided for @homeRegulatorsSection.
  ///
  /// In en, this message translates to:
  /// **'Regulators under FSA supervision'**
  String get homeRegulatorsSection;

  /// No description provided for @homeSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search...'**
  String get homeSearchHint;

  /// No description provided for @homeAccountTooltip.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get homeAccountTooltip;

  /// No description provided for @homeNotificationsTooltip.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get homeNotificationsTooltip;

  /// No description provided for @homeCatalogLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not load mini apps. Please try again.'**
  String get homeCatalogLoadFailed;

  /// No description provided for @homeNoMiniApps.
  ///
  /// In en, this message translates to:
  /// **'No mini apps are available yet.'**
  String get homeNoMiniApps;

  /// No description provided for @regulatorAppsEmpty.
  ///
  /// In en, this message translates to:
  /// **'This organization has no mini apps yet.'**
  String get regulatorAppsEmpty;

  /// No description provided for @homeNoSearchResults.
  ///
  /// In en, this message translates to:
  /// **'No mini apps match your search.'**
  String get homeNoSearchResults;

  /// No description provided for @homeServicesTitle.
  ///
  /// In en, this message translates to:
  /// **'Access our services'**
  String get homeServicesTitle;

  /// No description provided for @homeServicesSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Request services, track requests and receive notifications'**
  String get homeServicesSubtitle;

  /// No description provided for @homeCamDigiKeyButton.
  ///
  /// In en, this message translates to:
  /// **'Sign in with CamDigiKey >'**
  String get homeCamDigiKeyButton;

  /// No description provided for @homeBannerTagline.
  ///
  /// In en, this message translates to:
  /// **'One app for many services'**
  String get homeBannerTagline;

  /// No description provided for @homeSignedIn.
  ///
  /// In en, this message translates to:
  /// **'Signed in'**
  String get homeSignedIn;

  /// No description provided for @homeWidgetSlotHint.
  ///
  /// In en, this message translates to:
  /// **'Hold an app and drag it here'**
  String get homeWidgetSlotHint;

  /// No description provided for @homeWidgetOpen.
  ///
  /// In en, this message translates to:
  /// **'Open'**
  String get homeWidgetOpen;

  /// No description provided for @homeWorkspaceAddWidget.
  ///
  /// In en, this message translates to:
  /// **'Add as widget'**
  String get homeWorkspaceAddWidget;

  /// No description provided for @homeWorkspaceRemoveWidget.
  ///
  /// In en, this message translates to:
  /// **'Remove widget'**
  String get homeWorkspaceRemoveWidget;

  /// No description provided for @homeWorkspaceMoveEarlier.
  ///
  /// In en, this message translates to:
  /// **'Move earlier'**
  String get homeWorkspaceMoveEarlier;

  /// No description provided for @homeWorkspaceMoveLater.
  ///
  /// In en, this message translates to:
  /// **'Move later'**
  String get homeWorkspaceMoveLater;

  /// No description provided for @widgetNeedsConsent.
  ///
  /// In en, this message translates to:
  /// **'Allow {app} to show its summary on Home.'**
  String widgetNeedsConsent(String app);

  /// No description provided for @widgetAllow.
  ///
  /// In en, this message translates to:
  /// **'Allow'**
  String get widgetAllow;

  /// No description provided for @signOut.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get signOut;

  /// No description provided for @deepLinkLeaveTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave current app?'**
  String get deepLinkLeaveTitle;

  /// No description provided for @deepLinkLeaveBody.
  ///
  /// In en, this message translates to:
  /// **'You are about to open another mini app. Do you want to proceed?'**
  String get deepLinkLeaveBody;

  /// No description provided for @deepLinkAppNotFound.
  ///
  /// In en, this message translates to:
  /// **'App not found in catalog.'**
  String get deepLinkAppNotFound;

  /// No description provided for @termsDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Terms & Conditions for {appName}'**
  String termsDialogTitle(String appName);

  /// No description provided for @miniAppInvalidId.
  ///
  /// In en, this message translates to:
  /// **'Invalid mini app identifier.'**
  String get miniAppInvalidId;

  /// No description provided for @miniAppExternalOpenFailed.
  ///
  /// In en, this message translates to:
  /// **'Could not open external app: {target}'**
  String miniAppExternalOpenFailed(String target);

  /// No description provided for @miniAppDefaultName.
  ///
  /// In en, this message translates to:
  /// **'Mini App'**
  String get miniAppDefaultName;

  /// Mini app needs a capability added in a later Super App version
  ///
  /// In en, this message translates to:
  /// **'Unavailable until Super App v{version}'**
  String miniAppUnavailableUntil(String version);

  /// No description provided for @miniAppUnavailableFuture.
  ///
  /// In en, this message translates to:
  /// **'Unavailable until a future Super App release'**
  String get miniAppUnavailableFuture;

  /// No description provided for @consentRequiredPermissions.
  ///
  /// In en, this message translates to:
  /// **'REQUIRED PERMISSIONS'**
  String get consentRequiredPermissions;

  /// No description provided for @consentTerms.
  ///
  /// In en, this message translates to:
  /// **'Terms & Conditions'**
  String get consentTerms;

  /// No description provided for @consentPrivacy.
  ///
  /// In en, this message translates to:
  /// **'Privacy Policy'**
  String get consentPrivacy;

  /// No description provided for @consentTermsTitle.
  ///
  /// In en, this message translates to:
  /// **'{appName} Terms of Service'**
  String consentTermsTitle(String appName);

  /// No description provided for @consentPrivacyTitle.
  ///
  /// In en, this message translates to:
  /// **'{appName} Privacy Policy'**
  String consentPrivacyTitle(String appName);

  /// No description provided for @consentAgreeOpen.
  ///
  /// In en, this message translates to:
  /// **'Agree & Open'**
  String get consentAgreeOpen;

  /// No description provided for @consentVerifiedPartner.
  ///
  /// In en, this message translates to:
  /// **'Verified Partner'**
  String get consentVerifiedPartner;

  /// No description provided for @consentDefaultDescription.
  ///
  /// In en, this message translates to:
  /// **'This verified Mini App runs seamlessly inside the Super App environment.'**
  String get consentDefaultDescription;

  /// No description provided for @consentPermissionFallback.
  ///
  /// In en, this message translates to:
  /// **'Permission'**
  String get consentPermissionFallback;

  /// No description provided for @standbyBadge.
  ///
  /// In en, this message translates to:
  /// **'Package Injected (Awaiting Container Rebuild)'**
  String get standbyBadge;

  /// No description provided for @standbyIdentifier.
  ///
  /// In en, this message translates to:
  /// **'Identifier'**
  String get standbyIdentifier;

  /// No description provided for @standbyPackageName.
  ///
  /// In en, this message translates to:
  /// **'Package Name'**
  String get standbyPackageName;

  /// No description provided for @standbyPackageDeclared.
  ///
  /// In en, this message translates to:
  /// **'Declared via Git / Nexus'**
  String get standbyPackageDeclared;

  /// No description provided for @standbyVersion.
  ///
  /// In en, this message translates to:
  /// **'Version'**
  String get standbyVersion;

  /// No description provided for @standbyMethod.
  ///
  /// In en, this message translates to:
  /// **'Method'**
  String get standbyMethod;

  /// No description provided for @standbyMethodFlutter.
  ///
  /// In en, this message translates to:
  /// **'Flutter Package (AST Injection)'**
  String get standbyMethodFlutter;

  /// No description provided for @standbyBackHome.
  ///
  /// In en, this message translates to:
  /// **'Back to Home'**
  String get standbyBackHome;

  /// No description provided for @termsNoText.
  ///
  /// In en, this message translates to:
  /// **'No specific policy text was provided by the developer. Please refer to standard FSA Super App terms.'**
  String get termsNoText;

  /// No description provided for @termsUnderstand.
  ///
  /// In en, this message translates to:
  /// **'I Understand'**
  String get termsUnderstand;

  /// No description provided for @webMiniAppOpening.
  ///
  /// In en, this message translates to:
  /// **'Opening Web Mini App\n{url}'**
  String webMiniAppOpening(String url);

  /// No description provided for @offlineBanner.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline — showing saved content'**
  String get offlineBanner;

  /// No description provided for @offlineOpenMiniApp.
  ///
  /// In en, this message translates to:
  /// **'Connect to the internet to open this service.'**
  String get offlineOpenMiniApp;

  /// No description provided for @offlineActionBlocked.
  ///
  /// In en, this message translates to:
  /// **'Connect to the internet to do this.'**
  String get offlineActionBlocked;

  /// No description provided for @lastUpdatedAt.
  ///
  /// In en, this message translates to:
  /// **'Last updated {time}'**
  String lastUpdatedAt(String time);

  /// No description provided for @forceUpdateTitle.
  ///
  /// In en, this message translates to:
  /// **'Update required'**
  String get forceUpdateTitle;

  /// No description provided for @forceUpdateBody.
  ///
  /// In en, this message translates to:
  /// **'This version of the app is no longer supported. Please update to continue.'**
  String get forceUpdateBody;

  /// No description provided for @forceUpdateButton.
  ///
  /// In en, this message translates to:
  /// **'Update now'**
  String get forceUpdateButton;

  /// No description provided for @updateAvailableTitle.
  ///
  /// In en, this message translates to:
  /// **'Update available'**
  String get updateAvailableTitle;

  /// No description provided for @updateAvailableBody.
  ///
  /// In en, this message translates to:
  /// **'A new version of the app is available with improvements and fixes.'**
  String get updateAvailableBody;

  /// No description provided for @updateLater.
  ///
  /// In en, this message translates to:
  /// **'Later'**
  String get updateLater;

  /// No description provided for @updateNow.
  ///
  /// In en, this message translates to:
  /// **'Update'**
  String get updateNow;

  /// No description provided for @storeUnavailable.
  ///
  /// In en, this message translates to:
  /// **'Could not open the store. Please update the app from your app store.'**
  String get storeUnavailable;

  /// No description provided for @honorificMr.
  ///
  /// In en, this message translates to:
  /// **'Mr.'**
  String get honorificMr;

  /// No description provided for @honorificMrs.
  ///
  /// In en, this message translates to:
  /// **'Mrs.'**
  String get honorificMrs;

  /// No description provided for @honorificMiss.
  ///
  /// In en, this message translates to:
  /// **'Miss'**
  String get honorificMiss;

  /// No description provided for @honorificHe.
  ///
  /// In en, this message translates to:
  /// **'H.E.'**
  String get honorificHe;

  /// No description provided for @honorificLokChumteav.
  ///
  /// In en, this message translates to:
  /// **'Lok Chumteav'**
  String get honorificLokChumteav;

  /// No description provided for @honorificDr.
  ///
  /// In en, this message translates to:
  /// **'Dr.'**
  String get honorificDr;

  /// No description provided for @accountPersonalInfo.
  ///
  /// In en, this message translates to:
  /// **'Personal & work information'**
  String get accountPersonalInfo;

  /// No description provided for @accountLanguage.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get accountLanguage;

  /// No description provided for @accountSettings.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get accountSettings;

  /// No description provided for @accountSecurity.
  ///
  /// In en, this message translates to:
  /// **'Security & account'**
  String get accountSecurity;

  /// No description provided for @accountStatusActive.
  ///
  /// In en, this message translates to:
  /// **'Active'**
  String get accountStatusActive;

  /// No description provided for @accountPosition.
  ///
  /// In en, this message translates to:
  /// **'Position'**
  String get accountPosition;

  /// No description provided for @accountUnit.
  ///
  /// In en, this message translates to:
  /// **'Unit'**
  String get accountUnit;

  /// No description provided for @accountStaffId.
  ///
  /// In en, this message translates to:
  /// **'Staff ID'**
  String get accountStaffId;

  /// No description provided for @accountVerified.
  ///
  /// In en, this message translates to:
  /// **'Verified'**
  String get accountVerified;

  /// No description provided for @accountShare.
  ///
  /// In en, this message translates to:
  /// **'Share profile'**
  String get accountShare;

  /// No description provided for @accountChangePhoto.
  ///
  /// In en, this message translates to:
  /// **'Change photo'**
  String get accountChangePhoto;

  /// No description provided for @accountLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load your profile.'**
  String get accountLoadFailed;

  /// No description provided for @labelWithColon.
  ///
  /// In en, this message translates to:
  /// **'{label}:'**
  String labelWithColon(String label);

  /// No description provided for @appVersionLabel.
  ///
  /// In en, this message translates to:
  /// **'Version {version}'**
  String appVersionLabel(String version);

  /// No description provided for @signOutConfirmTitle.
  ///
  /// In en, this message translates to:
  /// **'Sign out?'**
  String get signOutConfirmTitle;

  /// No description provided for @signOutConfirmBody.
  ///
  /// In en, this message translates to:
  /// **'You\'ll need to sign in again to use your services.'**
  String get signOutConfirmBody;

  /// No description provided for @shareStaffIdLine.
  ///
  /// In en, this message translates to:
  /// **'Staff ID: {id}'**
  String shareStaffIdLine(String id);

  /// No description provided for @fieldHonorific.
  ///
  /// In en, this message translates to:
  /// **'Title'**
  String get fieldHonorific;

  /// No description provided for @fieldHonorificNone.
  ///
  /// In en, this message translates to:
  /// **'None'**
  String get fieldHonorificNone;

  /// No description provided for @fieldEmailReadOnly.
  ///
  /// In en, this message translates to:
  /// **'Your email can\'t be changed here.'**
  String get fieldEmailReadOnly;

  /// No description provided for @validationStaffIdInvalid.
  ///
  /// In en, this message translates to:
  /// **'Use letters, digits and dashes only'**
  String get validationStaffIdInvalid;

  /// No description provided for @validationTooLong.
  ///
  /// In en, this message translates to:
  /// **'Too long ({max} characters max)'**
  String validationTooLong(int max);

  /// No description provided for @profileSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get profileSave;

  /// No description provided for @profileSaved.
  ///
  /// In en, this message translates to:
  /// **'Your information was saved.'**
  String get profileSaved;

  /// No description provided for @avatarTakePhoto.
  ///
  /// In en, this message translates to:
  /// **'Take photo'**
  String get avatarTakePhoto;

  /// No description provided for @avatarChooseGallery.
  ///
  /// In en, this message translates to:
  /// **'Choose from gallery'**
  String get avatarChooseGallery;

  /// No description provided for @avatarRemove.
  ///
  /// In en, this message translates to:
  /// **'Remove photo'**
  String get avatarRemove;

  /// No description provided for @avatarUpdated.
  ///
  /// In en, this message translates to:
  /// **'Profile photo updated.'**
  String get avatarUpdated;

  /// No description provided for @avatarRemoved.
  ///
  /// In en, this message translates to:
  /// **'Profile photo removed.'**
  String get avatarRemoved;

  /// No description provided for @errorCurrentPasswordIncorrect.
  ///
  /// In en, this message translates to:
  /// **'Your current password is incorrect.'**
  String get errorCurrentPasswordIncorrect;

  /// No description provided for @errorPasswordIncorrect.
  ///
  /// In en, this message translates to:
  /// **'Your password is incorrect.'**
  String get errorPasswordIncorrect;

  /// No description provided for @errorPasswordReused.
  ///
  /// In en, this message translates to:
  /// **'Choose a password you\'re not already using.'**
  String get errorPasswordReused;

  /// No description provided for @errorImageTooLarge.
  ///
  /// In en, this message translates to:
  /// **'That image is too large. Choose one under 2 MB.'**
  String get errorImageTooLarge;

  /// No description provided for @errorImageType.
  ///
  /// In en, this message translates to:
  /// **'Only JPEG, PNG or WebP images are allowed.'**
  String get errorImageType;

  /// No description provided for @legalPrivacyPolicy.
  ///
  /// In en, this message translates to:
  /// **'Privacy policy'**
  String get legalPrivacyPolicy;

  /// No description provided for @legalTerms.
  ///
  /// In en, this message translates to:
  /// **'Terms & conditions'**
  String get legalTerms;

  /// No description provided for @legalNotAvailable.
  ///
  /// In en, this message translates to:
  /// **'This document is not available yet.'**
  String get legalNotAvailable;

  /// No description provided for @legalOpenInBrowser.
  ///
  /// In en, this message translates to:
  /// **'Open in browser'**
  String get legalOpenInBrowser;

  /// No description provided for @legalOpenedInBrowser.
  ///
  /// In en, this message translates to:
  /// **'Opened in your browser.'**
  String get legalOpenedInBrowser;

  /// No description provided for @legalOpenFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t open the browser. Please try again.'**
  String get legalOpenFailed;

  /// No description provided for @legalLoadFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load this page. Check your connection and try again.'**
  String get legalLoadFailed;

  /// No description provided for @changePasswordTitle.
  ///
  /// In en, this message translates to:
  /// **'Change password'**
  String get changePasswordTitle;

  /// No description provided for @changePasswordRequiredTitle.
  ///
  /// In en, this message translates to:
  /// **'Choose your password'**
  String get changePasswordRequiredTitle;

  /// No description provided for @changePasswordRequiredBody.
  ///
  /// In en, this message translates to:
  /// **'Your account was set up with a password someone else chose. Set your own to continue.'**
  String get changePasswordRequiredBody;

  /// No description provided for @fieldCurrentPassword.
  ///
  /// In en, this message translates to:
  /// **'Current password'**
  String get fieldCurrentPassword;

  /// No description provided for @fieldNewPassword.
  ///
  /// In en, this message translates to:
  /// **'New password'**
  String get fieldNewPassword;

  /// No description provided for @fieldConfirmPassword.
  ///
  /// In en, this message translates to:
  /// **'Confirm new password'**
  String get fieldConfirmPassword;

  /// No description provided for @validationPasswordMismatch.
  ///
  /// In en, this message translates to:
  /// **'Passwords don\'t match'**
  String get validationPasswordMismatch;

  /// No description provided for @changePasswordSuccess.
  ///
  /// In en, this message translates to:
  /// **'Password changed. Other devices were signed out.'**
  String get changePasswordSuccess;

  /// No description provided for @deleteAccountTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete account'**
  String get deleteAccountTitle;

  /// No description provided for @deleteAccountHeading.
  ///
  /// In en, this message translates to:
  /// **'Before you delete your account'**
  String get deleteAccountHeading;

  /// No description provided for @deleteAccountPointSignOut.
  ///
  /// In en, this message translates to:
  /// **'You\'ll be signed out on all your devices right away.'**
  String get deleteAccountPointSignOut;

  /// No description provided for @deleteAccountPointGrace.
  ///
  /// In en, this message translates to:
  /// **'You can restore your account by signing in within 30 days.'**
  String get deleteAccountPointGrace;

  /// No description provided for @deleteAccountPointPermanent.
  ///
  /// In en, this message translates to:
  /// **'After 30 days your profile, photo and sessions are permanently deleted.'**
  String get deleteAccountPointPermanent;

  /// No description provided for @deleteAccountUnderstand.
  ///
  /// In en, this message translates to:
  /// **'I understand'**
  String get deleteAccountUnderstand;

  /// No description provided for @deleteAccountButton.
  ///
  /// In en, this message translates to:
  /// **'Delete my account'**
  String get deleteAccountButton;

  /// No description provided for @deleteAccountDialogTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete your account?'**
  String get deleteAccountDialogTitle;

  /// No description provided for @deleteAccountDialogBody.
  ///
  /// In en, this message translates to:
  /// **'You\'ll be signed out everywhere. Sign in within 30 days if you change your mind.'**
  String get deleteAccountDialogBody;

  /// No description provided for @deleteAccountConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get deleteAccountConfirm;

  /// No description provided for @accountRestoredNotice.
  ///
  /// In en, this message translates to:
  /// **'Welcome back — your account deletion was cancelled.'**
  String get accountRestoredNotice;

  /// No description provided for @filterAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get filterAll;

  /// No description provided for @comingSoon.
  ///
  /// In en, this message translates to:
  /// **'Coming soon'**
  String get comingSoon;

  /// No description provided for @miniAppsSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search mini apps'**
  String get miniAppsSearchHint;

  /// No description provided for @miniAppCategoryLicensing.
  ///
  /// In en, this message translates to:
  /// **'Licensing'**
  String get miniAppCategoryLicensing;

  /// No description provided for @miniAppCategoryReporting.
  ///
  /// In en, this message translates to:
  /// **'Reporting'**
  String get miniAppCategoryReporting;

  /// No description provided for @miniAppCategoryInsurance.
  ///
  /// In en, this message translates to:
  /// **'Insurance'**
  String get miniAppCategoryInsurance;

  /// No description provided for @miniAppCategorySocialSecurity.
  ///
  /// In en, this message translates to:
  /// **'Social security'**
  String get miniAppCategorySocialSecurity;

  /// No description provided for @miniAppCategoryServices.
  ///
  /// In en, this message translates to:
  /// **'Services'**
  String get miniAppCategoryServices;

  /// No description provided for @miniAppCategoryOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get miniAppCategoryOther;

  /// No description provided for @regulatorNameFsa.
  ///
  /// In en, this message translates to:
  /// **'Non-Bank Financial Services Authority'**
  String get regulatorNameFsa;

  /// No description provided for @regulatorNameAcar.
  ///
  /// In en, this message translates to:
  /// **'Accounting and Auditing Regulator'**
  String get regulatorNameAcar;

  /// No description provided for @regulatorNameIrc.
  ///
  /// In en, this message translates to:
  /// **'Insurance Regulator of Cambodia'**
  String get regulatorNameIrc;

  /// No description provided for @regulatorNameSsr.
  ///
  /// In en, this message translates to:
  /// **'Social Security Regulator'**
  String get regulatorNameSsr;

  /// No description provided for @regulatorNameTr.
  ///
  /// In en, this message translates to:
  /// **'Trust Regulator'**
  String get regulatorNameTr;

  /// No description provided for @regulatorNameFtc.
  ///
  /// In en, this message translates to:
  /// **'FinTech Center'**
  String get regulatorNameFtc;

  /// No description provided for @regulatorNameIau.
  ///
  /// In en, this message translates to:
  /// **'Internal Audit Unit'**
  String get regulatorNameIau;

  /// No description provided for @regulatorNameRpr.
  ///
  /// In en, this message translates to:
  /// **'Real Estate & Pawnshop Regulator'**
  String get regulatorNameRpr;

  /// No description provided for @regulatorNameSer.
  ///
  /// In en, this message translates to:
  /// **'Securities and Exchange Regulator of Cambodia'**
  String get regulatorNameSer;

  /// No description provided for @miniAppsLayoutSettings.
  ///
  /// In en, this message translates to:
  /// **'App layout settings'**
  String get miniAppsLayoutSettings;

  /// No description provided for @miniAppsHiddenSection.
  ///
  /// In en, this message translates to:
  /// **'Hidden apps'**
  String get miniAppsHiddenSection;

  /// No description provided for @miniAppsHideApp.
  ///
  /// In en, this message translates to:
  /// **'Hide {app}'**
  String miniAppsHideApp(String app);

  /// No description provided for @miniAppsShowApp.
  ///
  /// In en, this message translates to:
  /// **'Show {app}'**
  String miniAppsShowApp(String app);

  /// No description provided for @miniAppsNoVisibleApps.
  ///
  /// In en, this message translates to:
  /// **'No apps on the tab.'**
  String get miniAppsNoVisibleApps;

  /// No description provided for @miniAppsNoHiddenApps.
  ///
  /// In en, this message translates to:
  /// **'No hidden apps.'**
  String get miniAppsNoHiddenApps;

  /// No description provided for @miniAppsLayoutSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get miniAppsLayoutSave;

  /// No description provided for @miniAppsLayoutSaved.
  ///
  /// In en, this message translates to:
  /// **'Layout saved.'**
  String get miniAppsLayoutSaved;

  /// No description provided for @regulatorsHeading.
  ///
  /// In en, this message translates to:
  /// **'Organizations under the supervision of the FSA'**
  String get regulatorsHeading;

  /// No description provided for @miniAppsFilterTooltip.
  ///
  /// In en, this message translates to:
  /// **'Filter'**
  String get miniAppsFilterTooltip;

  /// No description provided for @miniAppsFilterTitle.
  ///
  /// In en, this message translates to:
  /// **'Filter'**
  String get miniAppsFilterTitle;

  /// No description provided for @miniAppsFilterRegulators.
  ///
  /// In en, this message translates to:
  /// **'Institution type or regulator'**
  String get miniAppsFilterRegulators;

  /// No description provided for @miniAppsFilterServiceType.
  ///
  /// In en, this message translates to:
  /// **'Service type'**
  String get miniAppsFilterServiceType;

  /// No description provided for @miniAppsFilterApply.
  ///
  /// In en, this message translates to:
  /// **'Apply filter'**
  String get miniAppsFilterApply;

  /// No description provided for @miniAppsAllHidden.
  ///
  /// In en, this message translates to:
  /// **'All apps are hidden. Open App layout settings to show them.'**
  String get miniAppsAllHidden;

  /// No description provided for @cardsReportedLost.
  ///
  /// In en, this message translates to:
  /// **'Reported lost'**
  String get cardsReportedLost;

  /// No description provided for @cardScreenTitle.
  ///
  /// In en, this message translates to:
  /// **'Card'**
  String get cardScreenTitle;

  /// No description provided for @cardImageLabel.
  ///
  /// In en, this message translates to:
  /// **'{type}, {holder}, {side}'**
  String cardImageLabel(String type, String holder, String side);

  /// No description provided for @cardSideFront.
  ///
  /// In en, this message translates to:
  /// **'front'**
  String get cardSideFront;

  /// No description provided for @cardSideBack.
  ///
  /// In en, this message translates to:
  /// **'back'**
  String get cardSideBack;

  /// No description provided for @cardTurnOver.
  ///
  /// In en, this message translates to:
  /// **'Turn over'**
  String get cardTurnOver;

  /// No description provided for @cardReportLost.
  ///
  /// In en, this message translates to:
  /// **'Report lost card'**
  String get cardReportLost;

  /// No description provided for @cardLostReported.
  ///
  /// In en, this message translates to:
  /// **'Lost card reported'**
  String get cardLostReported;

  /// No description provided for @cardReportLostTitle.
  ///
  /// In en, this message translates to:
  /// **'Report this card as lost?'**
  String get cardReportLostTitle;

  /// No description provided for @cardReportLostBody.
  ///
  /// In en, this message translates to:
  /// **'The card stays in your wallet, marked as lost.'**
  String get cardReportLostBody;

  /// No description provided for @cardReportLostConfirm.
  ///
  /// In en, this message translates to:
  /// **'Report lost'**
  String get cardReportLostConfirm;

  /// No description provided for @cardMarkedLost.
  ///
  /// In en, this message translates to:
  /// **'Card marked as lost.'**
  String get cardMarkedLost;

  /// No description provided for @cardShare.
  ///
  /// In en, this message translates to:
  /// **'Share card'**
  String get cardShare;

  /// No description provided for @cardDownload.
  ///
  /// In en, this message translates to:
  /// **'Download card'**
  String get cardDownload;

  /// No description provided for @cardSaved.
  ///
  /// In en, this message translates to:
  /// **'Saved to Photos.'**
  String get cardSaved;

  /// No description provided for @cardSaveFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t save the card.'**
  String get cardSaveFailed;

  /// No description provided for @cardShareFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t share the card.'**
  String get cardShareFailed;

  /// No description provided for @cardNotInWallet.
  ///
  /// In en, this message translates to:
  /// **'This card is no longer in your wallet.'**
  String get cardNotInWallet;

  /// No description provided for @cardScanTitle.
  ///
  /// In en, this message translates to:
  /// **'Scan card QR'**
  String get cardScanTitle;

  /// No description provided for @cardScanHint.
  ///
  /// In en, this message translates to:
  /// **'Point the camera at the QR code on your card.'**
  String get cardScanHint;

  /// No description provided for @cardScanFromPhoto.
  ///
  /// In en, this message translates to:
  /// **'From photo'**
  String get cardScanFromPhoto;

  /// No description provided for @cardScanTorch.
  ///
  /// In en, this message translates to:
  /// **'Flashlight'**
  String get cardScanTorch;

  /// No description provided for @cardScanNotFsa.
  ///
  /// In en, this message translates to:
  /// **'This QR code isn\'t an FSA card.'**
  String get cardScanNotFsa;

  /// No description provided for @cardScanNoQr.
  ///
  /// In en, this message translates to:
  /// **'No QR code found in that photo.'**
  String get cardScanNoQr;

  /// No description provided for @cardScanAlreadyAdded.
  ///
  /// In en, this message translates to:
  /// **'This card is already in your wallet.'**
  String get cardScanAlreadyAdded;

  /// No description provided for @cardScanPermissionDenied.
  ///
  /// In en, this message translates to:
  /// **'Camera access is off. Turn it on in Settings to scan, or pick a photo.'**
  String get cardScanPermissionDenied;

  /// No description provided for @cardScanCameraError.
  ///
  /// In en, this message translates to:
  /// **'The camera couldn\'t start. You can still pick a photo.'**
  String get cardScanCameraError;

  /// No description provided for @cardScanOpenSettings.
  ///
  /// In en, this message translates to:
  /// **'Open Settings'**
  String get cardScanOpenSettings;

  /// No description provided for @cardPreviewTitle.
  ///
  /// In en, this message translates to:
  /// **'Add this card?'**
  String get cardPreviewTitle;

  /// No description provided for @cardsAdd.
  ///
  /// In en, this message translates to:
  /// **'Add card'**
  String get cardsAdd;

  /// No description provided for @cardAdded.
  ///
  /// In en, this message translates to:
  /// **'Card added.'**
  String get cardAdded;

  /// No description provided for @cardsHeading.
  ///
  /// In en, this message translates to:
  /// **'My cards'**
  String get cardsHeading;

  /// No description provided for @cardsEmpty.
  ///
  /// In en, this message translates to:
  /// **'Add your FSA ID card by scanning the QR code on it.'**
  String get cardsEmpty;

  /// No description provided for @cardsScanToAdd.
  ///
  /// In en, this message translates to:
  /// **'Scan QR to add card'**
  String get cardsScanToAdd;

  /// No description provided for @cardsMoreTooltip.
  ///
  /// In en, this message translates to:
  /// **'More options'**
  String get cardsMoreTooltip;

  /// No description provided for @cardsRemove.
  ///
  /// In en, this message translates to:
  /// **'Remove card'**
  String get cardsRemove;

  /// No description provided for @cardsRemoveTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove this card?'**
  String get cardsRemoveTitle;

  /// No description provided for @cardsRemoveBody.
  ///
  /// In en, this message translates to:
  /// **'You can add it again by scanning its QR code.'**
  String get cardsRemoveBody;

  /// No description provided for @cardsRemoveConfirm.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get cardsRemoveConfirm;

  /// No description provided for @cardsRemoved.
  ///
  /// In en, this message translates to:
  /// **'Card removed.'**
  String get cardsRemoved;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'km'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'km':
      return AppLocalizationsKm();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
