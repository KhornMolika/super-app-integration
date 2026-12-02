import 'dart:convert';
import 'package:flutter/material.dart';
import '../../config/app_config.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'terms_reader_view.dart';

class MiniAppConsentSheet extends StatelessWidget {
  final dynamic app;
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  const MiniAppConsentSheet({
    super.key,
    required this.app,
    required this.onAccept,
    required this.onDecline,
  });

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final Map<String, dynamic> appMap = app is Map<String, dynamic>
        ? app
        : (app is Map ? Map<String, dynamic>.from(app) : {});

    final String name = (appMap['name'] ?? l.miniAppDefaultName).toString();
    final String version =
        (appMap['version'] ?? appMap['currentReleaseVersion'] ?? '1.0.0')
            .toString();
    final String? logoUrl = appMap['logo'];
    final String? teamName =
        appMap['teamName'] ?? appMap['ownerName'] ?? l.consentVerifiedPartner;
    final String description =
        (appMap['shortDescription'] ??
                appMap['fullDescription'] ??
                l.consentDefaultDescription)
            .toString();
    final String? termsDesc =
        appMap['termsDescription'] ?? appMap['termsAndConditions'];
    final String? privacyDesc =
        appMap['privacyPolicyDescription'] ?? appMap['privacyPolicy'];
    final List<dynamic> permissions = (appMap['permissions'] as List? ?? []);

