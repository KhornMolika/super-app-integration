import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/platform/avatar_picker.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/account/presentation/account_errors.dart';

import 'support/account_harness.dart';
import 'support/fake_adapter.dart';
import 'support/l10n.dart';

final _png = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');

void main() {
  Future<AccountHarness> open(WidgetTester tester, FakeAdapter a) async {
    final h = await pumpAccount(tester, a);
    h.router.push(AccountRoutes.personalInfo);
    await settle(tester);
    return h;
  }

  Future<void> tapSave(WidgetTester tester) async {
    final save = find.widgetWithText(ElevatedButton, l10nEn.profileSave);
    await tester.ensureVisible(save);
    await tester.pump();
    await tester.tap(save);
    await settle(tester);
  }

  testWidgets('prefills the form; email is read-only', (tester) async {
    await open(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
    expect(find.widgetWithText(TextFormField, 'Officer'), findsOneWidget);
    expect(find.widgetWithText(TextFormField, '1870200369'), findsOneWidget);
    final email = tester.widget<TextFormField>(find.widgetWithText(TextFormField, 'a@b.co'));
    expect(email.enabled, isFalse);
  });

  testWidgets('validates staff ID and saves via PATCH, then pops with a confirmation', (tester) async {
    final a = FakeAdapter((r) => r.method == 'PATCH'
        ? FakeReply(200, profileJson(position: 'Director'))
        : FakeReply(200, profileJson()));
    final h = await open(tester, a);
    await tester.enterText(find.widgetWithText(TextFormField, '1870200369'), 'has space');
    await tapSave(tester);
    expect(find.text(l10nEn.validationStaffIdInvalid), findsOneWidget);
    expect(a.requests.where((r) => r.method == 'PATCH'), isEmpty);

    await tester.enterText(find.widgetWithText(TextFormField, 'has space'), '1870200369');
    await tester.enterText(find.widgetWithText(TextFormField, 'Officer'), 'Director');
    await tapSave(tester);
    final patch = a.requests.singleWhere((r) => r.method == 'PATCH');
    expect((patch.body as Map)['position'], 'Director');
    expect((patch.body as Map)['honorific'], 'MRS');
    expect(find.text(l10nEn.profileSaved), findsOneWidget);
    expect(h.router.routerDelegate.currentConfiguration.uri.path, '/');
    expect(find.text('Director'), findsOneWidget); // card updated without refetch
  });

  testWidgets('a rejected save shows the server message and stays on the form', (tester) async {
    final a = FakeAdapter((r) => r.method == 'PATCH'
        ? FakeReply(400, {'message': 'Staff ID is already in use'})
        : FakeReply(200, profileJson()));
    await open(tester, a);
    await tapSave(tester);
    expect(find.text('Staff ID is already in use'), findsOneWidget);
    expect(find.text(l10nEn.profileSaved), findsNothing);
    // Still on the form, and the button is usable again (not stuck loading).
    final save = tester.widget<ElevatedButton>(find.widgetWithText(ElevatedButton, l10nEn.profileSave));
    expect(save.onPressed, isNotNull);
  });

  testWidgets('leaving the screen while a save is in flight does not throw', (tester) async {
    final a = FakeAdapter((r) => r.method == 'PATCH'
        ? FakeReply(200, profileJson(position: 'Director'), const {}, const Duration(milliseconds: 300))
        : FakeReply(200, profileJson()));
    final h = await open(tester, a);
    await tester.enterText(find.widgetWithText(TextFormField, 'Officer'), 'Director');
    final save = find.widgetWithText(ElevatedButton, l10nEn.profileSave);
    await tester.ensureVisible(save);
    await tester.pump();
    await tester.tap(save);
    await tester.pump();
    h.router.pop(); // the PATCH is still waiting for its reply
    await settle(tester, 20);
    expect(tester.takeException(), isNull);
    expect(a.requests.where((r) => r.method == 'PATCH'), hasLength(1));
    expect(find.text('Director'), findsOneWidget); // the saved profile still reached the card
  });

  testWidgets('a failed profile reload keeps the form and what was typed', (tester) async {
    var fail = false;
    final h = await open(tester, FakeAdapter((r) => fail ? FakeReply(500, {}) : FakeReply(200, profileJson())));
    await tester.enterText(find.widgetWithText(TextFormField, 'Officer'), 'Director');

    fail = true;
    h.container.invalidate(profileProvider);
    await settle(tester);
    expect(h.container.read(profileProvider).hasError, isTrue);
    expect(find.widgetWithText(TextFormField, 'Director'), findsOneWidget);
    expect(find.text(l10nEn.commonRetry), findsNothing);
  });

  testWidgets('offline: save is blocked locally', (tester) async {
    final a = FakeAdapter((r) => FakeReply(200, profileJson()));
    final h = await open(tester, a);
    h.container.read(networkStatusProvider.notifier).report(online: false);
    await tapSave(tester);
    expect(find.text(l10nEn.offlineActionBlocked), findsOneWidget);
    expect(a.requests.where((r) => r.method == 'PATCH'), isEmpty);
  });

  testWidgets('offline: a blocked save replaces the current message and probes the network; '
      'once the server answers, saving works again', (tester) async {
    final a = FakeAdapter((r) => r.method == 'PATCH'
        ? FakeReply(200, profileJson(position: 'Director'))
        : FakeReply(200, profileJson()));
    final h = await open(tester, a);
    int profileGets() => a.requests.where((r) => r.method == 'GET' && r.path == '/mobile/me').length;
    final getsBefore = profileGets();
    ScaffoldMessenger.of(tester.element(find.text(l10nEn.profileSave)))
        .showSnackBar(const SnackBar(content: Text('an earlier message')));
    await tester.pump();
    // A false "offline" (one failed request) with nothing else to clear it.
    h.container.read(networkStatusProvider.notifier).report(online: false);
    await tapSave(tester);
    expect(find.text(l10nEn.offlineActionBlocked), findsOneWidget); // not queued behind the earlier one
    expect(a.requests.where((r) => r.method == 'PATCH'), isEmpty);
    expect(profileGets(), getsBefore + 1); // the probe
    expect(h.container.read(networkStatusProvider), NetworkState.online);

    await tapSave(tester);
    expect(a.requests.where((r) => r.method == 'PATCH'), hasLength(1));
  });

  for (final scale in [1.0, 1.3, 2.0]) {
    testWidgets('Khmer, 360 dp, scale $scale: the form does not overflow', (tester) async {
      final h = await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())),
          locale: const Locale('km'), size: const Size(360, 780), textScale: scale);
      h.router.push(AccountRoutes.personalInfo);
      await settle(tester);
      expect(tester.takeException(), isNull);
      // The fields below the fold are laid out lazily: scroll to the end too.
      await tester.drag(find.byType(ListView), const Offset(0, -3000));
      await settle(tester);
      expect(find.text(l10nKm.profileSave), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  group('profile photo', () {
    Future<void> openPhotoSheet(WidgetTester tester) async {
      await tester.tap(find.bySemanticsLabel(l10nEn.accountChangePhoto));
      await settle(tester);
    }

    testWidgets('camera badge: choose from gallery uploads and shows the photo; remove deletes', (tester) async {
      var hasAvatar = false;
      final a = FakeAdapter((r) {
        if (r.method == 'POST' && r.path == '/mobile/me/avatar') {
          hasAvatar = true;
          return FakeReply(200, profileJson(avatarVersion: 'v1'));
        }
        if (r.method == 'GET' && r.path == '/mobile/me/avatar') return FakeReply.bytes(200, _png);
        if (r.method == 'DELETE') {
          hasAvatar = false;
          return FakeReply(204);
        }
        return FakeReply(200, profileJson(avatarVersion: hasAvatar ? 'v1' : null));
      });
      final h = await pumpAccount(tester, a);
      h.picker.next = PickedImage(_png, 'me.png');
      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarChooseGallery));
      await settle(tester);
      expect(h.picker.lastSource, AvatarSource.gallery);
      expect((a.requests.firstWhere((r) => r.method == 'POST').body as FormData).files.single.value.filename, 'me.png');
      expect(find.text(l10nEn.avatarUpdated), findsOneWidget);
      expect(find.byType(Image), findsWidgets);

      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarRemove));
      await settle(tester);
      expect(a.requests.where((r) => r.method == 'DELETE'), hasLength(1));
      expect(find.text(l10nEn.avatarRemoved), findsOneWidget);
    });

    testWidgets('a second badge tap while an upload is pending does nothing', (tester) async {
      final upload = Completer<FakeReply>();
      final a = FakeAdapter((r) =>
          r.method == 'POST' && r.path == '/mobile/me/avatar' ? upload.future : FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.picker.next = PickedImage(_png, 'me.png');
      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarChooseGallery));
      await settle(tester);
      expect(a.requests.where((r) => r.method == 'POST'), hasLength(1)); // pending

      await openPhotoSheet(tester);
      expect(find.text(l10nEn.avatarChooseGallery), findsNothing); // no second sheet

      upload.complete(FakeReply(200, profileJson(avatarVersion: 'v1')));
      await settle(tester);
      expect(find.text(l10nEn.avatarUpdated), findsOneWidget);
      expect(a.requests.where((r) => r.method == 'POST'), hasLength(1));
      // Usable again once the upload is done.
      await openPhotoSheet(tester);
      expect(find.text(l10nEn.avatarChooseGallery), findsOneWidget);
    });

    testWidgets('personal information: "Change photo" is disabled while saving, and a save waits for the photo',
        (tester) async {
      final patch = Completer<FakeReply>();
      final upload = Completer<FakeReply>();
      final a = FakeAdapter((r) => switch ((r.method, r.path)) {
            ('PATCH', _) => patch.future,
            ('POST', '/mobile/me/avatar') => upload.future,
            _ => FakeReply(200, profileJson()),
          });
      final h = await open(tester, a);
      h.picker.next = PickedImage(_png, 'me.png');
      ButtonStyleButton changePhoto() => tester.widget<ButtonStyleButton>(find.ancestor(
          of: find.text(l10nEn.accountChangePhoto), matching: find.byWidgetPredicate((w) => w is ButtonStyleButton)));
      Future<void> tapSaveButton() async {
        final save = find.widgetWithText(ElevatedButton, l10nEn.profileSave);
        await tester.ensureVisible(save);
        await tester.pump();
        await tester.tap(save);
        await settle(tester, 4);
      }

      // A save in flight: no photo change can start under it.
      await tapSaveButton();
      expect(a.requests.where((r) => r.method == 'PATCH'), hasLength(1));
      expect(changePhoto().onPressed, isNull);
      patch.complete(FakeReply(400, {'message': 'Staff ID is already in use'}));
      await settle(tester);
      expect(changePhoto().onPressed, isNotNull);

      // A photo upload in flight: "Change photo" is disabled and Save does nothing.
      await tester.ensureVisible(find.text(l10nEn.accountChangePhoto));
      await tester.tap(find.text(l10nEn.accountChangePhoto));
      await settle(tester);
      await tester.tap(find.text(l10nEn.avatarChooseGallery));
      await settle(tester);
      expect(a.requests.where((r) => r.method == 'POST'), hasLength(1)); // pending
      expect(changePhoto().onPressed, isNull);
      await tapSaveButton();
      expect(a.requests.where((r) => r.method == 'PATCH'), hasLength(1)); // still only the first one

      upload.complete(FakeReply(200, profileJson(avatarVersion: 'v1')));
      await settle(tester);
      expect(changePhoto().onPressed, isNotNull);
    });

    testWidgets('"Remove photo" is only offered when there is a photo', (tester) async {
      await pumpAccount(tester, FakeAdapter((r) => FakeReply(200, profileJson())));
      await openPhotoSheet(tester);
      expect(find.text(l10nEn.avatarTakePhoto), findsOneWidget);
      expect(find.text(l10nEn.avatarChooseGallery), findsOneWidget);
      expect(find.text(l10nEn.avatarRemove), findsNothing);
    });

    testWidgets('the same sheet is reachable from the personal information screen', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await open(tester, a);
      h.picker.next = PickedImage(_png, 'me.png');
      await tester.tap(find.text(l10nEn.accountChangePhoto));
      await settle(tester);
      await tester.tap(find.text(l10nEn.avatarTakePhoto));
      await settle(tester);
      expect(h.picker.lastSource, AvatarSource.camera);
      expect(a.requests.where((r) => r.method == 'POST' && r.path == '/mobile/me/avatar'), hasLength(1));
    });

    testWidgets('a cancelled picker sends nothing and shows nothing', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.picker.next = null;
      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarChooseGallery));
      await settle(tester);
      expect(h.picker.lastSource, AvatarSource.gallery);
      expect(a.requests.where((r) => r.method != 'GET'), isEmpty);
      expect(find.byType(SnackBar), findsNothing);
    });

    testWidgets('a failing picker (e.g. denied camera permission) shows a message and uploads nothing', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.picker.error = PlatformException(code: 'camera_access_denied');
      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarTakePhoto));
      await settle(tester);
      expect(h.picker.lastSource, AvatarSource.camera);
      expect(find.text(l10nEn.errorUnknown), findsOneWidget);
      expect(a.requests.where((r) => r.method != 'GET'), isEmpty);
      expect(tester.takeException(), isNull);
    });

    testWidgets('offline: the photo is not even picked', (tester) async {
      final a = FakeAdapter((r) => FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.picker.next = PickedImage(_png, 'me.png');
      h.container.read(networkStatusProvider.notifier).report(online: false);
      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarChooseGallery));
      await settle(tester);
      expect(find.text(l10nEn.offlineActionBlocked), findsOneWidget);
      expect(h.picker.lastSource, isNull);
      expect(a.requests.where((r) => r.method != 'GET'), isEmpty);
    });

    testWidgets('an oversized image (413) is explained, not shown as a generic failure', (tester) async {
      final a = FakeAdapter((r) => r.method == 'POST'
          ? FakeReply(413, {'message': 'Payload Too Large'})
          : FakeReply(200, profileJson()));
      final h = await pumpAccount(tester, a);
      h.picker.next = PickedImage(_png, 'me.png');
      await openPhotoSheet(tester);
      await tester.tap(find.text(l10nEn.avatarChooseGallery));
      await settle(tester);
      expect(find.text(l10nEn.errorImageTooLarge), findsOneWidget);
      expect(find.text(l10nEn.avatarUpdated), findsNothing);
    });
  });

  group('describeAccountError', () {
    ApiException bad(String message, {int status = 400}) =>
        ApiException(ApiErrorKind.badRequest, statusCode: status, serverMessage: message);

    test('maps the known account messages to localized text (en and km)', () {
      for (final l in [l10nEn, l10nKm]) {
        expect(describeAccountError(bad('Current password is incorrect'), l), l.errorCurrentPasswordIncorrect);
        expect(describeAccountError(bad('Password is incorrect'), l), l.errorPasswordIncorrect);
        expect(describeAccountError(bad('Choose a password you are not already using'), l), l.errorPasswordReused);
        expect(describeAccountError(bad('Only JPEG, PNG or WebP images are allowed'), l), l.errorImageType);
        expect(describeAccountError(bad('Image is larger than 2 MB'), l), l.errorImageTooLarge);
      }
    });

    test('413 is "image too large" whatever the body says', () {
      expect(describeAccountError(const ApiException(ApiErrorKind.badRequest, statusCode: 413), l10nEn),
          l10nEn.errorImageTooLarge);
    });

    test('anything else falls back to the generic text or the server message', () {
      expect(describeAccountError(bad('Something new'), l10nEn), 'Something new');
      expect(describeAccountError(const ApiException(ApiErrorKind.network), l10nEn), l10nEn.errorNetwork);
      expect(describeAccountError(const ApiException(ApiErrorKind.server, statusCode: 500), l10nEn),
          l10nEn.errorServer);
    });
  });
}
