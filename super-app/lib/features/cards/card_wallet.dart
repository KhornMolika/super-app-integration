import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';

/// A card in the wallet: a full copy of the card (so it shows offline and
/// survives the sample list changing), when it was added, and when the user
/// reported it lost.
@immutable
class WalletCard {
  const WalletCard({required this.card, required this.addedAt, this.reportedLostAt});

  final IdCard card;
  final DateTime addedAt;
  final DateTime? reportedLostAt;

  bool get isLost => reportedLostAt != null;

  Map<String, Object?> toJson() => {
        'card': card.toJson(),
        'addedAt': addedAt.millisecondsSinceEpoch,
        'reportedLostAt': reportedLostAt?.millisecondsSinceEpoch,
      };

  static WalletCard? tryParse(Object? json) {
    if (json is! Map) return null;
    final card = IdCard.tryParse(json['card']);
    final added = json['addedAt'];
    final lost = json['reportedLostAt'];
    if (card == null || added is! int || (lost != null && lost is! int)) return null;
    return WalletCard(
      card: card,
      addedAt: DateTime.fromMillisecondsSinceEpoch(added),
      reportedLostAt: lost is int ? DateTime.fromMillisecondsSinceEpoch(lost) : null,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is WalletCard &&
      other.card == card &&
      other.addedAt == addedAt &&
      other.reportedLostAt == reportedLostAt;

  @override
  int get hashCode => Object.hash(card, addedAt, reportedLostAt);
}

/// The signed-in user's FSA ID cards, newest first. Saved per user in the
/// cache store, which is wiped when their session ends; signed out, changes
/// stay in memory.
class CardWalletController extends Notifier<List<WalletCard>> {
  static const cacheKey = 'cards.wallet';

  @override
  List<WalletCard> build() {
    ref.watch(sessionStatusProvider); // rebuild for whoever signs in next
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return const [];
    final data = ref.read(cacheStoreProvider).read(userId, cacheKey)?.data;
    if (data is! List) return const [];
    // An entry that doesn't parse (e.g. saved by an older version) is skipped.
    return List.unmodifiable(data.map(WalletCard.tryParse).whereType<WalletCard>());
  }

  /// Whole milliseconds, so a saved time reads back equal.
  DateTime _now() =>
      DateTime.fromMillisecondsSinceEpoch(ref.read(cardWalletClockProvider)().millisecondsSinceEpoch);

  /// Puts [card] first; does nothing if a card with its number is there.
  Future<void> add(IdCard card) async {
    if (state.byNumber(card.number) != null) return;
    await _save([WalletCard(card: card, addedAt: _now()), ...state]);
  }

  Future<void> remove(String number) => _save([
        for (final w in state)
          if (w.card.number != number) w,
      ]);

  /// Marks the card lost; a second report keeps the first time.
  Future<void> reportLost(String number) => _save([
        for (final w in state)
          w.card.number == number && !w.isLost
              ? WalletCard(card: w.card, addedAt: w.addedAt, reportedLostAt: _now())
              : w,
      ]);

  Future<void> _save(List<WalletCard> next) async {
    if (listEquals(next, state)) return;
    state = List.unmodifiable(next);
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return;
    await ref.read(cacheStoreProvider).write(userId, cacheKey, [for (final w in state) w.toJson()]);
  }
}

/// The wallet's clock. Overridden in tests.
final cardWalletClockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

final cardWalletProvider =
    NotifierProvider<CardWalletController, List<WalletCard>>(CardWalletController.new);

extension WalletLookup on List<WalletCard> {
  /// The wallet entry for the card [number], if there is one.
  WalletCard? byNumber(String number) {
    for (final w in this) {
      if (w.card.number == number) return w;
    }
    return null;
  }
}
