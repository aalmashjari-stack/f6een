package com.f6een.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        /* إضافاتٌ داخل التطبيق لا حزمُ npm — تُسجَّل قبل أن يقوم الجسر. */
        registerPlugin(StorePlugin.class);
        registerPlugin(PayPagePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
