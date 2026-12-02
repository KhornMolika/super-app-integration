import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class MiniAppSimulatorView extends StatefulWidget {
  final dynamic app;

  const MiniAppSimulatorView({super.key, this.app});

  @override
  State<MiniAppSimulatorView> createState() => _MiniAppSimulatorViewState();
}

class _MiniAppSimulatorViewState extends State<MiniAppSimulatorView> {
  int _currentStep = 0;
  bool _isProcessing = false;
  String _statusMessage = 'Ready to begin simulation.';
  String? _verificationId;

  @override
  Widget build(BuildContext context) {
    final effectiveApp = widget.app is Map ? widget.app : (widget.app ?? {});
    final name = (effectiveApp['name'] ?? 'MiniApp').toString();
    final version = (effectiveApp['version'] ?? effectiveApp['currentReleaseVersion'] ?? '1.0.0').toString();
    final config = effectiveApp['integrationConfig'];
    final packageName = (config is Map ? (config['packageName'] ?? '') : '').toString();
    final steps = _getWorkflowSteps(effectiveApp);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Text(
          name,
          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
        ),
        backgroundColor: Colors.white,
        elevation: 0.5,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Color(0xFF1E293B)),
          onPressed: () => context.pop(),
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 12),
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: const Color(0xFF10B981).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: const Color(0xFF10B981).withValues(alpha: 0.3)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.check_circle, color: Color(0xFF10B981), size: 14),
                const SizedBox(width: 4),
                Text(
                  'v$version Live',
                  style: const TextStyle(
                    color: Color(0xFF047857),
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
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Banner Header
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF1B6329), Color(0xFF2E8540)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF1B6329).withValues(alpha: 0.2),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Row(
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(Icons.verified_user, color: Colors.white, size: 28),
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
                          packageName.isNotEmpty ? packageName : 'Flutter Package MiniApp',
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.85),
                            fontSize: 12,
                            fontFamily: 'monospace',
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Live Simulator Card
            const Text(
              'Interactive Package Simulator',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.bold,
                color: Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'Test the mini app\'s native capability flows within the SuperApp runtime environment.',
              style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
            ),

            const SizedBox(height: 16),

            // Stepper / Workflow
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Column(
                children: [
                  _buildStepTile(
                    step: 0,
                    title: steps[0]['title'] as String,
                    subtitle: steps[0]['subtitle'] as String,
                    icon: steps[0]['icon'] as IconData,
                  ),
                  const Divider(height: 20),
                  _buildStepTile(
                    step: 1,
                    title: steps[1]['title'] as String,
                    subtitle: steps[1]['subtitle'] as String,
                    icon: steps[1]['icon'] as IconData,
                  ),
                  const Divider(height: 20),
                  _buildStepTile(
                    step: 2,
                    title: steps[2]['title'] as String,
                    subtitle: steps[2]['subtitle'] as String,
                    icon: steps[2]['icon'] as IconData,
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Status Console Card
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
                          Icon(Icons.terminal, color: Color(0xFF38BDF8), size: 16),
                          SizedBox(width: 6),
                          Text(
                            'Runtime Bridge Output',
                            style: TextStyle(
                              color: Color(0xFF94A3B8),
                              fontSize: 11,
                              fontFamily: 'monospace',
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                      if (_isProcessing)
                        const SizedBox(
                          width: 12,
                          height: 12,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Color(0xFF38BDF8),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _statusMessage,
                    style: const TextStyle(
                      color: Color(0xFFF1F5F9),
                      fontSize: 12,
                      fontFamily: 'monospace',
                    ),
                  ),
                  if (_verificationId != null) ...[
                    const SizedBox(height: 6),
                    Text(
                      'TOKEN: $_verificationId',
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

            // Primary Action Button
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton.icon(
                onPressed: _isProcessing ? null : () => _handleNextStep(steps),
                icon: Icon(
                  _currentStep == 3 ? Icons.refresh : Icons.play_arrow,
                  size: 20,
                ),
                label: Text(
                  _currentStep == 0
                      ? (steps[0]['action'] as String)
                      : _currentStep == 1
                          ? (steps[1]['action'] as String)
                          : _currentStep == 2
                              ? (steps[2]['action'] as String)
                              : 'Restart Workflow',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF1B6329),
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

  Widget _buildStepTile({
    required int step,
    required String title,
    required String subtitle,
    required IconData icon,
  }) {
    final isDone = _currentStep > step;
    final isCurrent = _currentStep == step;

    return Row(
      children: [
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: isDone
                ? const Color(0xFF10B981)
                : isCurrent
                    ? const Color(0xFF1B6329).withValues(alpha: 0.15)
                    : const Color(0xFFF1F5F9),
            shape: BoxShape.circle,
            border: Border.all(
              color: isDone
                  ? const Color(0xFF10B981)
                  : isCurrent
                      ? const Color(0xFF1B6329)
                      : const Color(0xFFCBD5E1),
              width: 1.5,
            ),
          ),
          child: Icon(
            isDone ? Icons.check : icon,
            size: 18,
            color: isDone
                ? Colors.white
                : isCurrent
                    ? const Color(0xFF1B6329)
                    : const Color(0xFF94A3B8),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                  color: isCurrent || isDone ? const Color(0xFF0F172A) : const Color(0xFF94A3B8),
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(
                  fontSize: 11,
                  color: isCurrent || isDone ? const Color(0xFF64748B) : const Color(0xFF94A3B8),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  void _handleNextStep(List<Map<String, dynamic>> steps) async {
    if (_currentStep == 3) {
      setState(() {
        _currentStep = 0;
        _verificationId = null;
        _statusMessage = 'Workflow reset. Ready to begin simulation.';
      });
      return;
    }

    setState(() => _isProcessing = true);

    if (_currentStep == 0) {
      setState(() => _statusMessage = steps[0]['p0'] as String);
      await Future.delayed(const Duration(milliseconds: 800));
      setState(() {
        _isProcessing = false;
        _currentStep = 1;
        _statusMessage = steps[0]['r0'] as String;
      });
    } else if (_currentStep == 1) {
      setState(() => _statusMessage = steps[1]['p1'] as String);
      await Future.delayed(const Duration(milliseconds: 900));
      setState(() {
        _isProcessing = false;
        _currentStep = 2;
        _statusMessage = steps[1]['r1'] as String;
      });
    } else if (_currentStep == 2) {
      setState(() => _statusMessage = steps[2]['p2'] as String);
      await Future.delayed(const Duration(milliseconds: 800));
      final randHex = DateTime.now().millisecondsSinceEpoch.toRadixString(16).toUpperCase();
      final prefix = steps[2]['prefix'] as String? ?? 'FSA-AUTH';
      setState(() {
        _isProcessing = false;
        _currentStep = 3;
        _verificationId = '$prefix-$randHex-CONFIRMED';
        _statusMessage = steps[2]['r2'] as String;
      });
    }
  }

  List<Map<String, dynamic>> _getWorkflowSteps(Map<String, dynamic> app) {
    final name = (app['name'] ?? 'MiniApp').toString();
    final category = (app['category'] ?? 'Enterprise Service').toString();
    final desc = (app['shortDescription'] ?? app['fullDescription'] ?? '').toString();
    final permissionsRaw = app['permissions'];
    final List<String> perms = [];
    if (permissionsRaw is List) {
      for (final p in permissionsRaw) {
        if (p is String) {
          perms.add(p.toLowerCase());
        } else if (p is Map) {
          perms.add((p['type'] ?? p['name'] ?? '').toString().toLowerCase());
        }
      }
    }

    final lower = '$name $category $desc ${perms.join(' ')}'.toLowerCase();

    // 1. Tax & Revenue Domain
    if (lower.contains('tax') || lower.contains('revenue') || lower.contains('invoice')) {
      return [
        {
          'title': '1. Taxpayer ID & Invoice Ingestion',
          'subtitle': 'Verify Cambodian TIN identity and pull e-invoice record',
          'icon': Icons.receipt_long_outlined,
          'action': 'Verify Tax Invoice',
          'p0': 'Extracting cryptographic TIN and electronic tax invoice...',
          'r0': 'TIN verified: KHM-TAX-98214-B. Invoice total: \$145.00 KHR eq.',
        },
        {
          'title': '2. GDT Authority Single Sign-On',
          'subtitle': 'National single sign-on authentication with revenue portal',
          'icon': Icons.account_balance_outlined,
          'action': 'Authorize Tax Payment',
          'p1': 'Authenticating with General Department of Taxation (GDT)...',
          'r1': 'GDT clearance verified. Digital tax token created.',
        },
        {
          'title': '3. Official Tax Receipt Issuance',
          'subtitle': 'Issue tamper-proof e-tax compliance certificate to session',
          'icon': Icons.verified_outlined,
          'action': 'Issue Tax Receipt',
          'p2': 'Generating official e-tax compliance certificate...',
          'r2': 'Tax compliance certificate generated and verified.',
          'prefix': 'GDT-TAX',
        },
      ];
    }

    // 2. Trust & Financial Regulation Domain
    if (lower.contains('trust') || lower.contains('regulator') || lower.contains('fsa') || lower.contains('audit')) {
      return [
        {
          'title': '1. Financial License Registry Query',
          'subtitle': 'Query Non-Bank Financial Services Authority ledger',
          'icon': Icons.security_outlined,
          'action': 'Verify Trust License',
          'p0': 'Checking trust license against FSA regulatory database...',
          'r0': 'License FSA-TR-2026-089 active. Compliance tier: Grade A.',
        },
        {
          'title': '2. Reserve Asset Attestation',
          'subtitle': 'Audit multi-institution cryptographic reserve balance',
          'icon': Icons.account_balance_wallet_outlined,
          'action': 'Audit Asset Proof',
          'p1': 'Auditing fiduciary reserve accounts & escrow vault balances...',
          'r1': 'Escrow reserves verified at 100% solvency ratio.',
        },
        {
          'title': '3. Regulatory Attestation Seal',
          'subtitle': 'Issue verifiable FSA digital compliance stamp to container',
          'icon': Icons.verified_user_outlined,
          'action': 'Issue Compliance Seal',
          'p2': 'Signing cryptographic compliance token via FSA root key...',
          'r2': 'Regulatory compliance attestation stamped successfully.',
          'prefix': 'FSA-REG-TRUST',
        },
      ];
    }

    // 3. Banking & Payment Domain
    if (lower.contains('bank') || lower.contains('payment') || lower.contains('wallet') || lower.contains('khqr')) {
      return [
        {
          'title': '1. KHQR Merchant Inquiry',
          'subtitle': 'Parse Bakong KHQR payload and fetch recipient identity',
          'icon': Icons.qr_code_scanner_outlined,
          'action': 'Scan & Verify KHQR',
          'p0': 'Decoding KHQR payload and verifying Bakong merchant key...',
          'r0': 'Recipient: ACLEDA Bank Merchant (ID: BAKONG-KHQR-9901).',
        },
        {
          'title': '2. Multi-Factor Transaction Approval',
          'subtitle': 'Hardware-backed biometric authorization for fund transfer',
          'icon': Icons.fingerprint_outlined,
          'action': 'Authorize Payment',
          'p1': 'Validating session credentials and biometric payment signature...',
          'r1': 'Payment authorization signature confirmed.',
        },
        {
          'title': '3. Settlement Proof Generation',
          'subtitle': 'Generate cryptographic settlement receipt for SuperApp',
          'icon': Icons.receipt_outlined,
          'action': 'Generate Receipt',
          'p2': 'Dispatched settlement instruction to NBC Bakong network...',
          'r2': 'Transaction settled. Official receipt token issued.',
          'prefix': 'BAKONG-SETTLE',
        },
      ];
    }

    // 4. Transit & Metro Transport Domain
    if (lower.contains('transit') || lower.contains('transport') || lower.contains('metro') || lower.contains('bus')) {
      return [
        {
          'title': '1. Route & Station Fare Estimation',
          'subtitle': 'Calculate commuter fare across metropolitan rail network',
          'icon': Icons.directions_transit_filled_rounded,
          'action': 'Calculate Transit Fare',
          'p0': 'Calculating optimal transit line route & transfer fares...',
          'r0': 'Route confirmed: Central Station -> Diamond Island. Fare: \$1.25.',
        },
        {
          'title': '2. Turnstile Access QR Generation',
          'subtitle': 'Issue NFC / QR dynamic turnstile gate pass',
          'icon': Icons.qr_code_2_rounded,
          'action': 'Generate Metro Pass QR',
          'p1': 'Signing transit turnstile access token via NFC bridge...',
          'r1': 'Turnstile access token ready. Valid for 60 minutes.',
        },
        {
          'title': '3. Journey Attestation Proof',
          'subtitle': 'Synchronize tap-in receipt with SuperApp mobility wallet',
          'icon': Icons.confirmation_number_outlined,
          'action': 'Confirm Journey',
          'p2': 'Dispatched journey attestation to municipal transit ledger...',
          'r2': 'Turnstile gate opened. Commuter pass active.',
          'prefix': 'METRO-PASS',
        },
      ];
    }

    // 5. KYC & Identity Verification Domain
    if (lower.contains('kyc') || lower.contains('identity') || lower.contains('ocr') || lower.contains('id scan')) {
      return [
        {
          'title': '1. National ID OCR Scan',
          'subtitle': 'Capture document and extract verified demographic data',
          'icon': Icons.document_scanner_outlined,
          'action': 'Simulate Document Scan',
          'p0': 'Scanning Cambodian National ID Document (OCR extraction)...',
          'r0': 'ID verified: [KHM] KHORN MOLIKA (ID: 010928374). Confidence: 99.4%',
        },
        {
          'title': '2. Face Liveness & Biometric Match',
          'subtitle': '3D facial recognition against registered database',
          'icon': Icons.face_retouching_natural_outlined,
          'action': 'Simulate Face Liveness Match',
          'p1': 'Performing 3D facial biometrics & passive liveness check...',
          'r1': 'Biometric match successful. Liveness score: 0.998. Ready for token issuance.',
        },
        {
          'title': '3. Cryptographic Proof Issuance',
          'subtitle': 'Generate verifiable digital KYC token for SuperApp session',
          'icon': Icons.shield_outlined,
          'action': 'Issue Digital KYC Credential',
          'p2': 'Signing cryptographic proof via CamDigiKey / FSA Trust Authority...',
          'r2': 'Digital identity credential successfully issued to SuperApp session.',
          'prefix': 'FSA-KYC-AUTH',
        },
      ];
    }

    // 6. DYNAMIC CAPABILITY BUILDER: Built from the app's declared permissions & metadata!
    final hasCamera = perms.any((p) => p.contains('cam') || p.contains('photo') || p.contains('image'));
    final hasLocation = perms.any((p) => p.contains('loc') || p.contains('geo'));
    final hasBiometrics = perms.any((p) => p.contains('bio') || p.contains('auth'));

    final step1 = hasCamera
        ? {
            'title': '1. Optical Capture & Feed Verification',
            'subtitle': 'Initialize host camera sensor and capture validated input',
            'icon': Icons.camera_alt_outlined,
            'action': 'Trigger Camera Feed',
            'p0': 'Requesting hardware camera access from host container...',
            'r0': 'Camera capture validated: Optical stream verified.',
          }
        : {
            'title': '1. Sandbox Security & Manifest Attestation',
            'subtitle': 'Attest $name isolated runtime & security permissions',
            'icon': Icons.verified_user_outlined,
            'action': 'Initialize Sandbox',
            'p0': 'Establishing secure isolated container channel for $name...',
            'r0': 'Sandbox initialized. EAL4+ enclave container validated.',
          };

    final step2 = hasLocation
        ? {
            'title': '2. High-Precision Geolocation Fix',
            'subtitle': 'Query hardware GPS coordinates & apply geofence policy',
            'icon': Icons.location_on_outlined,
            'action': 'Acquire Location Fix',
            'p1': 'Acquiring high-precision GPS coordinates from host sensor...',
            'r1': 'Location confirmed: Phnom Penh (11.5564° N, 104.9282° E).',
          }
        : hasBiometrics
            ? {
                'title': '2. Hardware Biometric Authentication',
                'subtitle': 'Secure Enclave 3D facial / fingerprint biometric match',
                'icon': Icons.fingerprint_outlined,
                'action': 'Authenticate Biometrics',
                'p1': 'Presenting hardware biometric prompt to active user...',
                'r1': 'Biometric verification passed. Liveness score: 0.998.',
              }
            : {
                'title': '2. Runtime Operation: $category',
                'subtitle': desc.isNotEmpty ? desc : 'Execute vendor application capability flow',
                'icon': Icons.tune_rounded,
                'action': 'Execute Capability Flow',
                'p1': 'Executing $name runtime workflows in isolated sandbox...',
                'r1': 'Vendor operation completed successfully without anomalies.',
              };

    final prefixClean = name.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
    final prefix = prefixClean.length > 2
        ? prefixClean.substring(0, prefixClean.length < 8 ? prefixClean.length : 8)
        : 'APP';

    final step3 = {
      'title': '3. Verifiable Cryptographic Attestation',
      'subtitle': 'Dispatch signed result token back to SuperApp session',
      'icon': Icons.shield_outlined,
      'action': 'Generate Attestation Proof',
      'p2': 'Generating verifiable cryptographic proof token for SuperApp...',
      'r2': 'Attestation dispatch confirmed. Session state synchronized.',
      'prefix': '$prefix-AUTH',
    };

    return [step1, step2, step3];
  }
}
