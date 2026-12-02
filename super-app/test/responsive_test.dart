import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';

void main() {
  group('Responsive', () {
    test('app tiles: 4 columns on phones, more on tablets, at most 8', () {
      expect(Responsive.tileColumns(328), 4); // phone 360 wide, less 16 dp each side
      expect(Responsive.tileColumns(398), 4); // large phone
      expect(Responsive.tileColumns(736), 6); // tablet portrait (768)
      expect(Responsive.tileColumns(1008), 8); // wide, content capped at 1040
      expect(Responsive.tileColumns(4000), 8);
    });

    test('regulator cards: 4 on phones, at most 6', () {
      expect(Responsive.regulatorColumns(328), 4);
      expect(Responsive.regulatorColumns(736), 5);
      expect(Responsive.regulatorColumns(2000), 6);
    });

    test('a width that is not finite or positive falls back to 4 columns', () {
      expect(Responsive.tileColumns(double.infinity), 4);
      expect(Responsive.tileColumns(0), 4);
    });

    test('side rail from 840 dp', () {
      expect(Responsive.useRail(839), isFalse);
      expect(Responsive.useRail(840), isTrue);
    });

    test('content is centered at most 1040 dp wide', () {
      expect(Responsive.centeringInset(400), 0);
      expect(Responsive.centeringInset(1040), 0);
      expect(Responsive.centeringInset(1440), 200);
      expect(
        Responsive.centeredPadding(1440, const EdgeInsets.fromLTRB(16, 16, 16, 24)),
        const EdgeInsets.fromLTRB(216, 16, 216, 24),
      );
    });
  });
}
