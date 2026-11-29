# QA test files

Files for the Tester Guide ([`../TESTER_GUIDE.md`](../TESTER_GUIDE.md)). All are throwaway fixtures: delete any mini app you register with them when testing is done. Their source is in [`../projects/`](../projects/).

| File | Method | Use | Expected |
| --- | --- | --- | --- |
| `qa_prod_flutter_20261130-1.0.0.zip` | Flutter Package (archive) | First version. Package `qa_prod_flutter_20261130`, entry point `QaProdEntry` | Scan passes |
| `qa_prod_flutter_20261130-1.0.1.zip` | Flutter Package (archive) | New version, same capabilities | Scan passes |
| `qa_prod_flutter_20261130-1.0.2.zip` | Flutter Package (archive) | New version that adds Location (`geolocator`) | Scan passes; Location detected |
| `qa_prod_flutter_20261130-secret-1.0.0.zip` | Flutter Package (archive) | Contains a fake AWS-style key | Should fail the scan (known gap: currently passes) |
| `qa_prod_flutter_20261130_sec2-1.0.0.zip` | Flutter Package (archive) | Contains a fake private key block | Scan fails (secret found) |
| `qa-nopubspec.zip` | Flutter Package (archive) | No `pubspec.yaml` | Continue stays blocked |
| `qa-native-sdk-1.0.0.aar` | Native SDK (Android) | First version. Package `com.fsa.qa.nativesdk`, bridge class `QaNativeSdk` | Scan passes; screen shows "Version 1.0.0" |
| `qa-native-sdk-1.0.1.aar` | Native SDK (Android) | New version | Screen shows "Version 1.0.1" |

The keys inside the two secret fixtures are fake (random bytes) and exist only to exercise the secret scanner.
