# fsa-superapp-miniapp-native-sdk

The contract a **Native SDK** mini app implements so the FSA Super App can open it.
Android ships as an `.aar`, iOS as an `.xcframework`.

## How the Super App opens your SDK

The Super App has one **universal native launcher** (Android `MainActivity`, iOS
`AppDelegate`). When your mini app is approved, the next Super App build includes your
library, and the launcher finds your entry class **by name** (the names you entered in
the Backoffice, also detected from your uploaded file). On the main thread it runs:

```kotlin
// Android
SpaBookingSdk.initialize(userId, jwtToken)
SpaBookingSdk.present(activity) { /* your screen closed */ }
```

```swift
// iOS
SpaBookingSDK.initialize(userId: userId, jwtToken: jwtToken)
SpaBookingSDK.present(from: presenter) { /* your screen was dismissed */ }
```

So your entry point must be a Kotlin **object** implementing `FSAMiniAppNativeEntry`
(Android), or a **class that subclasses `NSObject`** and conforms to
`FSAMiniAppNativeProtocol` (iOS), with exactly these signatures. Anything else cannot
be found by name, and the Super App shows "not available". Call the close callback **once**, when
your screen goes away, not when it appears.

`jwtToken` is the signed-in user's Super App token. Send it only to your own server
and verify it there against the Super App JWKS (`https://<super app host>/api/auth/jwks`)
before trusting the user id.

## Android

### 1. Depend on the contract, without bundling it

The Super App provides the contract at runtime, so use `compileOnly`:

```kotlin
// build.gradle.kts of your SDK
dependencies {
    compileOnly("com.fsasuperapp:miniapp-native-sdk:1.0.0")
}
```

Resolve it from the Super App Nexus Maven repository, or build it locally from this
folder with `./gradlew publishToMavenLocal` and add `mavenLocal()` to your repositories.

### 2. Implement `FSAMiniAppNativeEntry` on an object

```kotlin
package com.merchant.miniapp

import android.app.Activity
import android.content.Intent
import com.fsasuperapp.miniapp.native_sdk.FSAMiniAppNativeEntry

object MerchantSdk : FSAMiniAppNativeEntry {
    private var onClose: (() -> Unit)? = null
    internal var userId: String? = null

    override fun initialize(userId: String, jwtToken: String) {
        this.userId = userId
    }

    override fun present(activity: Activity, onClose: () -> Unit) {
        this.onClose = onClose
        activity.startActivity(Intent(activity, MerchantActivity::class.java))
    }

    // Call from MerchantActivity.onDestroy() when isFinishing is true
    internal fun finished() {
        onClose?.invoke()
        onClose = null
    }
}
```

Declare your activities with `android:exported="false"`: only your SDK starts them.

### 3. Build and register

```bash
./gradlew assembleRelease   # build/outputs/aar/<name>-release.aar
```

In the Backoffice, choose Register MiniApp, then Native SDK:
- **Android package:** the package of your object, for example `com.merchant.miniapp`
- **Object name:** for example `MerchantSdk`
- **Maven group, artifact, version:** for example `com.merchant`, `merchant-sdk`, `1.0.0`
- **Upload** the `.aar`

The platform publishes it to Nexus when the mini app is approved.

A complete example is `superapp-miniapps/ma_nativesdk_spa/android`.

## iOS

Conform a public **class that subclasses `NSObject`** to `FSAMiniAppNativeProtocol`. The
protocol is `@objc`, so the Super App can find your class by name at run time; a struct or
enum cannot do that.

```swift
import UIKit
import FSASuperAppMiniAppNativeSDK

public final class MerchantSDK: NSObject, FSAMiniAppNativeProtocol {
    private static var userId: String?

    public static func initialize(userId: String, jwtToken: String) {
        self.userId = userId
    }

    public static func present(from presenter: UIViewController, completion: @escaping () -> Void) {
        let vc = MerchantRootViewController(onDismiss: completion) // call completion once, on dismiss
        vc.modalPresentationStyle = .fullScreen
        presenter.present(vc, animated: true)
    }
}
```

Build an `.xcframework` with **library evolution on** (`BUILD_LIBRARY_FOR_DISTRIBUTION = YES`,
so it contains a `.swiftinterface` the Backoffice reads to detect your class), zip it, and upload
it in the Backoffice with the module and type names (for example module `MerchantKit`, type
`MerchantSDK`). The Super App looks the class up as `MerchantKit.MerchantSDK`.

## Building this package

```bash
cd android
./gradlew assembleRelease publishToMavenLocal                 # local
./gradlew publish -PnexusUrl=<maven repo> -PnexusUser=<user> -PnexusPassword=<password>
```

Keep `android/src/main/kotlin/.../FSAMiniAppNativeEntry.kt` identical to the copy the
Super App ships in `super-app/android/app/src/main/kotlin/com/fsasuperapp/miniapp/native_sdk/`.
