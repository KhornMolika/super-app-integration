import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/features/account/presentation/honorific_label.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

import 'support/l10n.dart';

void main() {
  test('every honorific has its own label in both languages', () {
    expect(Honorific.values.map((h) => honorificLabel(l10nEn, h)),
        ['Mr.', 'Mrs.', 'Miss', 'H.E.', 'Lok Chumteav', 'Dr.']);
    final km = Honorific.values.map((h) => honorificLabel(l10nKm, h)).toList();
    expect(km.toSet().length, Honorific.values.length);
    expect(km, everyElement(isNotEmpty));
  });

  test('fromApi maps the backend values and ignores unknown ones', () {
    for (final h in Honorific.values) {
      expect(Honorific.fromApi(h.apiValue), h);
    }
    expect(Honorific.fromApi('KING'), isNull);
    expect(Honorific.fromApi(null), isNull);
  });
}
