import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        // With the keyboard up the WebView (CAPBridgeViewController's root
        // view) shrinks above it (Keyboard resize "native") and the window
        // shows in the gap by the keyboard's rounded corners: black by default
        // (walk 5). The app's own page colour in both appearances.
        window?.backgroundColor = .systemGroupedBackground
        window?.rootViewController = DifAiBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// Keeps the launch logo on screen until the app has drawn its first screen,
/// instead of the blank white WebView that showed between the launch screen
/// and the app's own launch animation (owner 2026-12-27: the animation should
/// open the app on iPhone as on Android). "Drawn" = index.html's boot loader
/// has been replaced by the app and two frames have been painted since.
/// The page reporting "loaded" is not enough: on a slow phone WebKit paints
/// nothing for seconds after that. Removed after at most 10 s whatever happens.
class DifAiBridgeViewController: CAPBridgeViewController {
    private var cover: UIView?
    private var polling = false
    private let started = Date()

    private static let readyCheck = """
        const root = document.getElementById('root');
        if (!root || !root.firstElementChild || document.getElementById('boot-loader')) return false;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return true;
        """

    override func viewDidLoad() {
        super.viewDidLoad()
        // Swipe in from the left edge to go back, as in every iPhone app
        // (owner 2026-12-29 "iOS friendly"). The app's screens are history
        // entries (react-router pushState), so WebKit's own back gesture walks
        // them with its native slide. The web side drew its own drawer swipe
        // from that edge; it is off in the iPhone app (components/shell/EdgeSwipe).
        webView?.allowsBackForwardNavigationGestures = true
        let cover = UIView(frame: view.bounds)
        cover.backgroundColor = .white
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        let logo = UIImageView(image: UIImage(named: "Splash"))
        logo.contentMode = .scaleAspectFill
        logo.frame = cover.bounds
        logo.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.addSubview(logo)
        view.addSubview(cover)
        self.cover = cover
        poll()
    }

    private func poll() {
        guard cover != nil else { return }
        if Date().timeIntervalSince(started) > 10 { removeCover(); return }
        guard let webView = webView, !polling else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.poll() }
            return
        }
        polling = true
        webView.callAsyncJavaScript(Self.readyCheck, arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self = self else { return }
            self.polling = false
            if case .success(let value) = result, (value as? Bool) == true {
                self.removeCover()
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.poll() }
            }
        }
    }

    private func removeCover() {
        guard let cover = cover else { return }
        self.cover = nil
        UIView.animate(withDuration: 0.25, animations: { cover.alpha = 0 }, completion: { _ in cover.removeFromSuperview() })
    }
}
