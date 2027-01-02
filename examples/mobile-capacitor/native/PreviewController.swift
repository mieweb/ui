import Capacitor
import SwiftUI
import WebKit

// Each switch gets a new bridge, document and website data store at the normal
// Capacitor origin. No remote URL or filesystem path comes from the web app.
private final class BuildBridge: CAPBridgeViewController {
    var site: URL?
    var build: MobileBuild?

    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = InstanceDescriptor()
        if let site { descriptor.appLocation = site }
        return descriptor
    }

    // Capacitor installs its own content controller just before calling this hook.
    override func webView(with frame: CGRect, configuration config: WKWebViewConfiguration) -> WKWebView {
        config.websiteDataStore = .nonPersistent()
        let script = """
        document.documentElement.dataset.buildSha = '\(build?.sha ?? "bundled")';
        document.documentElement.dataset.buildPr = '\(build.map { String($0.pr) } ?? "bundled")';
        """
        config.userContentController.addUserScript(
            WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        )
        return super.webView(with: frame, configuration: config)
    }
}

// The picker and recovery controls must work even if a PR cannot render React.
public final class PreviewController: UIViewController {
    private let button = UIButton(type: .system)
    private let runtime = Bundle.main.object(forInfoDictionaryKey: "MobileRuntime") as? String ?? ""
    private lazy var store = BuildStore(
        feed: (Bundle.main.object(forInfoDictionaryKey: "MobileFeedURL") as? String).flatMap(URL.init(string:)),
        publicKey: Data(base64Encoded: Bundle.main.object(forInfoDictionaryKey: "MobilePublicKey") as? String ?? ""),
        runtime: runtime
    )
    private var active: BuildBridge?
    private var watchdog: Task<Void, Never>?
    private var lastBounds = CGRect.zero

    public override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        button.accessibilityIdentifier = "build-picker"
        button.tintColor = .label
        button.titleLabel?.font = .preferredFont(forTextStyle: .subheadline)
        button.titleLabel?.adjustsFontForContentSizeCategory = true
        button.titleLabel?.numberOfLines = 0
        button.titleLabel?.lineBreakMode = .byWordWrapping
        button.titleLabel?.textAlignment = .center
        button.setImage(UIImage(systemName: "chevron.up.chevron.down"), for: .normal)
        button.addTarget(self, action: #selector(openPicker), for: .touchUpInside)
        view.addSubview(button)
        NotificationCenter.default.addObserver(self, selector: #selector(contentSizeChanged(_:)),
                                               name: UIContentSizeCategory.didChangeNotification, object: nil)
        // Always cold-start with the bundled app. A crashed PR cannot start a loop.
        activate(nil, at: nil)
    }

    @objc private func contentSizeChanged(_ notification: Notification) {
        view.setNeedsLayout()
    }

    public override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let safe = view.safeAreaLayoutGuide.layoutFrame
        // UIButton's intrinsic height can underestimate a wrapped Dynamic Type title.
        let width = max(0, safe.width - (button.currentImage?.size.width ?? 0))
        let title = button.titleLabel?.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
        let height = max(44, ceil(title?.height ?? 0) + 8)
        let frame = CGRect(x: safe.minX, y: safe.minY, width: safe.width, height: height)
        guard view.bounds != lastBounds || button.frame != frame else { return }
        // A title or Dynamic Type change must preserve the bottom edge set
        // by Capacitor's Keyboard plugin while the keyboard is on screen.
        let bottom = view.bounds == lastBounds ? active?.view.frame.maxY : nil
        lastBounds = view.bounds
        button.frame = frame
        var content = contentFrame
        if let bottom { content.size.height = max(0, bottom - content.minY) }
        active?.view.frame = content
    }

    private var contentFrame: CGRect {
        view.bounds.inset(by: UIEdgeInsets(top: button.frame.maxY, left: 0, bottom: 0, right: 0))
    }

    @objc private func openPicker() {
        showPicker(search: "")
    }

    // A deep link only filters signed catalog entries. It cannot auto-install a build.
    public func preview(_ url: URL) {
        guard url.scheme == "mieui", url.host == "pr", let pr = Int(url.lastPathComponent), pr >= 0 else { return }
        showPicker(search: pr == 0 ? "main" : "#\(pr)")
    }

    private func showPicker(search: String) {
        guard presentedViewController == nil else { return }
        view.endEditing(true)
        let picker = BuildPicker(store: store, runtime: runtime, current: active?.build, select: { [weak self] build, url in
            self?.dismiss(animated: true) { self?.activate(build, at: url) }
        }, search: search)
        present(UIHostingController(rootView: picker), animated: true)
    }

    private func activate(_ build: MobileBuild?, at url: URL?) {
        watchdog?.cancel()
        active?.willMove(toParent: nil)
        active?.webView?.stopLoading()
        active?.view.removeFromSuperview()
        active?.removeFromParent()
        let bridge = BuildBridge()
        bridge.site = url
        bridge.build = build
        active = bridge
        addChild(bridge)
        bridge.view.frame = contentFrame
        view.insertSubview(bridge.view, belowSubview: button)
        bridge.didMove(toParent: self)
        let title = build?.revision ?? localized("Bundled build", "Versión incluida")
        button.setTitle("  " + title, for: .normal)
        button.accessibilityLabel = title
        view.setNeedsLayout()
        guard let build else { return }

        // Wait for the app itself, not only the navigation or the initial HTML.
        let probe = Task { [weak self, weak bridge] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 250_000_000)
                guard !Task.isCancelled, let bridge, self?.active === bridge else { return }
                let ready = try? await bridge.webView?.evaluateJavaScript("""
                  document.querySelector('meta[name="mobile-build-commit"]')?.content === '\(build.sha)' &&
                  !!document.querySelector('#root .shell nav')
                  """)
                if ready as? Bool == true, self?.active === bridge {
                    self?.watchdog?.cancel()
                    return
                }
            }
        }
        // A stalled JavaScript thread may never answer the probe. Keep the
        // recovery deadline on the native side, independent of that evaluation.
        watchdog = Task { [weak self, weak bridge] in
            defer { probe.cancel() }
            try? await Task.sleep(nanoseconds: 15_000_000_000)
            guard let self, !Task.isCancelled, self.active === bridge else { return }
            self.activate(nil, at: nil)
            let message = localized("The build did not start. Restored the bundled app.", "La versión no se inició. Se restauró la app incluida.")
            let alert = UIAlertController(title: build.revision, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: localized("Close", "Cerrar"), style: .default))
            if self.presentedViewController == nil { self.present(alert, animated: true) }
        }
    }
}
