import CoreHaptics
import UIKit
import WebKit

/// One transient impact per message. The train controls timing and priority.
@MainActor
final class RideHaptics: NSObject, WKScriptMessageHandler {
    static func install(in configuration: WKWebViewConfiguration) {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
        configuration.userContentController.add(RideHaptics(), name: "japanLoopHaptics")
    }

    private let rail = UIImpactFeedbackGenerator(style: .soft)
    private let notch = UIImpactFeedbackGenerator(style: .rigid)
    private let doors = UIImpactFeedbackGenerator(style: .medium)
    private let emergency = UIImpactFeedbackGenerator(style: .heavy)

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == LocalGame.entry,
              message.webView?.url == LocalGame.entry,
              message.webView?.window?.windowScene?.activationState == .foregroundActive,
              let body = message.body as? [String: Any], let kind = body["kind"] as? String,
              let intensity = body["intensity"] as? Double, (0...1).contains(intensity) else { return }

        // UIKit impacts are instantaneous. There is no player or queue to cancel.
        if kind == "stop" || intensity == 0 { return }
        switch kind {
        case "rail": rail.impactOccurred(intensity: 0.65 * intensity)
        case "notch": notch.impactOccurred(intensity: intensity)
        case "doors": doors.impactOccurred(intensity: intensity)
        case "emergency": emergency.impactOccurred(intensity: intensity)
        default: break
        }
    }
}
