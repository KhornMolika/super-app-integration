import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart' as sdk;
import 'package:mobile_super_app/core/miniapp/bridge/capability_bridge.dart';
import 'package:mobile_super_app/core/miniapp/bridge/capability_handlers.generated.dart';

/// The Mini App Contract (packages/contract/capabilities.json) and the Super
/// App must agree: every capability in the contract has a handler here, every
/// handler is in the contract, and the error codes are the same.
void main() {
  final contract = jsonDecode(File('packages/contract/capabilities.json').readAsStringSync()) as Map;
  final contractKeys = {for (final c in contract['capabilities'] as List) (c as Map)['key'] as String};

  test('every handler is in the contract, and every contract capability has a handler', () {
    final handlerKeys = generatedCapabilityHandlers().where((h) => h.implemented).map((h) => h.key).toSet();
    expect(handlerKeys.difference(contractKeys), isEmpty,
        reason: 'Handlers missing from packages/contract/capabilities.json');
    expect(contractKeys.difference(handlerKeys), isEmpty,
        reason: 'Contract capabilities with no handler in lib/core/miniapp/bridge/handlers/');
  });

  test('the generated SDK types are from this contract', () {
    expect(sdk.CapabilityKeys.all.toSet(), contractKeys,
        reason: 'Run: node packages/contract/generate.mjs');
    expect(sdk.contractVersion, contract['version']);
  });

  test('the Super App error codes are the contract error codes', () {
    final codes = {for (final e in contract['errorCodes'] as List) (e as Map)['code'] as String};
    expect(
      {
        BridgeErrorCode.unsupported,
        BridgeErrorCode.notApproved,
        BridgeErrorCode.permissionDenied,
        BridgeErrorCode.cancelled,
        BridgeErrorCode.unavailable,
        BridgeErrorCode.invalidParams,
        BridgeErrorCode.error,
      },
      codes,
    );
  });
}
