// Capability handlers the Super App bridge registers.
//
// The Backoffice capability generator adds lines between the markers when a
// capability is approved (the import, and the handler in the list), so edit
// outside the markers only. Handler logic lives in handlers/.

import 'capability_bridge.dart';
// GENERATED CAPABILITY HANDLER IMPORTS — DO NOT EDIT BY HAND
import 'handlers/biometric_auth_handler.dart';
import 'handlers/get_location_handler.dart';
import 'handlers/image_handlers.dart';
import 'handlers/nfc_handler.dart';
import 'handlers/scan_qr_code_handler.dart';
import 'handlers/secure_storage_handler.dart';
// END GENERATED CAPABILITY HANDLER IMPORTS

/// Every capability this Super App build can perform for mini apps.
List<CapabilityHandler> generatedCapabilityHandlers() => [
      // GENERATED CAPABILITY HANDLERS — DO NOT EDIT BY HAND
      BiometricAuthHandler(),
      GetLocationHandler(),
      NfcHandler(),
      PhotoLibraryHandler(),
      ScanQrCodeHandler(),
      SecureStorageHandler(),
      TakePhotoHandler(),
      // END GENERATED CAPABILITY HANDLERS
    ];
