package com.f6een.app;

import android.os.Bundle;
import com.facebook.FacebookSdk;
import com.facebook.appevents.AppEventsLogger;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        /* إضافاتٌ داخل التطبيق لا حزمُ npm — تُسجَّل قبل أن يقوم الجسر. */
        registerPlugin(StorePlugin.class);
        registerPlugin(PayPagePlugin.class);
        startMetaEvents();
        super.onCreate(savedInstanceState);
    }

    /**
     * قياسُ إعلانات Meta (طلب علي ١٧ ديسمبر ٢٠٢٦): التثبيت وفتح التطبيق لا غير.
     * يُقام يدويّاً لأنّ إضافة الدخول تنزع FacebookInitProvider من الـmanifest.
     * ومعرّف الإعلانات لا يُقرأ: إذن AD_ID منزوع هناك.
     */
    private void startMetaEvents() {
        String appId = getString(R.string.facebook_app_id);
        String clientToken = getString(R.string.facebook_client_token);
        if (appId.isEmpty() || clientToken.isEmpty()) return;
        FacebookSdk.setApplicationId(appId);
        FacebookSdk.setClientToken(clientToken);
        FacebookSdk.setAdvertiserIDCollectionEnabled(false);
        FacebookSdk.sdkInitialize(getApplicationContext());
        AppEventsLogger.activateApp(getApplication());
    }
}
