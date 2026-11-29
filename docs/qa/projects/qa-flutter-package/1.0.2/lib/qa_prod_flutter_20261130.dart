import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

/// QA fixture entry widget (1.0.2). New in this version: reads the location,
/// so the scan detects the Location capability and the version needs review.
class QaProdEntry extends StatefulWidget {
  const QaProdEntry({super.key});

  @override
  State<QaProdEntry> createState() => _QaProdEntryState();
}

class _QaProdEntryState extends State<QaProdEntry> {
  String _where = 'Location not read yet';

  Future<void> _readLocation() async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        setState(() => _where = 'Location permission denied');
        return;
      }
      final position = await Geolocator.getCurrentPosition();
      setState(() => _where =
          '${position.latitude.toStringAsFixed(4)}, ${position.longitude.toStringAsFixed(4)}');
    } catch (e) {
      setState(() => _where = 'Location failed: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('QA prod fixture 1.0.2'),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _readLocation,
              child: const Text('Read my location'),
            ),
            const SizedBox(height: 8),
            Text(_where),
          ],
        ),
      ),
    );
  }
}

typedef MiniAppEntry = QaProdEntry;
