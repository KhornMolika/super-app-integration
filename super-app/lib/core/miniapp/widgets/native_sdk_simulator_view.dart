import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Dynamic Simulator for any Native SDK mini-app registered on the platform.
/// Handles Android AAR and iOS XCFramework metadata, permissions, and lifecycle bridging.
class DynamicNativeSdkSimulatorView extends StatefulWidget {
  final dynamic app;

  const DynamicNativeSdkSimulatorView({super.key, this.app});

  @override
  State<DynamicNativeSdkSimulatorView> createState() => _DynamicNativeSdkSimulatorViewState();
}

class _DynamicNativeSdkSimulatorViewState extends State<DynamicNativeSdkSimulatorView> {
  bool _isLaunching = false;
  bool _isLaunched = false;
  String _consoleOutput = 'Native SDK bridge ready. Awaiting invocation.';
  String? _attestationToken;

  @override
  Widget build(BuildContext context) {
    final effectiveApp = widget.app is Map ? widget.app : (widget.app ?? {});
    final name = (effectiveApp['name'] ?? 'Native SDK MiniApp').toString();
    final category = (effectiveApp['category'] ?? 'Enterprise Service').toString();
    final version = (effectiveApp['version'] ?? effectiveApp['currentReleaseVersion'] ?? '1.0.0').toString();
    final description = (effectiveApp['shortDescription'] ?? effectiveApp['fullDescription'] ?? 'Native SDK capability flow').toString();
    final config = effectiveApp['integrationConfig'] is Map ? effectiveApp['integrationConfig'] : {};

    final androidPackage = (config['androidPackageName'] ?? 'com.vendor.sdk').toString();
    final androidActivity = (config['androidObjectName'] ?? 'MainActivity').toString();
    final androidMavenArtifact = (config['androidMavenArtifactId'] ?? 'vendor-sdk').toString();
    final androidMavenVersion = (config['androidMavenVersion'] ?? version).toString();
    final iosModule = (config['iosModuleName'] ?? config['iosTypeName'] ?? 'VendorSDK').toString();

    final permissionsRaw = effectiveApp['permissions'];
    final List<String> permissions = [];
    if (permissionsRaw is List) {
      for (final p in permissionsRaw) {
        if (p is String) {
          permissions.add(p);
        } else if (p is Map && p['name'] != null) {
          permissions.add(p['name'].toString());
        } else if (p is Map && p['type'] != null) {
          permissions.add(p['type'].toString());
        }
      }
    }
    if (permissions.isEmpty) {
      permissions.addAll(['Platform Attestation', 'Secure Enclave Storage']);
    }

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Row(
          children: [
            const Icon(Icons.memory_rounded, color: Color(0xFF0284C7), size: 22),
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
              color: const Color(0xFF0284C7).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: const Color(0xFF0284C7).withValues(alpha: 0.3)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.verified_rounded, color: Color(0xFF0284C7), size: 14),
                const SizedBox(width: 4),
                Text(
                  'v$version Native SDK',
                  style: const TextStyle(
                    color: Color(0xFF0284C7),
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
            // Vendor & Package Header Card
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF0369A1), Color(0xFF0284C7)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF0284C7).withValues(alpha: 0.25),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Row(
                children: [
                  Container(
                    width: 52,
                    height: 52,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(Icons.apps_rounded, color: Colors.white, size: 28),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '$androidPackage • $category',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.85),
                            fontSize: 11,
                            fontFamily: 'monospace',
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          description,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.9),
                            fontSize: 12,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Platform Bridge Architecture Spec
            const Row(
              children: [
                Icon(Icons.hub_rounded, size: 18, color: Color(0xFF0284C7)),
                SizedBox(width: 6),
                Text(
                  'Compiled Native Artifacts & Bridge',
                  style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                ),
              ],
            ),
            const SizedBox(height: 8),

            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Column(
                children: [
                  _buildBridgeRow(
                    icon: Icons.android_rounded,
                    title: 'Android Activity Entry',
                    value: '$androidPackage.$androidActivity',
                    badge: 'AAR',
                    badgeColor: const Color(0xFF10B981),
                  ),
                  const Divider(height: 16),
                  _buildBridgeRow(
                    icon: Icons.apple_rounded,
                    title: 'iOS Module Target',
                    value: '$iosModule.xcframework',
                    badge: 'XCFramework',
                    badgeColor: const Color(0xFF6366F1),
                  ),
                  const Divider(height: 16),
                  _buildBridgeRow(
                    icon: Icons.inventory_2_outlined,
                    title: 'Nexus Maven Artifact',
                    value: '$androidMavenArtifact:$androidMavenVersion',
                    badge: 'Repository Hosted',
                    badgeColor: const Color(0xFF0284C7),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Requested Capabilities & Permissions
            const Row(
              children: [
                Icon(Icons.shield_outlined, size: 18, color: Color(0xFF0284C7)),
                SizedBox(width: 6),
                Text(
                  'Required Host Capabilities',
                  style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                ),
              ],
            ),
            const SizedBox(height: 8),

            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: permissions.map((p) {
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: const Color(0xFFCBD5E1)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.check_circle_rounded, size: 14, color: Color(0xFF10B981)),
                      const SizedBox(width: 6),
                      Text(
                        p,
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF334155)),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),

            const SizedBox(height: 20),

            // Live MethodChannel Output Console
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFF0F172A),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Row(
                        children: [
                          Icon(Icons.terminal_rounded, color: Color(0xFF38BDF8), size: 16),
                          SizedBox(width: 6),
                          Text(
                            'MethodChannel("superapp/native_launcher")',
                            style: TextStyle(
                              color: Color(0xFF94A3B8),
                              fontSize: 11,
                              fontFamily: 'monospace',
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                      if (_isLaunching)
                        const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF38BDF8)),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _consoleOutput,
                    style: const TextStyle(
                      color: Color(0xFFF1F5F9),
                      fontSize: 12,
                      fontFamily: 'monospace',
                    ),
                  ),
                  if (_attestationToken != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      'ATTESTATION: $_attestationToken',
                      style: const TextStyle(
                        color: Color(0xFF34D399),
                        fontSize: 11,
                        fontFamily: 'monospace',
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Primary Launch Simulation Trigger
            SizedBox(
              width: double.infinity,
              height: 50,
              child: ElevatedButton.icon(
                onPressed: _isLaunching ? null : () => _simulateNativeLaunch(androidPackage, androidActivity),
                icon: Icon(
                  _isLaunched ? Icons.refresh_rounded : Icons.play_arrow_rounded,
                  size: 20,
                ),
                label: Text(
                  _isLaunching
                      ? 'Dispatching via Universal Native Launcher...'
                      : _isLaunched
                          ? 'Re-trigger Native Activity'
                          : 'Simulate Native MiniApp Launch',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0284C7),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBridgeRow({
    required IconData icon,
    required String title,
    required String value,
    required String badge,
    required Color badgeColor,
  }) {
    return Row(
      children: [
        Icon(icon, size: 20, color: const Color(0xFF475569)),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                style: const TextStyle(
                  fontSize: 12,
                  fontFamily: 'monospace',
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF0F172A),
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: badgeColor.withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(6),
            border: Border.all(color: badgeColor.withValues(alpha: 0.3)),
          ),
          child: Text(
            badge,
            style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: badgeColor),
          ),
        ),
      ],
    );
  }

  void _simulateNativeLaunch(String packageName, String activityName) async {
    setState(() {
      _isLaunching = true;
      _consoleOutput = 'Invoking MethodChannel("superapp/native_launcher").launch(\n'
          '  entryClass: "$packageName.$activityName",\n'
          '  userId: "usr_fsa_verified",\n'
          '  authToken: "tok_session_live_...\n'
          ');';
    });

    await Future.delayed(const Duration(milliseconds: 700));

    setState(() {
      _consoleOutput += '\n[OK] Native activity intent dispatched. Initializing lifecycle...';
    });

    await Future.delayed(const Duration(milliseconds: 700));

    final rand = DateTime.now().millisecondsSinceEpoch.toRadixString(16).toUpperCase();
    setState(() {
      _isLaunching = false;
      _isLaunched = true;
      _attestationToken = 'SDK-ATTEST-$rand-VERIFIED';
      _consoleOutput += '\n[SUCCESS] Native SDK returned status: COMPLETED (Result Code: 200). Attestation confirmed.';
    });
  }
}
