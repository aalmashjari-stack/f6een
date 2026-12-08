package com.f6een.app;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONException;

/**
 * شراء Google Play داخل التطبيق (Play Billing) — قرار علي ٨ ديسمبر ٢٠٢٦.
 *
 * نظيرُ `ios/App/App/StorePlugin.swift` وباسمه نفسه (`F6eenStore`) وواجهته نفسها،
 * فـ`src/lib/iap.ts` واحدٌ للمنصّتين. الإضافة تشتري وتسلّم الشراء الموقَّع من
 * Google (`originalJson` وتوقيعه) كما هو؛ والقاعدة (`play_redeem`) تتحقّق منه
 * وتضيف الرصيد. ولا يُستهلَك الشراء (`finish` ← consume) إلّا بعد أن تقول
 * القاعدة إنّه أُضيف — والاستهلاك نفسه هو الإقرار الذي تطلبه Google خلال ثلاثة
 * أيّام وإلّا ردّت المبلغ.
 *
 * `transactionId` هنا = `purchaseToken`: هو ما يُستهلَك به، وهو فريدٌ لكلّ شراء.
 */
@CapacitorPlugin(name = "F6eenStore")
public class StorePlugin extends Plugin implements PurchasesUpdatedListener {

    private BillingClient client;
    private final List<Runnable> waiting = new ArrayList<>();
    private boolean connecting = false;
    private final Map<String, ProductDetails> details = new HashMap<>();
    /** نداءُ `purchase` المنتظر نتيجةَ نافذة Google — واحدٌ في كلّ مرّة. */
    private PluginCall buying;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
    }

    /** ينفّذ `then` بعد اتّصال الخدمة، أو يرفض النداء إن تعذّر. */
    private synchronized void ready(PluginCall call, Runnable then) {
        if (client.isReady()) {
            then.run();
            return;
        }
        waiting.add(() -> {
            if (client.isReady()) then.run();
            else call.reject("billing_unavailable");
        });
        if (connecting) return;
        connecting = true;
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult r) {
                List<Runnable> run;
                synchronized (StorePlugin.this) {
                    connecting = false;
                    run = new ArrayList<>(waiting);
                    waiting.clear();
                }
                for (Runnable w : run) w.run();
            }

            @Override
            public void onBillingServiceDisconnected() {
                /* enableAutoServiceReconnection يعيد الاتّصال عند النداء التالي. */
            }
        });
    }

    private static List<QueryProductDetailsParams.Product> productList(List<String> ids) {
        List<QueryProductDetailsParams.Product> out = new ArrayList<>();
        for (String id : ids) {
            out.add(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(id)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
            );
        }
        return out;
    }

    @PluginMethod
    public void products(PluginCall call) {
        List<String> ids;
        try {
            ids = call.getArray("ids").toList();
        } catch (JSONException | NullPointerException e) {
            call.reject("bad_ids");
            return;
        }
        ready(call, () ->
            client.queryProductDetailsAsync(
                QueryProductDetailsParams.newBuilder().setProductList(productList(ids)).build(),
                (r, result) -> {
                    if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        call.reject("products_failed " + r.getResponseCode());
                        return;
                    }
                    JSArray list = new JSArray();
                    for (ProductDetails d : result.getProductDetailsList()) {
                        ProductDetails.OneTimePurchaseOfferDetails o = d.getOneTimePurchaseOfferDetails();
                        if (o == null) continue;
                        synchronized (StorePlugin.this) {
                            details.put(d.getProductId(), d);
                        }
                        JSObject p = new JSObject();
                        p.put("id", d.getProductId());
                        p.put("displayPrice", o.getFormattedPrice());
                        p.put("price", o.getPriceAmountMicros() / 1_000_000.0);
                        p.put("currency", o.getPriceCurrencyCode());
                        list.put(p);
                    }
                    JSObject ret = new JSObject();
                    ret.put("products", list);
                    call.resolve(ret);
                }
            )
        );
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String id = call.getString("id");
        String account = call.getString("account");
        if (id == null || account == null) {
            call.reject("bad_args");
            return;
        }
        ProductDetails d;
        synchronized (this) {
            d = details.get(id);
            if (buying != null) {
                call.reject("purchase_in_progress");
                return;
            }
        }
        if (d == null || d.getOneTimePurchaseOfferDetails() == null) {
            /* الأسعار تُحمَّل قبل أن تظهر الأزرار، فهذا لا يحدث إلّا لسلعةٍ غير منشورة. */
            call.reject("unknown_product");
            return;
        }
        ready(call, () -> {
            BillingFlowParams params = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(
                    List.of(
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(d)
                            .setOfferToken(d.getOneTimePurchaseOfferDetails().getOfferToken())
                            .build()
                    )
                )
                /* الشراء لهذا الحساب — والقاعدة ترفض ما سواه (`play_redeem`). */
                .setObfuscatedAccountId(account)
                .build();
            synchronized (this) {
                buying = call;
            }
            call.setKeepAlive(true);
            getActivity().runOnUiThread(() -> {
                BillingResult r = client.launchBillingFlow(getActivity(), params);
                if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    settle(call).reject("purchase_failed " + r.getResponseCode());
                }
            });
        });
    }

    /** يُفرغ النداء المنتظر ويعيده (أو نداءً وهميّاً إن لم يكن). */
    private synchronized PluginCall settle(PluginCall fallback) {
        PluginCall c = buying;
        buying = null;
        if (c != null) c.setKeepAlive(false);
        return c != null ? c : fallback;
    }

    private static JSObject tx(Purchase p) {
        JSObject t = new JSObject();
        t.put("data", p.getOriginalJson());
        t.put("sig", p.getSignature());
        t.put("transactionId", p.getPurchaseToken());
        List<String> products = p.getProducts();
        if (!products.isEmpty()) t.put("productId", products.get(0));
        return t;
    }

    @Override
    public void onPurchasesUpdated(BillingResult r, List<Purchase> purchases) {
        PluginCall call;
        synchronized (this) {
            call = buying;
        }
        int code = r.getResponseCode();
        if (call == null) {
            /* شراءٌ معلَّق اكتمل والتطبيق مفتوح — يُبلَّغ كما في iOS (Transaction.updates). */
            if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
                for (Purchase p : purchases) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                        notifyListeners("transaction", tx(p));
                    }
                }
            }
            return;
        }
        settle(null);
        JSObject ret = new JSObject();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            ret.put("status", "cancelled");
            call.resolve(ret);
            return;
        }
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            /* شراءٌ سابقٌ للسلعة نفسها لم يُستهلَك — iap.ts يسوّيه ثمّ يعيد المحاولة. */
            call.reject("item_already_owned");
            return;
        }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
            call.reject("purchase_failed " + code);
            return;
        }
        Purchase p = purchases.get(0);
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) {
            ret.put("status", "pending");
            call.resolve(ret);
            return;
        }
        ret = tx(p);
        ret.put("status", "purchased");
        call.resolve(ret);
    }

    /** مشترياتٌ دُفعت ولم تُستهلَك بعد — تُسوّى عند كلّ دخول. */
    @PluginMethod
    public void unfinished(PluginCall call) {
        ready(call, () ->
            client.queryPurchasesAsync(
                QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
                (r, purchases) -> {
                    if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        call.reject("query_failed " + r.getResponseCode());
                        return;
                    }
                    JSArray list = new JSArray();
                    for (Purchase p : purchases) {
                        if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) list.put(tx(p));
                    }
                    JSObject ret = new JSObject();
                    ret.put("transactions", list);
                    call.resolve(ret);
                }
            )
        );
    }

    /** يستهلك الشراء بعد إضافة رصيده — فيُشترى من جديد، ولا تردّه Google. */
    @PluginMethod
    public void finish(PluginCall call) {
        String token = call.getString("transactionId");
        if (token == null) {
            call.reject("bad_args");
            return;
        }
        ready(call, () ->
            client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(), (r, t) -> {
                if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) call.resolve();
                else call.reject("consume_failed " + r.getResponseCode());
            })
        );
    }
}
