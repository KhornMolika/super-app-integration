# Translations

- `app_en.arb` is the template (keys, placeholders, descriptions). `app_km.arb` must contain every key.
- Regenerate after editing: `flutter gen-l10n` (also runs on `flutter pub get`/`flutter run`).
- `test/l10n_test.dart` fails if a key or placeholder is missing in either file.

## Review status

The Khmer strings were drafted by the engineering team, not a professional translator.
**They need review by a native Khmer speaker before release**, especially the account,
security and deletion screens. Brand strings (`FSA SUPERAPP`, `One app, Many service`,
`CamDigiKey`) are intentionally not translated.
