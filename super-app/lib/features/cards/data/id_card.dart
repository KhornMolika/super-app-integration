import 'dart:ui' show Locale;

import 'package:flutter/foundation.dart';

/// An FSA ID card as its issuer describes it. The front and back images
/// carry everything printed on the card; the text fields label it in lists
/// and for screen readers.
@immutable
class IdCard {
  const IdCard({
    required this.number,
    required this.type,
    required this.typeKm,
    required this.holderName,
    required this.holderNameKm,
    required this.institution,
    required this.institutionKm,
    required this.frontImage,
    required this.backImage,
  });

  /// ID-1 (bank card) proportions, width / height.
  static const aspectRatio = 85.6 / 53.98;

  /// The wallet key, e.g. `FSA-STAFF-0001`.
  final String number;
  final String type;
  final String typeKm;
  final String holderName;
  final String holderNameKm;
  final String institution;
  final String institutionKm;

  /// A bundled `assets/` path now; an http(s) URL once a backend serves cards.
  final String frontImage;
  final String backImage;

  static bool _km(Locale locale) => locale.languageCode == 'km';
  String typeIn(Locale locale) => _km(locale) ? typeKm : type;
  String holderIn(Locale locale) => _km(locale) ? holderNameKm : holderName;
  String institutionIn(Locale locale) => _km(locale) ? institutionKm : institution;

  Map<String, Object?> toJson() => {
        'number': number,
        'type': type,
        'typeKm': typeKm,
        'holderName': holderName,
        'holderNameKm': holderNameKm,
        'institution': institution,
        'institutionKm': institutionKm,
        'frontImage': frontImage,
        'backImage': backImage,
      };

  /// Null unless every field is a non-empty string.
  static IdCard? tryParse(Object? json) {
    if (json is! Map) return null;
    String? s(String key) {
      final v = json[key];
      return v is String && v.trim().isNotEmpty ? v : null;
    }

    return switch ((
      s('number'),
      s('type'),
      s('typeKm'),
      s('holderName'),
      s('holderNameKm'),
      s('institution'),
      s('institutionKm'),
      s('frontImage'),
      s('backImage'),
    )) {
      (
        final String number,
        final String type,
        final String typeKm,
        final String holderName,
        final String holderNameKm,
        final String institution,
        final String institutionKm,
        final String frontImage,
        final String backImage,
      ) =>
        IdCard(
          number: number,
          type: type,
          typeKm: typeKm,
          holderName: holderName,
          holderNameKm: holderNameKm,
          institution: institution,
          institutionKm: institutionKm,
          frontImage: frontImage,
          backImage: backImage,
        ),
      _ => null,
    };
  }

  @override
  bool operator ==(Object other) => other is IdCard && mapEquals(other.toJson(), toJson());

  @override
  int get hashCode => Object.hashAll(toJson().values);
}
