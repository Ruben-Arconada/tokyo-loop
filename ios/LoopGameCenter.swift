#if JAPAN_LOOP_GAME_CENTER
import GameKit
import UIKit
import WebKit

/// Opt-in only. The regular simulator and JL Háptica have no Game Center
/// capability. There is no login, account lookup or upload at launch.
@MainActor
final class LoopGameCenter: NSObject, WKScriptMessageHandlerWithReply {
    private static let awards = ["service3", "service5", "service10", "collector", "perfect"]
    private let ids: [String: String]
    private var ticket: UUID?
    private var reply: (@MainActor @Sendable (Any?, String?) -> Void)?

    static func install(in configuration: WKWebViewConfiguration) {
        #if !targetEnvironment(simulator)
        guard let config = Bundle.main.object(forInfoDictionaryKey: "JapanLoopGameCenter") as? [String: String],
              let bundleID = Bundle.main.bundleIdentifier,
              bundleID != "local.japanloop.ride", config["bundleID"] == bundleID else { return }
        let components = (awards + ["precision"]).compactMap { config[$0] }
        guard Set(components).count == awards.count + 1,
              components.allSatisfy({ !$0.isEmpty && !$0.hasPrefix("example.") && !$0.contains("$") }) else { return }
        configuration.userContentController.addScriptMessageHandler(
            LoopGameCenter(config), contentWorld: .page, name: "japanLoopGameCenter"
        )
        #endif
    }

    private init(_ ids: [String: String]) {
        self.ids = ids
    }

    /// The page cannot supply a player, arbitrary GameKit IDs or progress
    /// percentages. A nil mark means the player only earned achievements.
    private struct Result {
        let awards: [String]
        let cm: Int?
    }

    private func result(_ body: [String: Any]) -> Result? {
        guard let keys = body["awards"] as? [String],
              keys.count <= Self.awards.count,
              keys == Self.awards.filter({ keys.contains($0) }),
              !keys.contains("perfect") || keys.contains("collector"),
              !keys.contains("service10") || keys.contains("service5"),
              !keys.contains("service5") || keys.contains("service3") else { return nil }
        var mark: Int?
        if let value = body["cm"] {
            guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
                  let cm = Int(exactly: number.doubleValue), (0...7800).contains(cm) else { return nil }
            mark = cm
        }
        guard mark != nil || !keys.isEmpty else { return nil }
        return Result(awards: keys.compactMap { ids[$0] }, cm: mark)
    }

    private func finish(_ id: UUID, _ state: String? = nil) {
        guard ticket == id else { return }
        let complete = reply
        ticket = nil
        reply = nil
        complete?(state, state == nil ? "unavailable" : nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard ticket == nil, message.frameInfo.isMainFrame, message.frameInfo.request.url == LocalGame.entry,
              let web = message.webView, web.url == LocalGame.entry,
              web.window?.windowScene?.activationState == .foregroundActive,
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "unavailable")
            return
        }
        let results = result(body)
        guard action == "open" || (action == "share" && results != nil) else {
            replyHandler(nil, "invalid")
            return
        }
        let id = UUID()
        ticket = id
        reply = replyHandler
        let share = action == "share" ? results : nil
        // The user can always close the passport or retry a stalled request.
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 90_000_000_000)
            self?.finish(id)
        }
        if GKLocalPlayer.local.isAuthenticated {
            show(web, id, share, nil)
            return
        }
        // GameKit can call the handler repeatedly, even after an account
        // switch. Only an explicit, still pending request may present UI.
        GKLocalPlayer.local.authenticateHandler = { [weak self, weak web] view, error in
            Task { @MainActor in
                guard let self, self.ticket == id else { return }
                guard let web, error == nil else { return self.finish(id) }
                self.show(web, id, share, view)
            }
        }
    }

    private func show(_ web: WKWebView, _ id: UUID, _ result: Result?, _ login: UIViewController?) {
        Task { @MainActor in
            let active = try? await web.evaluateJavaScript("!!document.querySelector('.pp-game-center button:disabled')")
            guard ticket == id else { return }
            guard active as? Bool == true, web.url == LocalGame.entry,
                  web.window?.windowScene?.activationState == .foregroundActive,
                  let presenter = web.window?.rootViewController, presenter.presentedViewController == nil else {
                return finish(id, "cancelled")
            }
            if let login {
                presenter.present(login, animated: true)
                return
            }
            let player = GKLocalPlayer.local
            guard player.isAuthenticated else { return finish(id) }
            guard let result else {
                GKAccessPoint.shared.parentWindow = web.window
                GKAccessPoint.shared.trigger { [weak self] in
                    Task { @MainActor in self?.finish(id, "opened") }
                }
                return
            }

            // No silent migration of a device's local book to a new account.
            // Neither the alias nor the player ID is ever passed to JavaScript.
            let expected = player.gamePlayerID
            let copy: (String, String, String)
            switch Bundle.main.preferredLocalizations.first {
            case "es":
                copy = ("¿Compartir los logros y la mejor marca disponibles en este dispositivo con \(player.alias)?", "Compartir", "Cancelar")
            case "ja":
                copy = ("この端末の達成項目と自己ベストを \(player.alias) として送信しますか？", "送信", "キャンセル")
            default:
                copy = ("Share this device’s earned achievements and best available result as \(player.alias)?", "Share", "Cancel")
            }
            let alert = UIAlertController(title: "Game Center", message: copy.0, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: copy.2, style: .cancel) { [weak self] _ in self?.finish(id, "cancelled") })
            alert.addAction(UIAlertAction(title: copy.1, style: .default) { [weak self] _ in
                Task { @MainActor in await self?.send(result, to: expected, ticket: id) }
            })
            presenter.present(alert, animated: true)
        }
    }

    private func send(_ result: Result, to expected: String, ticket id: UUID) async {
        let player = GKLocalPlayer.local
        func valid() -> Bool {
            ticket == id && player.isAuthenticated && player.gamePlayerID == expected
        }
        guard valid() else { return finish(id) }
        do {
            if !result.awards.isEmpty {
                let completed = result.awards.map { key in
                    let achievement = GKAchievement(identifier: key, player: player)
                    achievement.percentComplete = 100
                    achievement.showsCompletionBanner = false
                    return achievement
                }
                try await GKAchievement.report(completed)
            }
            if let cm = result.cm, let board = ids["precision"] {
                guard valid() else { return finish(id) }
                try await GKLeaderboard.submitScore(cm, context: 0, player: player, leaderboardIDs: [board])
            }
            finish(id, valid() ? "shared" : nil)
        } catch {
            // GameKit only improves a highest achievement and a best-score
            // leaderboard. Retrying after a partial failure is idempotent.
            finish(id)
        }
    }
}
#endif
