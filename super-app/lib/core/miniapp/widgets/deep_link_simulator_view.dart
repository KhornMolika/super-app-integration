import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:mobile_super_app/core/config/app_config.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Dynamic Simulator & Inspection Screen for DEEP_LINK mini-apps in Web Sandbox.
/// Prevents blank web pages and provides deep link inspection, URL building, and fallback testing.
class DynamicDeepLinkSimulatorView extends StatefulWidget {
  final dynamic app;

  const DynamicDeepLinkSimulatorView({super.key, this.app});

  @override
  State<DynamicDeepLinkSimulatorView> createState() => _DynamicDeepLinkSimulatorViewState();
}

class _DynamicDeepLinkSimulatorViewState extends State<DynamicDeepLinkSimulatorView> {
  final TextEditingController _paramsController = TextEditingController();
  String _statusFeedback = 'Deep link handoff handler ready.';
  bool _isLaunching = false;

  @override
  void dispose() {
    _paramsController.dispose();
    super.dispose();
  }

  Widget _buildLogo(String? logoUrl, String name) {
    final resolvedUrl = AppConfig.resolveAssetUrl(logoUrl);
    final fallback = Container(
      width: 52,
      height: 52,
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(12),
      ),
      child: const Icon(Icons.link_rounded, color: Colors.white, size: 28),
    );

