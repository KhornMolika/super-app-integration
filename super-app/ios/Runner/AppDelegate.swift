import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  /// Vendor SDK screens currently being presented (guards against double presentation).
  private var inFlight = Set<String>()

  /// Universal native launcher: one channel for every Native SDK mini app (same as Android).
  private static let nativeLauncherChannel = "com.example.mobile_super_app/native_launcher"
  /// Objective-C selectors of FSAMiniAppNativeProtocol (an @objc protocol).
  private static let initializeSelector = NSSelectorFromString("initializeWithUserId:jwtToken:")
  private static let presentSelector = NSSelectorFromString("presentFrom:completion:")

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let messenger = engineBridge.applicationRegistrar.messenger()
    // The build adds each approved SDK pod (native_sdks.json, see the Podfile);
    // this finds the vendor's entry class by name and calls the FSA contract.
    let channel = FlutterMethodChannel(name: AppDelegate.nativeLauncherChannel, binaryMessenger: messenger)
    channel.setMethodCallHandler { [weak self] call, result in
      self?.handleNativeLaunch(call, result: result)
    }
  }

  private func handleNativeLaunch(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    guard call.method == "present" else {
      result(FlutterMethodNotImplemented)
      return
    }
    guard let args = call.arguments as? [String: Any],
          let appId = args["appId"] as? String, !appId.isEmpty,
          let className = args["className"] as? String, !className.isEmpty,
          let userId = args["userId"] as? String, !userId.isEmpty,
          let jwtToken = args["jwtToken"] as? String, !jwtToken.isEmpty else {
      result(["status": "error", "error": "missing identity"])
      return
    }
    // "<module>.<type>": the name Swift registers a class under in the Objective-C runtime
    guard let entry = NSClassFromString(className) as? NSObject.Type else {
      // The SDK pod is not in this build (not approved yet, or archived)
      result(["status": "unavailable"])
      return
    }
    // Only classes that implement the contract can be opened
    guard entry.responds(to: AppDelegate.initializeSelector),
          entry.responds(to: AppDelegate.presentSelector) else {
      result(["status": "error", "error": "\(className) does not implement FSAMiniAppNativeProtocol"])
      return
    }
    guard !inFlight.contains(appId) else {
      result(["status": "error", "error": "already in progress"])
      return
    }
    guard let presenter = topPresenter() else {
      result(["status": "error", "error": "no presenter"])
      return
    }
    inFlight.insert(appId)

    typealias InitializeFn = @convention(c) (AnyObject, Selector, NSString, NSString) -> Void
    typealias PresentFn = @convention(c) (AnyObject, Selector, UIViewController, @escaping @convention(block) () -> Void) -> Void

    let initialize = unsafeBitCast(entry.method(for: AppDelegate.initializeSelector), to: InitializeFn.self)
    initialize(entry, AppDelegate.initializeSelector, userId as NSString, jwtToken as NSString)

    let present = unsafeBitCast(entry.method(for: AppDelegate.presentSelector), to: PresentFn.self)
    var replied = false // Flutter allows one reply; a vendor may call completion twice
    present(entry, AppDelegate.presentSelector, presenter) { [weak self] in
      guard !replied else { return }
      replied = true
      self?.inFlight.remove(appId)
      result(["status": "completed"])
    }
  }

  /// Top-most view controller from which vendor SDK screens are presented.
  func topPresenter() -> UIViewController? {
    var top: UIViewController? = window?.rootViewController
    if top == nil {
      let windows = UIApplication.shared.windows
      top = (windows.first(where: { $0.isKeyWindow }) ?? windows.first)?.rootViewController
    }
    while let presented = top?.presentedViewController {
      top = presented
    }
    return top
  }
}