    return Container(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.88,
      ),
      decoration: const BoxDecoration(
        color: Color(0xFF0F172A),
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        border: Border(top: BorderSide(color: Color(0xFF1E293B), width: 1.5)),
        boxShadow: [
          BoxShadow(
            color: Colors.black87,
            blurRadius: 30,
            offset: Offset(0, -10),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Top Drag Handle
            Center(
              child: Container(
                width: 44,
                height: 4.5,
                margin: const EdgeInsets.only(top: 12, bottom: 16),
                decoration: BoxDecoration(
                  color: const Color(0xFF334155),
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
            ),

            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 20.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Header with App Identity
                    Row(
                      children: [
                        _buildLogo(logoUrl, name),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      name,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 18,
                                        fontWeight: FontWeight.bold,
                                      ),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 6,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: const Color(
                                        0xFF10B981,
                                      ).withValues(alpha: 0.15),
                                      borderRadius: BorderRadius.circular(6),
                                      border: Border.all(
                                        color: const Color(
                                          0xFF10B981,
                                        ).withValues(alpha: 0.35),
                                      ),
                                    ),
                                    child: Text(
                                      'v$version',
                                      style: const TextStyle(
                                        color: Color(0xFF34D399),
                                        fontSize: 11,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                teamName ?? l.consentVerifiedPartner,
                                style: const TextStyle(
                                  color: Color(0xFF94A3B8),
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 16),
                    Text(
                      description,
                      style: const TextStyle(
                        color: Color(0xFFCBD5E1),
                        fontSize: 13.5,
                        height: 1.45,
                      ),
                    ),

                    const SizedBox(height: 20),

                    // Required Capabilities & Permissions section
                    if (permissions.isNotEmpty) ...[
                      Text(
                        l.consentRequiredPermissions,
                        style: const TextStyle(
                          color: Color(0xFF64748B),
                          fontSize: 11.5,
                          fontWeight: FontWeight.bold,
                          letterSpacing: 0.8,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFF1E293B),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFF334155)),
                        ),
                        child: Column(
                          children: [
                            for (int i = 0; i < permissions.length; i++) ...[
                              _buildPermissionTile(permissions[i]),
                              if (i < permissions.length - 1)
                                const Divider(
                                  height: 1,
                                  color: Color(0xFF334155),
                                ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),
                    ],

                    // Terms & Privacy Links
                    Row(
                      children: [
                        if (termsDesc != null && termsDesc.isNotEmpty)
                          Expanded(
                            child: TextButton.icon(
                              onPressed: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => TermsReaderView(
                                      title: l.consentTermsTitle(name),
                                      content: termsDesc,
                                    ),
                                  ),
                                );
                              },
                              icon: const Icon(
                                Icons.description_outlined,
                                size: 16,
                                color: Color(0xFF60A5FA),
                              ),
                              label: Text(
                                l.consentTerms,
                                style: const TextStyle(
                                  color: Color(0xFF60A5FA),
                                  fontSize: 12.5,
                                ),
                              ),
                            ),
                          ),
                        if (privacyDesc != null && privacyDesc.isNotEmpty)
                          Expanded(
                            child: TextButton.icon(
                              onPressed: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => TermsReaderView(
                                      title: l.consentPrivacyTitle(name),
                                      content: privacyDesc,
                                    ),
                                  ),
                                );
                              },
                              icon: const Icon(
                                Icons.privacy_tip_outlined,
                                size: 16,
                                color: Color(0xFF34D399),
                              ),
                              label: Text(
                                l.consentPrivacy,
                                style: const TextStyle(
                                  color: Color(0xFF34D399),
                                  fontSize: 12.5,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            ),

            // Action Buttons
            Container(
              padding: const EdgeInsets.all(20.0),
              decoration: const BoxDecoration(
                color: Color(0xFF0F172A),
                border: Border(top: BorderSide(color: Color(0xFF1E293B))),
              ),
              child: Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: OutlinedButton(
                      onPressed: onDecline,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF94A3B8),
                        side: const BorderSide(color: Color(0xFF334155)),
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: Text(
                        l.commonDecline,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    flex: 3,
                    child: ElevatedButton(
                      onPressed: onAccept,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF10B981),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        elevation: 0,
                      ),
                      child: Text(
                        l.consentAgreeOpen,
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 15,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLogo(String? logoUrl, String name) {
    final String? resolvedUrl = AppConfig.resolveAssetUrl(logoUrl);
    if (resolvedUrl != null && resolvedUrl.isNotEmpty) {
      if (resolvedUrl.startsWith('data:')) {
        try {
          final comma = resolvedUrl.indexOf(',');
          if (comma != -1) {
            final bytes = base64Decode(resolvedUrl.substring(comma + 1).trim());
            return ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: Image.memory(
                bytes,
                width: 52,
                height: 52,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => _buildFallbackLogo(name),
              ),
            );
          }
        } catch (_) {}
      }
      if (resolvedUrl.startsWith('http://') ||
          resolvedUrl.startsWith('https://')) {
        return ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: Image.network(
            resolvedUrl,
            width: 52,
            height: 52,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => _buildFallbackLogo(name),
          ),
        );
      }
    }
    return _buildFallbackLogo(name);
  }

  Widget _buildFallbackLogo(String name) {
    final initials = name.isNotEmpty
        ? name.substring(0, name.length > 2 ? 2 : name.length).toUpperCase()
        : 'MA';
    return Container(
      width: 52,
      height: 52,
      decoration: BoxDecoration(
        color: const Color(0xFF1E293B),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFF334155)),
      ),
      child: Center(
        child: Text(
          initials,
          style: const TextStyle(
            color: Color(0xFF34D399),
            fontWeight: FontWeight.bold,
            fontSize: 18,
          ),
        ),
      ),
    );
  }

  _PermissionInfo _resolvePermissionMetadata(dynamic perm) {
    final Map<String, dynamic> p = perm is Map<String, dynamic>
        ? perm
        : (perm is Map
              ? Map<String, dynamic>.from(perm)
              : {'type': perm.toString()});

    final String rawKey =
        (p['type'] ??
                p['key'] ??
                p['permission'] ??
                p['name'] ??
                perm.toString())
            .toString()
            .trim();
    final String? customPurpose =
        p['purpose'] ?? p['reason'] ?? p['description'];

    // Normalize key (strip android.permission., NS...UsageDescription, prefixes)
    String cleanKey = rawKey
        .toLowerCase()
        .replaceAll('android.permission.', '')
        .replaceAll('ns', '')
        .replaceAll('usagedescription', '')
        .replaceAll('device_', '')
        .replaceAll('hardware_', '');

    String title;
    IconData icon;
    String defaultPurpose;

    if (cleanKey.contains('camera')) {
      title = 'Camera Access';
      icon = Icons.camera_alt_outlined;
      defaultPurpose =
          'Capture photos, scan QR codes, and upload identity/claim documents.';
    } else if (cleanKey.contains('location') || cleanKey.contains('gps')) {
      title = 'Location Services';
      icon = Icons.location_on_outlined;
      defaultPurpose =
          'Access GPS coordinates for nearby branches, route tracking, and fraud prevention.';
    } else if (cleanKey.contains('bio') ||
        cleanKey.contains('finger') ||
        cleanKey.contains('faceid') ||
        cleanKey.contains('auth')) {
      title = 'Biometric Authentication';
      icon = Icons.fingerprint;
      defaultPurpose =
          'Authenticate transactions and securely verify user identity with Face ID or Fingerprint.';
    } else if (cleanKey.contains('mic') ||
        cleanKey.contains('audio') ||
        cleanKey.contains('record')) {
      title = 'Microphone Access';
      icon = Icons.mic_none_outlined;
      defaultPurpose =
          'Record audio notes and enable voice-guided assistant features.';
    } else if (cleanKey == 'take_photo' || cleanKey.contains('camera')) {
      title = 'Camera Access';
      icon = Icons.camera_alt_outlined;
      defaultPurpose =
          'Capture photos and verification documents using your device camera.';
    } else if (cleanKey == 'photo_library') {
      title = 'Photo Library';
      icon = Icons.photo_library_outlined;
      defaultPurpose =
          'Select existing photos and document images from your library.';
    } else if (cleanKey == 'secure_storage') {
      title = 'Secure Vault Storage';
      icon = Icons.lock_outline;
      defaultPurpose =
          'Securely store encrypted tokens, session data, and offline cache.';
    } else if (cleanKey.contains('storage') ||
        cleanKey.contains('file') ||
        cleanKey.contains('photo') ||
        cleanKey.contains('media')) {
      title = 'Files & Storage';
      icon = Icons.folder_outlined;
      defaultPurpose =
          'Read and write documents, cached files, and policy attachments.';
    } else if (cleanKey.contains('nfc')) {
      title = 'NFC Reader';
      icon = Icons.nfc;
      defaultPurpose =
          'Scan contactless smart cards and national identity e-chips.';
    } else if (cleanKey.contains('blue')) {
      title = 'Bluetooth Connectivity';
      icon = Icons.bluetooth;
      defaultPurpose =
          'Connect to and communicate with nearby verified peripheral devices.';
    } else if (cleanKey.contains('contact')) {
      title = 'Contacts Access';
      icon = Icons.contacts_outlined;
      defaultPurpose =
          'Select verified recipients and phone numbers directly from your address book.';
    } else if (cleanKey.contains('network') || cleanKey.contains('internet')) {
      title = 'Network Access';
      icon = Icons.wifi;
      defaultPurpose =
          'Connect securely to backend financial endpoints and encrypt communication.';
    } else if (cleanKey.contains('notif')) {
      title = 'Push Notifications';
      icon = Icons.notifications_active_outlined;
      defaultPurpose =
          'Receive real-time transaction updates, security alerts, and system notices.';
    } else {
      final words = rawKey
          .replaceAll('_', ' ')
          .replaceAll('-', ' ')
          .replaceAll('.', ' ')
          .split(' ')
          .where((w) => w.isNotEmpty)
          .map(
            (w) =>
                w[0].toUpperCase() +
                (w.length > 1 ? w.substring(1).toLowerCase() : ''),
          )
          .join(' ');
      title = words.isNotEmpty
          ? (words.toLowerCase().contains('access') ||
                    words.toLowerCase().contains('permission')
                ? words
                : '$words Access')
          : 'Application Capability';
      icon = Icons.security;
      defaultPurpose =
          'Required for secure operations and runtime functionality within the Super App.';
    }

    if (p['name'] != null &&
        p['name'].toString().trim().isNotEmpty &&
        p['name'].toString().trim().toLowerCase() != 'permission') {
      title = p['name'].toString().trim();
    }

    final effectivePurpose =
        (customPurpose != null && customPurpose.toString().trim().isNotEmpty)
        ? customPurpose.toString().trim()
        : defaultPurpose;

    return _PermissionInfo(title: title, icon: icon, purpose: effectivePurpose);
  }

  Widget _buildPermissionTile(dynamic perm) {
    final info = _resolvePermissionMetadata(perm);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14.0, vertical: 12.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(7),
            decoration: BoxDecoration(
              color: const Color(0xFF38BDF8).withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: const Color(0xFF38BDF8).withValues(alpha: 0.25),
              ),
            ),
            child: Icon(info.icon, size: 18, color: const Color(0xFF38BDF8)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  info.title,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w600,
                    fontSize: 13.5,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  info.purpose,
                  style: const TextStyle(
                    color: Color(0xFF94A3B8),
                    fontSize: 12,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _PermissionInfo {
  final String title;
  final IconData icon;
  final String purpose;

  const _PermissionInfo({
    required this.title,
    required this.icon,
    required this.purpose,
  });
}
