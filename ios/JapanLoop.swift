import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate, WKNavigationDelegate {
    var window: UIWindow?
    private var game: WKWebView?
    private let resources = LocalGame()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        let controller = UIViewController()
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(resources, forURLScheme: LocalGame.origin.scheme!)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        RideHaptics.install(in: config)
        #if JAPAN_LOOP_GAME_CENTER
        LoopGameCenter.install(in: config)
        #endif
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.isScrollEnabled = false
        controller.view = web
        window.rootViewController = controller
        self.window = window
        game = web
        window.makeKeyAndVisible()
        web.load(URLRequest(url: LocalGame.entry))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let allowed: Bool
        if webView == game {
            if url == LocalGame.privacy { showPrivacy() }
            allowed = url == LocalGame.entry
        } else {
            // Handle the local back link without reloading the paused game.
            if url == LocalGame.origin { window?.rootViewController?.dismiss(animated: true) }
            var destination = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
            destination?.fragment = nil // language links
            allowed = destination?.url == LocalGame.privacy
        }
        decisionHandler(allowed && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    private func showPrivacy() {
        let config = WKWebViewConfiguration() // No script bridge in this sheet.
        config.setURLSchemeHandler(resources, forURLScheme: LocalGame.origin.scheme!)
        let page = WKWebView(frame: .zero, configuration: config)
        page.navigationDelegate = self
        let sheet = UIViewController()
        sheet.view = page
        sheet.modalPresentationStyle = .pageSheet
        window?.rootViewController?.present(sheet, animated: true)
        page.load(URLRequest(url: LocalGame.privacy))
    }

    // Reuse the game's existing background audio and pause handlers. Coming
    // back repaints the pause menu and leaves the driver in control of resume.
    func sceneWillResignActive(_ scene: UIScene) {
        game?.evaluateJavaScript("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))")
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        game?.evaluateJavaScript("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
    }
}
