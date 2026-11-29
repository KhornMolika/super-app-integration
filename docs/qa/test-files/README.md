# QA test files

Files for the Tester Guide (see the "Test data for each integration method" section).
All are throwaway fixtures: delete any mini app you register with them when testing is done.

| File | Method | Use | Expected |
| --- | --- | --- | --- |
| `qa_prod_flutter_20261130-1.0.0.zip` | Flutter Package (archive) | First version. Package `qa_prod_flutter_20261130`, entry point `QaProdEntry` | Scan passes |
| `qa_prod_flutter_20261130-1.0.1.zip` | Flutter Package (archive) | Update / new version and rollback tests | Scan passes |
| `qa_prod_flutter_20261130-secret-1.0.0.zip` | Flutter Package (archive) | Contains a fake AWS-style key | Should fail the scan (known gap: currently passes) |
| `qa_prod_flutter_20261130_sec2-1.0.0.zip` | Flutter Package (archive) | Contains a fake private key block | Scan fails (secret found) |
| `qa-nopubspec.zip` | Flutter Package (archive) | No `pubspec.yaml` | Continue stays blocked |
| `spa-booking-sdk-release.aar` | Native SDK (Android) | Lotus Spa sample SDK, class `SpaBookingSdk`, package `com.fintech.vendor.spa` | Scan passes |

The keys inside the two secret fixtures are fake (random bytes) and exist only to exercise the secret scanner.
