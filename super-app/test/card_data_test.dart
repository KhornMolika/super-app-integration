import 'dart:ui' show Locale;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/features/cards/data/card_code.dart';
import 'package:mobile_super_app/features/cards/data/card_repository.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/data/sample_cards.dart';

import 'support/card_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized(); // rootBundle

  group('parseCardNumber', () {
    test('accepts FSACARD:, links and bare numbers, trimmed and upper-cased', () {
      expect(parseCardNumber('FSACARD:FSA-STAFF-0001'), 'FSA-STAFF-0001');
      expect(parseCardNumber('  fsacard:fsa-staff-0001 \n'), 'FSA-STAFF-0001');
      expect(parseCardNumber('https://verify.fsa.gov.kh/card/FSA-STAFF-0001'), 'FSA-STAFF-0001');
      expect(parseCardNumber('https://verify.fsa.gov.kh/card/FSA-STAFF-0001/'), 'FSA-STAFF-0001');
      expect(parseCardNumber('https://verify.fsa.gov.kh/check?card=fsa-staff-0001'), 'FSA-STAFF-0001');
      expect(parseCardNumber('http://fsa.gov.kh/v?id=FSA-STAFF-0001'), 'FSA-STAFF-0001');
      expect(parseCardNumber('FSA-STAFF-0001'), 'FSA-STAFF-0001');
    });

    test('rejects text that cannot be a card number', () {
      for (final code in [
        '',
        '   ',
        'FSACARD:',
        'hello world',
        'https://fsa.gov.kh/',
        'mailto:a@b.co',
        'WIFI:S:home;T:WPA;P:secret;;',
        'FSA STAFF 0001',
        'x' * 41,
      ]) {
        expect(parseCardNumber(code), isNull, reason: code);
      }
    });
  });

  group('CardRepository', () {
    const repo = CardRepository([testCard]);

    test('finds a card by any accepted form of its number', () async {
      expect(await repo.lookup('FSACARD:${testCard.number}'), testCard);
      expect(await repo.lookup(testCard.number.toLowerCase()), testCard);
      expect(await repo.lookup('https://verify.fsa.gov.kh/card/${testCard.number}'), testCard);
    });

    test('unknown or unreadable codes find nothing', () async {
      expect(await repo.lookup('FSACARD:NOPE-0000'), isNull);
      expect(await repo.lookup('hello world'), isNull);
    });
  });

  test('sample cards have unique, scannable numbers and bundled images', () async {
    expect(sampleCards, isNotEmpty);
    expect(sampleCards.map((c) => c.number).toSet(), hasLength(sampleCards.length));
    for (final c in sampleCards) {
      expect(parseCardNumber(c.number), c.number, reason: c.number);
      for (final image in [c.frontImage, c.backImage]) {
        expect((await rootBundle.load(image)).lengthInBytes, greaterThan(0), reason: image);
      }
    }
  });

  group('IdCard', () {
    test('round-trips through JSON', () {
      expect(IdCard.tryParse(testCard.toJson()), testCard);
    });

    test('a missing, empty or mistyped field reads as null', () {
      expect(IdCard.tryParse({...testCard.toJson(), 'holderName': ''}), isNull);
      expect(IdCard.tryParse({...testCard.toJson(), 'number': 7}), isNull);
      expect(IdCard.tryParse({...testCard.toJson()}..remove('backImage')), isNull);
      expect(IdCard.tryParse('oops'), isNull);
    });

    test('text follows the app language', () {
      expect(testCard.typeIn(const Locale('km')), testCard.typeKm);
      expect(testCard.typeIn(const Locale('en')), testCard.type);
      expect(testCard.holderIn(const Locale('km')), testCard.holderNameKm);
      expect(testCard.institutionIn(const Locale('en')), testCard.institution);
    });
  });
}
