import CoreHaptics
import UIKit
import WebKit

/// One transient per axle or control. Never queue a strike for a later frame.
@MainActor
final class RideHaptics: NSObject, WKScriptMessageHandler {
    static func install(in configuration: WKWebViewConfiguration) {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
        configuration.userContentController.add(RideHaptics(), name: "japanLoopHaptics")
    }

    private enum Hit: String {
        case rail, notch, doors, emergency

        var sharpness: Float {
            switch self {
            case .rail: return 0.53
            case .notch: return 0.92
            case .doors: return 0.35
            case .emergency: return 0.73
            }
        }
    }

    private let rail = UIImpactFeedbackGenerator(style: .medium)
    private let notch = UIImpactFeedbackGenerator(style: .rigid)
    private let doors = UIImpactFeedbackGenerator(style: .medium)
    private let emergency = UIImpactFeedbackGenerator(style: .heavy)

    private enum State { case idle, starting, ready }
    private var state: State = .idle
    private var players: [Hit: [Int: CHHapticPatternPlayer]] = [:]
    private lazy var engine: CHHapticEngine? = {
        guard let engine = try? CHHapticEngine() else { return nil }
        engine.playsHapticsOnly = true
        engine.isAutoShutdownEnabled = true
        engine.stoppedHandler = { [weak self] _ in
            Task { @MainActor in self?.state = .idle }
        }
        engine.resetHandler = { [weak self] in
            Task { @MainActor in
                self?.players.removeAll()
                self?.state = .idle
            }
        }
        return engine
    }()

    // Warm up asynchronously on first use and after interruptions. UIKit
    // plays the current hit immediately while Core Haptics is starting.
    private func play(_ hit: Hit, intensity: Double) -> Bool {
        guard let engine else { return false }
        if state == .idle {
            state = .starting
            engine.start { [weak self] error in
                Task { @MainActor in
                    guard let self, self.state == .starting else { return }
                    self.state = error == nil ? .ready : .idle
                }
            }
        }
        guard state == .ready else { return false }
        do {
            // Reuse a small number of strengths. At cruising speed the two
            // wheelsets still land in different bands.
            let level = max(1, Int((intensity * 40).rounded()))
            let player: CHHapticPatternPlayer
            if let cached = players[hit]?[level] {
                player = cached
            } else {
                let event = CHHapticEvent(eventType: .hapticTransient, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(level) / 40),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: hit.sharpness),
                ], relativeTime: 0)
                let pattern = try CHHapticPattern(events: [event], parameters: [])
                player = try engine.makePlayer(with: pattern)
                players[hit, default: [:]][level] = player
            }
            try player.start(atTime: CHHapticTimeImmediate)
            return true
        } catch {
            players.removeAll()
            state = .idle
            return false
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == LocalGame.entry,
              message.webView?.url == LocalGame.entry,
              message.webView?.window?.windowScene?.activationState == .foregroundActive,
              let body = message.body as? [String: Any], let kind = body["kind"] as? String,
              let intensity = body["intensity"] as? Double, (0...1).contains(intensity) else { return }

        // There are no scheduled events to cancel on stop.
        guard let hit = Hit(rawValue: kind), intensity > 0 else { return }
        if play(hit, intensity: intensity) { return }
        switch hit {
        case .rail: rail.impactOccurred(intensity: intensity)
        case .notch: notch.impactOccurred(intensity: intensity)
        case .doors: doors.impactOccurred(intensity: intensity)
        case .emergency: emergency.impactOccurred(intensity: intensity)
        }
    }
}
