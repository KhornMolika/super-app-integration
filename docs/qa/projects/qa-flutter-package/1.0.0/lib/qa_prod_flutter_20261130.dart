import 'package:flutter/material.dart';

/// QA fixture entry widget (1.0.0).
class QaProdEntry extends StatelessWidget {
  const QaProdEntry({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(child: Text('QA prod fixture 1.0.0')),
    );
  }
}

typedef MiniAppEntry = QaProdEntry;
