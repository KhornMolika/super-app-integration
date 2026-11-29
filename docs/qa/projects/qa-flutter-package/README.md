# QA Flutter package

Source of the three QA package versions. Prebuilt archives are in [`../../test-files/`](../../test-files/).

| Folder | Archive | What changes |
| --- | --- | --- |
| `1.0.0/` | `qa_prod_flutter_20261130-1.0.0.zip` | First version; screen says "QA prod fixture 1.0.0" |
| `1.0.1/` | `qa_prod_flutter_20261130-1.0.1.zip` | Same capabilities; screen says 1.0.1 |
| `1.0.2/` | `qa_prod_flutter_20261130-1.0.2.zip` | Adds `geolocator`: the scan detects Location, and the screen has a Read my location button |

Package name `qa_prod_flutter_20261130`, entry point `QaProdEntry`.

To make another version, copy a folder, raise `version:` in `pubspec.yaml`, change the text in `lib/qa_prod_flutter_20261130.dart`, and zip the folder's contents (not the folder itself).
