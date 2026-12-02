import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/network/api_client.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/features/account/data/account_models.dart';
import 'package:mobile_super_app/features/account/data/account_repository.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'support/fake_adapter.dart';

Map<String, Object?> profileBody({String? avatarVersion}) => {
      'id': 'user-1', 'email': 'a@b.co', 'name': 'Ann', 'emailVerified': true,
      'createdAt': '2026-01-01T00:00:00.000Z', 'status': 'ACTIVE', 'honorific': 'MRS',
      'position': 'Officer', 'organizationUnit': 'FSA', 'staffId': '1870200369',
      'avatarVersion': avatarVersion,
    };

AccountRepository _repo(FakeAdapter a) =>
    AccountRepository(createDio(baseUrl: 'https://api.test', allowCleartext: false, adapter: a));

void main() {
  test('getProfile parses every field and round-trips through toJson', () async {
    final p = await _repo(FakeAdapter((r) => FakeReply(200, profileBody()))).getProfile();
    expect(p.honorific, Honorific.mrs);
    expect(p.staffId, '1870200369');
    expect(p.status, 'ACTIVE');
    expect(UserProfile.fromJson(p.toJson()).toJson(), p.toJson());
  });

  test('updateProfile PATCHes only the given fields; empty strings clear', () async {
    final a = FakeAdapter((r) => FakeReply(200, profileBody()));
    await _repo(a).updateProfile(const ProfileUpdate(
        name: 'Ann B', honorific: Honorific.mr, position: '', organizationUnit: 'FSA', staffId: 'X-1'));
    expect(a.requests.single.method, 'PATCH');
    expect(a.requests.single.path, '/mobile/me');
    expect(a.requests.single.body,
        {'name': 'Ann B', 'honorific': 'MR', 'position': null, 'organizationUnit': 'FSA', 'staffId': 'X-1'});
  });

  test('uploadAvatar sends multipart; fetchAvatar returns bytes or null on 404', () async {
    final a = FakeAdapter((r) {
      if (r.method == 'POST') return FakeReply(200, profileBody(avatarVersion: 'v1'));
      if (r.path == '/mobile/me/avatar') return FakeReply.bytes(200, [1, 2, 3]);
      return FakeReply(404, {});
    });
    final repo = _repo(a);
    final p = await repo.uploadAvatar(Uint8List.fromList([9, 9]), filename: 'me.png');
    expect(p.avatarVersion, 'v1');
    final form = a.requests.first.body as FormData;
    expect(form.files.single.key, 'file');
    expect(form.files.single.value.filename, 'me.png');
    expect(await repo.fetchAvatar(), [1, 2, 3]);
    final none = _repo(FakeAdapter((r) => FakeReply(404, {})));
    expect(await none.fetchAvatar(), isNull);
  });

  test('changePassword returns the new session; deleteAccount returns purgeAfter', () async {
    final a = FakeAdapter((r) => r.path == '/mobile/me/password'
        ? FakeReply(200, sessionJson(access: 'a2', refresh: 'r2'))
        : FakeReply(202, {'purgeAfter': '2026-11-01T10:00:00.000Z'}));
    final repo = _repo(a);
    final s = await repo.changePassword(currentPassword: 'old', newPassword: 'new-long-pass');
    expect(s.refreshToken, 'r2');
    expect(a.requests.first.body, {'currentPassword': 'old', 'newPassword': 'new-long-pass'});
    expect(await repo.deleteAccount(password: 'pw'), DateTime.utc(2026, 11, 1, 10));
    expect(a.requests.last.body, {'password': 'pw'});
  });

  test('deleteAccount: a 2xx without a readable purgeAfter still succeeds, with no date', () async {
    for (final body in <Object?>[{'purgeAfter': 'not a date'}, {'purgeAfter': 42}, <String, Object?>{}, null]) {
      final repo = _repo(FakeAdapter((r) => FakeReply(202, body)));
      expect(await repo.deleteAccount(password: 'pw'), isNull, reason: '$body');
    }
  });

  test('errors surface as ApiException', () async {
    final repo = _repo(FakeAdapter((r) => FakeReply(400, {'message': 'Current password is incorrect'})));
    expect(
      repo.changePassword(currentPassword: 'x', newPassword: 'y'),
      throwsA(isA<ApiException>().having((e) => e.serverMessage, 'msg', 'Current password is incorrect')),
    );
  });
}
