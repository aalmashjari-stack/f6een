import UIKit
import WebKit
import Capacitor

/// صفحة الدفع داخل التطبيق — البناء 4، طلب علي ٦ ديسمبر ٢٠٢٦: «تنفتح صفحة داخل
/// التطبيق و ليس صفحة خارجية و كانها مفتوحة في سفاري»، كما في سين جيم وقولبها.
///
/// متحكّمٌ بملء الشاشة فيه WKWebView وحده: لا شريط عنوان ولا أزرار سفاري،
/// وزرّ ✕ صغير للخروج بلا دفع. وحين تُرجع ماي فاتورة إلى `returnUrl`
/// (f6een.com/paid) لا يُحمَّل الرجوع: تُغلق الصفحة فوراً. والإضافة لا تعرف
/// إن دُفع أم لا — اللعبة تسأل القاعدة بعدها (`pay_reconcile`).
@objc(PayPagePlugin)
public class PayPagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PayPagePlugin"
    public let jsName = "F6eenPayPage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]

    @objc func open(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw), url.scheme == "https",
              let back = call.getString("returnUrl"), back.hasPrefix("https://") else {
            call.reject("bad_url")
            return
        }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                call.reject("no_view_controller")
                return
            }
            let page = PayPageController(url: url, returnPrefix: back,
                                         orientations: host.supportedInterfaceOrientations) { how in
                call.resolve(["result": how])
            }
            host.present(page, animated: true)
        }
    }
}

final class PayPageController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let url: URL
    private let returnPrefix: String
    private let orientations: UIInterfaceOrientationMask
    private var done: ((String) -> Void)?
    private let web: WKWebView
    private let spinner = UIActivityIndicatorView(style: .large)

    init(url: URL, returnPrefix: String, orientations: UIInterfaceOrientationMask,
         done: @escaping (String) -> Void) {
        self.url = url
        self.returnPrefix = returnPrefix
        self.orientations = orientations
        self.done = done
        let config = WKWebViewConfiguration()
        /// جلسة لا تُحفظ: بيانات البطاقة لا تبقى بين شراءٍ وآخر.
        config.websiteDataStore = .nonPersistent()
        web = WKWebView(frame: .zero, configuration: config)
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { orientations }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white

        web.navigationDelegate = self
        web.uiDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)

        spinner.color = .gray
        spinner.hidesWhenStopped = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)

        /// ✕ بهويّة اللعبة: دائرة بيضاء بحدّ حبر، كزرّ إغلاق ألواحها.
        let close = UIButton(type: .system)
        close.setImage(UIImage(systemName: "xmark",
                               withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .bold)),
                       for: .normal)
        close.tintColor = UIColor(red: 0x22 / 255, green: 0x20 / 255, blue: 0x1C / 255, alpha: 1)
        close.backgroundColor = .white
        close.layer.cornerRadius = 20
        close.layer.borderWidth = 2
        close.layer.borderColor = close.tintColor.cgColor
        close.accessibilityLabel = "إغلاق"
        close.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
        close.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(close)

        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: safe.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            close.widthAnchor.constraint(equalToConstant: 40),
            close.heightAnchor.constraint(equalToConstant: 40),
            close.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
            close.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -8),
        ])

        spinner.startAnimating()
        web.load(URLRequest(url: url))
    }

    @objc private func closeTapped() { finish("closed") }

    private func finish(_ how: String) {
        guard let cb = done else { return }
        done = nil
        web.stopLoading()
        dismiss(animated: true) { cb(how) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let target = action.request.url else {
            decisionHandler(.allow)
            return
        }
        if target.absoluteString.hasPrefix(returnPrefix) {
            decisionHandler(.cancel)
            finish("returned")
            return
        }
        /// تطبيق البنك أو غيره (مخطّطٌ غير الويب) يُفتح خارج الصفحة.
        if let scheme = target.scheme?.lowercased(), scheme != "https", scheme != "http",
           scheme != "about", scheme != "blob", scheme != "data" {
            UIApplication.shared.open(target)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    /// روابط «نافذة جديدة» (صفحة البنك أحياناً) تُفتح في الصفحة نفسها.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if action.targetFrame == nil { webView.load(action.request) }
        return nil
    }

    /// أوّلُ رسمٍ للصفحة يكفي — انتظارُ اكتمال صورها يُبقي الدوّارة فوقها.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { spinner.stopAnimating() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { spinner.stopAnimating() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        spinner.stopAnimating()
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        spinner.stopAnimating()
    }
}
