import Foundation
import UIKit

/**
 * The contract every iOS Native SDK mini app conforms to.
 *
 * The Super App opens your mini app through one universal launcher: it finds
 * your class by name at run time (Objective-C runtime) and calls the two
 * methods below. For that to work your entry type must be a **class that
 * subclasses NSObject** (a struct or enum cannot be found by name):
 *
 *     public final class SpaBookingSDK: NSObject, FSAMiniAppNativeProtocol {
 *         public static func initialize(userId: String, jwtToken: String) { ... }
 *         public static func present(from presenter: UIViewController,
 *                                    completion: @escaping () -> Void) { ... }
 *     }
 *
 * In the Backoffice, the module name is your framework's module and the type
 * name is this class (`SpaBookingSDK`). The Super App looks it up as
 * "<module>.<type>".
 *
 * Both methods run on the main thread. Call `completion` exactly once, when
 * your screen is dismissed, so the Super App knows the mini app is closed.
 */
@objc public protocol FSAMiniAppNativeProtocol: NSObjectProtocol {
    /**
     * Called right before `present`, each time the user opens the mini app.
     * Objective-C selector: `initializeWithUserId:jwtToken:`.
     *
     * - Parameters:
     *   - userId: the signed-in Super App user's id
     *   - jwtToken: a short-lived token for this mini app; verify it on your
     *     server against the Super App JWKS (`/api/auth/jwks`) before trusting it
     */
    @objc static func initialize(userId: String, jwtToken: String)

    /**
     * Shows the mini app, usually by presenting your own view controller.
     * Objective-C selector: `presentFrom:completion:`.
     *
     * - Parameters:
     *   - presenter: the Super App view controller to present from
     *   - completion: call once when the mini app is dismissed
     */
    @objc static func present(from presenter: UIViewController, completion: @escaping () -> Void)
}
