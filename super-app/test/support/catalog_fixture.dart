import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

import 'fake_adapter.dart';

/// `GET /mobile/mini-apps` answering with [apps] as its one page.
FakeReply catalogReply(List<MiniAppSummary> apps) => FakeReply(200, {
      'items': [for (final a in apps) a.toJson()],
      'total': apps.length,
      'limit': 50,
      'offset': 0,
    });

/// `GET /mobile/regulators` answering with [keys] (named `Org <key>`).
FakeReply regulatorsReply(List<String> keys) => FakeReply(200, {
      'items': [
        for (final k in keys) {'key': k.toUpperCase(), 'name': 'Org $k'},
      ],
    });
