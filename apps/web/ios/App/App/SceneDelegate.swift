import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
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

/// Keeps the launch logo on screen until the page has loaded, instead of the
/// blank white WebView that showed between the launch screen and the app's
/// own launch animation (owner 2026-12-27: the animation should open the app
/// on iPhone as on Android). Removed after the first load, or after 8 s.
class DifAiBridgeViewController: CAPBridgeViewController {
    private var cover: UIView?
    private var loadingObserver: NSKeyValueObservation?
    private var sawLoading = false

    override func viewDidLoad() {
        super.viewDidLoad()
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

        loadingObserver = webView?.observe(\.isLoading, options: [.initial, .new]) { [weak self] webView, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if webView.isLoading {
                    self.sawLoading = true
                } else if self.sawLoading {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.removeCover() }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.removeCover() }
    }

    private func removeCover() {
        guard let cover = cover else { return }
        self.cover = nil
        loadingObserver?.invalidate()
        loadingObserver = nil
        UIView.animate(withDuration: 0.25, animations: { cover.alpha = 0 }, completion: { _ in cover.removeFromSuperview() })
    }
}
