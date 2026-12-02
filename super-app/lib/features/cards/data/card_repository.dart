import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/features/cards/data/card_code.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/data/sample_cards.dart';

/// Finds the card a scanned QR code points to. Serves [sampleCards] for now;
/// a backend lookup replaces this class (override [cardRepositoryProvider]).
class CardRepository {
  const CardRepository([this._cards = sampleCards]);

  final List<IdCard> _cards;

  /// The card for [scanned] (raw QR text), or null if it isn't an FSA card.
  Future<IdCard?> lookup(String scanned) async {
    final number = parseCardNumber(scanned);
    if (number == null) return null;
    for (final card in _cards) {
      if (card.number.toUpperCase() == number) return card;
    }
    return null;
  }
}

final cardRepositoryProvider = Provider<CardRepository>((ref) => const CardRepository());
