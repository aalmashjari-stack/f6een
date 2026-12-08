package com.f6een.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        /* إضافةٌ داخل التطبيق لا حزمةُ npm — تُسجَّل قبل أن يقوم الجسر. */
        registerPlugin(StorePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
