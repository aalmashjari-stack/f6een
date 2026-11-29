import Foundation
import StoreKit
import Capacitor

/// شراءُ آبل داخل التطبيق (StoreKit 2) — طلب علي ٢٩ نوفمبر ٢٠٢٦.
///
/// هذه الإضافة لا تضيف رصيداً ولا تقرّر شيئاً: تعرض السلع، وتشتري، وتسلّم
/// المعاملةَ الموقَّعة (`jwsRepresentation`) للعبة كما هي — والقاعدة
/// (`iap_redeem`) تتحقّق من توقيعها وتضيف الرصيد. ولا تُنهى المعاملة عند آبل
/// (`finish`) إلّا بعد أن تقول القاعدة إنّها أُضيفت؛ فإن انقطعت الشبكة بين
/// الدفع والإضافة بقيت المعاملة «غير منتهية» وتُعاد عند الفتح التالي
/// (`unfinished`) فلا يضيع على اللاعب ما دفعه.
@objc(StorePlugin)
public class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StorePlugin"
    public let jsName = "F6eenStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinished", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise)
    ]

    private var updates: Task<Void, Never>?

    /// المعاملاتُ التي تصل خارج زرّ الشراء — «اطلب الإذن للشراء» يوافق عليه
    /// وليّ الأمر لاحقاً، أو شراءٌ قُطع ثمّ اكتمل. آبل تطلب الاستماع لها من
    /// الإقلاع، وتصل اللعبةَ حدثاً `transaction`.
    override public func load() {
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let t) = result else { continue }
                self?.notifyListeners("transaction", data: [
                    "jws": result.jwsRepresentation,
                    "transactionId": String(t.id),
                    "productId": t.productID
                ])
            }
        }
    }

    deinit { updates?.cancel() }

    @objc func products(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let list = try await Product.products(for: ids)
                call.resolve(["products": list.map { p in
                    [
                        "id": p.id,
                        "displayPrice": p.displayPrice,
                        "price": NSDecimalNumber(decimal: p.price).doubleValue
                    ]
                }])
            } catch {
                call.reject("products_failed", nil, error)
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id"),
              let account = call.getString("account").flatMap(UUID.init(uuidString:)) else {
            call.reject("bad_arguments")
            return
        }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.reject("unknown_product")
                    return
                }
                /// معرّفُ الحساب يُختم في المعاملة نفسها فتتحقّق القاعدة أنّها
                /// اشتُريت لهذا الحساب لا لغيره.
                let result = try await product.purchase(options: [.appAccountToken(account)])
                switch result {
                case .success(let verification):
                    guard case .verified(let t) = verification else {
                        call.reject("unverified")
                        return
                    }
                    call.resolve([
                        "status": "purchased",
                        "jws": verification.jwsRepresentation,
                        "transactionId": String(t.id)
                    ])
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "cancelled"])
                }
            } catch {
                call.reject("purchase_failed", nil, error)
            }
        }
    }

    @objc func unfinished(_ call: CAPPluginCall) {
        Task {
            var out: [[String: Any]] = []
            for await result in Transaction.unfinished {
                guard case .verified(let t) = result else { continue }
                out.append([
                    "jws": result.jwsRepresentation,
                    "transactionId": String(t.id),
                    "productId": t.productID
                ])
            }
            call.resolve(["transactions": out])
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        guard let id = call.getString("transactionId").flatMap(UInt64.init) else {
            call.reject("bad_arguments")
            return
        }
        Task {
            for await result in Transaction.unfinished {
                if case .verified(let t) = result, t.id == id {
                    await t.finish()
                }
            }
            call.resolve()
        }
    }
}
