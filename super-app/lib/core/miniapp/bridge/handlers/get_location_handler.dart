import 'dart:async';

import 'package:geolocator/geolocator.dart';

import '../capability_bridge.dart';

/// `get_location`: the device's current position.
///
/// Params: `{ accuracy?: 'high' | 'balanced' | 'low', timeoutMs?: number }`.
/// Returns `{ latitude, longitude, accuracy, altitude, timestamp }`.
class GetLocationHandler extends CapabilityHandler {
  @override
  String get key => 'get_location';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw const BridgeException(BridgeErrorCode.unavailable, 'Location services are turned off on this device.');
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
      throw const BridgeException(BridgeErrorCode.permissionDenied, 'Location permission was not granted.');
    }

    final accuracy = switch (params['accuracy']) {
      'low' => LocationAccuracy.low,
      'balanced' => LocationAccuracy.medium,
      _ => LocationAccuracy.high,
    };
    final timeoutMs = params['timeoutMs'] is num ? (params['timeoutMs'] as num).toInt().clamp(1000, 60000) : 15000;

    try {
      final p = await Geolocator.getCurrentPosition(
        locationSettings: LocationSettings(accuracy: accuracy, timeLimit: Duration(milliseconds: timeoutMs)),
      );
      return {
        'latitude': p.latitude,
        'longitude': p.longitude,
        'accuracy': p.accuracy,
        'altitude': p.altitude,
        'timestamp': p.timestamp.toUtc().toIso8601String(),
      };
    } on TimeoutException {
      throw const BridgeException(BridgeErrorCode.unavailable, 'The location could not be found in time.');
    }
  }
}
