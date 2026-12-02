import 'package:mobile_super_app/features/cards/data/id_card.dart';

/// Cards the scanner recognises until a backend serves them. Their QR code
/// is `FSACARD:<number>`. The images are stand-ins cropped from the design
/// mockups; replace the files (same paths) with the issuer's samples.
const sampleCards = [
  IdCard(
    number: 'FSA-STAFF-0001',
    type: 'Electronic staff card',
    typeKm: 'បណ្ណសម្គាល់ខ្លួនឌីជីថល',
    holderName: 'SOK SATYA',
    holderNameKm: 'សុខ សត្យា',
    institution: 'NBFSA General Secretariat',
    institutionKm: 'អគ្គលេខាធិការដ្ឋាន អ.ស.ហ.',
    frontImage: 'assets/cards/sample-front.png',
    backImage: 'assets/cards/sample-back.png',
  ),
];
