import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/cards/card_wallet.dart';

import 'support/card_fakes.dart';
import 'support/fake_adapter.dart';

/// A clock that moves a minute forward on each read.
DateTime Function() _ticking() {
  var t = DateTime(2026, 10, 13, 9);
  return () => t = t.add(const Duration(minutes: 1));
}

ProviderContainer _container(InMemoryKeyValueStore kv) {
  final c = ProviderContainer(overrides: [
    tokenStoreProvider.overrideWithValue(InMemoryTokenStore()),
    httpAdapterProvider.overrideWithValue(FakeAdapter((r) => FakeReply(204))),
    keyValueStoreProvider.overrideWithValue(kv),
    cardWalletClockProvider.overrideWithValue(_ticking()),
  ]);
  addTearDown(c.dispose);
  return c;
}

Future<void> _signIn(ProviderContainer c, {String id = 'user-1'}) =>
    c.read(sessionManagerProvider).signIn(AuthSession.fromJson(sessionJson(id: id)));

List<String> _numbers(ProviderContainer c) => [for (final w in c.read(cardWalletProvider)) w.card.number];

void main() {
  test('signed out: empty, and an added card stays in memory', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    expect(c.read(cardWalletProvider), isEmpty);
    await c.read(cardWalletProvider.notifier).add(testCard);
    expect(_numbers(c), [testCard.number]);
    expect(kv.keys, isEmpty);
  });

  test('newest first; adding a card already there changes nothing', () async {
    final c = _container(InMemoryKeyValueStore());
    final wallet = c.read(cardWalletProvider.notifier);
    await wallet.add(testCard);
    await wallet.add(otherCard);
    await wallet.add(testCard);
    expect(_numbers(c), [otherCard.number, testCard.number]);
    expect(c.read(cardWalletProvider).byNumber(testCard.number)?.card, testCard);
    expect(c.read(cardWalletProvider).byNumber('NOPE'), isNull);
  });

  test('saved per user and read back after a restart', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    await c.read(cardWalletProvider.notifier).add(testCard);
    await c.read(cardWalletProvider.notifier).add(otherCard);

    final restarted = _container(kv);
    await _signIn(restarted);
    expect(restarted.read(cardWalletProvider), c.read(cardWalletProvider));

    final otherUser = _container(kv);
    await _signIn(otherUser, id: 'user-2');
    expect(otherUser.read(cardWalletProvider), isEmpty);
  });

  test('remove and report lost are saved; the first report time is kept', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    final wallet = c.read(cardWalletProvider.notifier);
    await wallet.add(testCard);
    await wallet.add(otherCard);
    await wallet.reportLost(testCard.number);
    final lostAt = c.read(cardWalletProvider).byNumber(testCard.number)!.reportedLostAt;
    expect(lostAt, isNotNull);
    await wallet.reportLost(testCard.number);
    expect(c.read(cardWalletProvider).byNumber(testCard.number)!.reportedLostAt, lostAt);
    await wallet.reportLost('NOPE'); // unknown: no change
    await wallet.remove(otherCard.number);

    final restarted = _container(kv);
    await _signIn(restarted);
    expect(_numbers(restarted), [testCard.number]);
    expect(restarted.read(cardWalletProvider).single.isLost, isTrue);
  });

  test('a malformed entry is skipped, the rest load', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await c.read(cacheStoreProvider).write('user-1', CardWalletController.cacheKey, [
      {'card': testCard.toJson(), 'addedAt': 1760000000000},
      {'card': 'oops', 'addedAt': 1},
      {'card': otherCard.toJson(), 'addedAt': 'yesterday'},
      {'card': otherCard.toJson(), 'addedAt': 1, 'reportedLostAt': 'no'},
      'x',
    ]);
    await _signIn(c);
    expect(_numbers(c), [testCard.number]);
  });

  test('a cache entry that is not a list reads as an empty wallet', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await c.read(cacheStoreProvider).write('user-1', CardWalletController.cacheKey, 'oops');
    await _signIn(c);
    expect(c.read(cardWalletProvider), isEmpty);
  });

  test('signing out clears the wallet', () async {
    final kv = InMemoryKeyValueStore();
    final c = _container(kv);
    await _signIn(c);
    await c.read(cardWalletProvider.notifier).add(testCard);
    await c.read(sessionManagerProvider).signOut();
    await pumpEventQueue();
    expect(c.read(cardWalletProvider), isEmpty);
    expect(c.read(cacheStoreProvider).read('user-1', CardWalletController.cacheKey), isNull);
  });
}
