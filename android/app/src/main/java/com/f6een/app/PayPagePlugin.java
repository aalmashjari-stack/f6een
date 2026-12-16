package com.f6een.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.Set;

/**
 * صفحة الدفع داخل التطبيق — نظيرة ios/App/App/PayPagePlugin.swift بالاسم
 * والواجهة نفسيهما (طلب علي ١٦ ديسمبر ٢٠٢٦: الأندرويد نفس الآيفون 1.3).
 *
 * نافذةٌ بملء الشاشة فيها WebView وحده وزرّ ✕ للخروج بلا دفع. وحين تُرجع ماي
 * فاتورة إلى returnUrl تُغلق الصفحة فوراً. والإضافة لا تعرف إن دُفع أم لا —
 * اللعبة تسأل القاعدة بعدها (pay_reconcile).
 */
@CapacitorPlugin(name = "F6eenPayPage")
public class PayPagePlugin extends Plugin {

    private Page page;

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        String back = call.getString("returnUrl");
        if (url == null || !url.startsWith("https://") || back == null || !back.startsWith("https://")) {
            call.reject("bad_url");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (page != null) {
                call.reject("already_open");
                return;
            }
            page = new Page(getActivity(), url, back, call);
            page.show();
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (page != null) page.finish("closed");
    }

    private final class Page {

        private final Dialog dialog;
        private final WebView web;
        private final ProgressBar spinner;
        private final String returnPrefix;
        private final PluginCall call;
        /** مواقعُ مرّت بها الصفحة — يُمحى مخزنها عند الإغلاق. */
        private final Set<String> origins = new HashSet<>();
        private boolean done = false;

        @SuppressLint("SetJavaScriptEnabled")
        Page(Activity activity, String url, String returnPrefix, PluginCall call) {
            this.returnPrefix = returnPrefix;
            this.call = call;

            dialog = new Dialog(activity, android.R.style.Theme_Material_Light_NoActionBar);
            web = new WebView(activity);
            spinner = new ProgressBar(activity);

            WebSettings s = web.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false);
            s.setAllowContentAccess(false);
            /* النوافذ الجديدة (صفحة البنك أحياناً) تُفتح في الصفحة نفسها: هذا
               سلوك WebView حين لا تُفعَّل النوافذ المتعدّدة. */
            s.setSupportMultipleWindows(false);
            /* تحقّق البنك (3-D Secure) يعمل في إطارٍ من موقعٍ آخر. */
            CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
            web.setWebViewClient(new Client());

            FrameLayout root = new FrameLayout(activity);
            root.setBackgroundColor(Color.WHITE);
            root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            root.addView(
                web,
                new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            );
            root.addView(
                spinner,
                new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER
                )
            );
            root.addView(closeButton(activity), closeParams(activity));

            /* الشاشة تمتدّ تحت الأشرطة والثقب منذ أندرويد 15، ولوحة المفاتيح
               تغطّي الحقول إن لم يُحسب ارتفاعها. */
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, all) -> {
                Insets i = all.getInsets(
                    WindowInsetsCompat.Type.systemBars() |
                    WindowInsetsCompat.Type.displayCutout() |
                    WindowInsetsCompat.Type.ime()
                );
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsetsCompat.CONSUMED;
            });

            dialog.setContentView(root);
            dialog.setCancelable(true);
            dialog.setOnCancelListener((d) -> finish("closed"));
            Window w = dialog.getWindow();
            if (w != null) {
                w.setBackgroundDrawable(new ColorDrawable(Color.WHITE));
                w.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT);
                WindowCompat.setDecorFitsSystemWindows(w, false);
                WindowCompat.getInsetsController(w, root).setAppearanceLightStatusBars(true);
            }
            web.loadUrl(url);
        }

        void show() {
            dialog.show();
        }

        /** ✕ بهويّة اللعبة: دائرة بيضاء بحدّ حبر، كزرّ إغلاق ألواحها. */
        private View closeButton(Activity a) {
            int ink = Color.rgb(0x22, 0x20, 0x1C);
            GradientDrawable circle = new GradientDrawable();
            circle.setShape(GradientDrawable.OVAL);
            circle.setColor(Color.WHITE);
            circle.setStroke(dp(a, 2), ink);
            TextView x = new TextView(a);
            x.setText("✕");
            x.setTextColor(ink);
            x.setTextSize(16);
            x.setGravity(Gravity.CENTER);
            x.setBackground(circle);
            x.setContentDescription("إغلاق");
            x.setOnClickListener((v) -> finish("closed"));
            return x;
        }

        private FrameLayout.LayoutParams closeParams(Activity a) {
            FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(dp(a, 40), dp(a, 40), Gravity.TOP | Gravity.END);
            p.setMargins(dp(a, 8), dp(a, 8), dp(a, 8), dp(a, 8));
            return p;
        }

        private int dp(Activity a, int n) {
            return Math.round(n * a.getResources().getDisplayMetrics().density);
        }

        void finish(String how) {
            if (done) return;
            done = true;
            page = null;
            web.stopLoading();
            /* بيانات البطاقة لا تبقى بين شراءٍ وآخر. ومخزنُ اللعبة نفسها
               (https://localhost) لا يُمسّ: فيه جلسة الدخول. */
            CookieManager.getInstance().removeAllCookies(null);
            for (String o : origins) WebStorage.getInstance().deleteOrigin(o);
            web.clearCache(true);
            dialog.dismiss();
            web.destroy();
            JSObject r = new JSObject();
            r.put("result", how);
            call.resolve(r);
        }

        private final class Client extends WebViewClient {

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (u.toString().startsWith(returnPrefix)) {
                    view.post(() -> finish("returned"));
                    return true;
                }
                String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(java.util.Locale.ROOT);
                switch (scheme) {
                    case "https":
                    case "http":
                    case "about":
                    case "blob":
                    case "data":
                        return false;
                    default:
                        /* تطبيق البنك أو غيره يُفتح خارج الصفحة. */
                        openOutside(u.toString());
                        return true;
                }
            }

            /* shouldOverrideUrlLoading لا تُنادى لطلبات POST — فهذا حارسها. */
            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                if (url != null && url.startsWith(returnPrefix)) {
                    view.post(() -> finish("returned"));
                    return;
                }
                Uri u = Uri.parse(url == null ? "" : url);
                if (u.getHost() != null) origins.add(u.getScheme() + "://" + u.getHost());
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                spinner.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                spinner.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) spinner.setVisibility(View.GONE);
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                view.post(() -> finish("closed"));
                return true;
            }
        }

        private void openOutside(String url) {
            try {
                Intent i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                /* رابطٌ من صفحة ويب: لا يسمّي مكوّناً بعينه ولا يصل إلّا لما يقبل روابط الويب. */
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
                getActivity().startActivity(i);
            } catch (Exception e) {
                /* التطبيق غير مثبَّت — تبقى الصفحة كما هي. */
            }
        }
    }
}
