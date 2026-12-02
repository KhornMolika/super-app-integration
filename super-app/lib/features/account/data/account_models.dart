import 'package:mobile_super_app/features/auth/data/models.dart';

/// PATCH /mobile/me body. Every field is sent; '' clears (sent as null).
class ProfileUpdate {
  const ProfileUpdate({
    required this.name,
    required this.honorific,
    required this.position,
    required this.organizationUnit,
    required this.staffId,
  });

  final String name;
  final Honorific? honorific;
  final String position;
  final String organizationUnit;
  final String staffId;

  static String? _orNull(String v) => v.trim().isEmpty ? null : v.trim();

  Map<String, Object?> toJson() => {
        'name': name.trim(),
        'honorific': honorific?.apiValue,
        'position': _orNull(position),
        'organizationUnit': _orNull(organizationUnit),
        'staffId': _orNull(staffId),
      };
}