    if (resolvedUrl != null && resolvedUrl.isNotEmpty) {
      if (resolvedUrl.startsWith('data:')) {
        try {
          final comma = resolvedUrl.indexOf(',');
          if (comma != -1) {
            final bytes = base64Decode(resolvedUrl.substring(comma + 1).trim());
            return ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.memory(
                bytes,
                width: 52,
                height: 52,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => fallback,
              ),
            );
          }
        } catch (_) {}
      }
      if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
        return ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Image.network(
            resolvedUrl,
            width: 52,
            height: 52,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => fallback,
          ),
        );
      }
    }
    return fallback;
  }

  @override
  Widget build(BuildContext context) {
    final effectiveApp = widget.app is Map ? widget.app : (widget.app ?? {});
    final name = (effectiveApp['name'] ?? 'Deep Link MiniApp').toString();
    final category = (effectiveApp['category'] ?? 'External Service').toString();
    final version = (effectiveApp['version'] ?? effectiveApp['currentReleaseVersion'] ?? '1.0.0').toString();
    final config = effectiveApp['integrationConfig'] is Map ? effectiveApp['integrationConfig'] : {};

    final baseScheme = (config['urlScheme'] ?? config['deepLink'] ?? '').toString();
    final playStoreUrl = (config['playStoreUrl'] ?? '').toString();
    final appStoreUrl = (config['appStoreUrl'] ?? '').toString();

    final extraParams = _paramsController.text.trim();
    String computedUri = baseScheme;
    if (extraParams.isNotEmpty) {
      if (baseScheme.contains('?')) {
        computedUri = '$baseScheme&${extraParams.startsWith('&') || extraParams.startsWith('?') ? extraParams.substring(1) : extraParams}';
      } else {
        computedUri = '$baseScheme${extraParams.startsWith('?') ? extraParams : '?$extraParams'}';
      }
    }

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Row(
          children: [
            const Icon(Icons.link_rounded, color: HomeScreen.primaryGreen, size: 22),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                name,
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A)),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        backgroundColor: Colors.white,
        elevation: 0.5,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_rounded, color: Color(0xFF1E293B)),
          onPressed: () {
            if (GoRouter.maybeOf(context) != null && GoRouter.of(context).canPop()) {
              context.pop();
            } else if (Navigator.of(context).canPop()) {
              Navigator.of(context).pop();
            }
          },
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 12),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: HomeScreen.primaryGreen.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: HomeScreen.primaryGreen.withValues(alpha: 0.3)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.verified_rounded, color: HomeScreen.primaryGreen, size: 14),
                const SizedBox(width: 4),
                Text(
                  'v$version Deep Link',
                  style: const TextStyle(
                    color: HomeScreen.primaryGreen,
                    fontSize: 11,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Hero Card
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [HomeScreen.primaryGreen, Color(0xFF2E7D32)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: HomeScreen.primaryGreen.withValues(alpha: 0.25),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Row(
                children: [
                  _buildLogo(effectiveApp['logo']?.toString(), name),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'OS Scheme Handoff (RFC 3986)',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.85),
                            fontSize: 12,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                category,
                                style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.15),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: const Text(
                                'Native Mobile Handoff',
                                style: TextStyle(color: Colors.white, fontSize: 11),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Sandbox Environment Notice Card
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF3C7),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.4)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.info_outline_rounded, color: Color(0xFFD97706), size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Web Sandbox Preview Notice',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                            color: Color(0xFF92400E),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'You are viewing this Deep Link MiniApp in the Web Sandbox. Desktop web browsers cannot directly invoke mobile app schemes (e.g. $baseScheme).\n\nTo test real native app-to-app switching on a device, install the SuperApp test APK on your Android or iOS phone.',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xFF78350F),
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Deep Link Configuration & Inspector
            _buildSectionCard(
              title: 'URL Scheme Configuration',
              icon: Icons.alt_route_rounded,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Target URL Scheme',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0F172A),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: SelectableText(
                            baseScheme.isNotEmpty ? baseScheme : 'No URL scheme configured',
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              color: Color(0xFF38BDF8),
                              fontWeight: FontWeight.w600,
                              fontSize: 13,
                            ),
                          ),
                        ),
                        if (baseScheme.isNotEmpty)
                          IconButton(
                            icon: const Icon(Icons.copy_rounded, color: Colors.white70, size: 18),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(),
                            tooltip: 'Copy Scheme',
                            onPressed: () {
                              Clipboard.setData(ClipboardData(text: baseScheme));
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(content: Text('URL scheme copied to clipboard')),
                              );
                            },
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),

                  // Query Parameter Builder
                  const Text(
                    'Test Parameters / Query Builder (Optional)',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: _paramsController,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      hintText: 'e.g. ?declaration_id=TX-8910&ref=sandbox',
                      hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                      isDense: true,
                    ),
                    style: const TextStyle(fontSize: 13, fontFamily: 'monospace'),
                  ),
                  const SizedBox(height: 10),

                  if (extraParams.isNotEmpty) ...[
                    const Text(
                      'Computed Launch URI',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
                    ),
                    const SizedBox(height: 4),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: const Color(0xFFCBD5E1)),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: SelectableText(
                              computedUri,
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                color: Color(0xFF0F172A),
                                fontSize: 12,
                              ),
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.copy_rounded, color: Color(0xFF64748B), size: 16),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(),
                            tooltip: 'Copy Computed URI',
                            onPressed: () {
                              Clipboard.setData(ClipboardData(text: computedUri));
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(content: Text('Computed launch URI copied')),
                              );
                            },
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                  ],

                  // Action Buttons
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ElevatedButton.icon(
                        icon: _isLaunching
                            ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Icon(Icons.open_in_new_rounded, size: 16),
                        label: const Text('Test Launch Scheme'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: HomeScreen.primaryGreen,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        ),
                        onPressed: baseScheme.isEmpty || _isLaunching
                            ? null
                            : () async {
                                setState(() {
                                  _isLaunching = true;
                                  _statusFeedback = 'Attempting to dispatch $computedUri to OS/browser...';
                                });
                                final uri = Uri.tryParse(computedUri);
                                if (uri != null) {
                                  try {
                                    await launchUrl(uri, mode: LaunchMode.externalApplication);
                                    setState(() {
                                      _statusFeedback = 'Dispatched $computedUri. On native devices, this triggers the external app.';
                                    });
                                  } catch (e) {
                                    setState(() {
                                      _statusFeedback = 'Browser could not handle scheme: $e';
                                    });
                                  }
                                }
                                setState(() {
                                  _isLaunching = false;
                                });
                              },
                      ),
                      OutlinedButton.icon(
                        icon: const Icon(Icons.copy_rounded, size: 16),
                        label: const Text('Copy Scheme'),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFF334155),
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        ),
                        onPressed: baseScheme.isEmpty
                            ? null
                            : () {
                                Clipboard.setData(ClipboardData(text: computedUri));
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Copied: $computedUri')),
                                );
                              },
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Store Fallbacks Card
            _buildSectionCard(
              title: 'Platform Store Fallbacks',
              icon: Icons.store_mall_directory_rounded,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'If the target application is not installed on the user\'s device, SuperApp automatically routes them to the configured app store.',
                    style: TextStyle(fontSize: 12, color: Color(0xFF64748B), height: 1.4),
                  ),
                  const SizedBox(height: 12),

                  // Google Play
                  _buildStoreRow(
                    icon: Icons.android_rounded,
                    platform: 'Google Play Store',
                    url: playStoreUrl,
                  ),
                  const Divider(height: 18),

                  // Apple App Store
                  _buildStoreRow(
                    icon: Icons.apple_rounded,
                    platform: 'Apple App Store',
                    url: appStoreUrl,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Live Diagnostics & Status
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFF0F172A),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(
                    children: [
                      Icon(Icons.terminal_rounded, color: Color(0xFF10B981), size: 16),
                      SizedBox(width: 8),
                      Text(
                        'Simulator Diagnostics Log',
                        style: TextStyle(color: Color(0xFF94A3B8), fontSize: 11, fontWeight: FontWeight.bold),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _statusFeedback,
                    style: const TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 12,
                      color: Color(0xFFA7F3D0),
                      height: 1.4,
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

  Widget _buildSectionCard({
    required String title,
    required IconData icon,
    required Widget child,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.02),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: HomeScreen.primaryGreen),
              const SizedBox(width: 8),
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 14,
                  color: Color(0xFF0F172A),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          child,
        ],
      ),
    );
  }

  Widget _buildStoreRow({
    required IconData icon,
    required String platform,
    required String url,
  }) {
    final hasUrl = url.trim().isNotEmpty;
    return Row(
      children: [
        Icon(icon, size: 20, color: const Color(0xFF475569)),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                platform,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF1E293B)),
              ),
              Text(
                hasUrl ? url : 'Not configured (optional)',
                style: TextStyle(
                  fontSize: 11,
                  fontFamily: hasUrl ? 'monospace' : null,
                  color: hasUrl ? const Color(0xFF0284C7) : const Color(0xFF94A3B8),
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
        if (hasUrl)
          TextButton(
            onPressed: () {
              final uri = Uri.tryParse(url.trim());
              if (uri != null) {
                launchUrl(uri, mode: LaunchMode.externalApplication);
              }
            },
            child: const Text('Open URL', style: TextStyle(fontSize: 12)),
          ),
      ],
    );
  }
}
