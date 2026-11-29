package com.orion.glimmerdeep;

import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {
    @Override
    @SuppressWarnings("unchecked")
    public void onCreate(Bundle savedInstanceState) {
        if (BuildConfig.ENABLE_PLAY_SERVICES) {
            try {
                Class<?> pluginClass = Class.forName("com.orion.glimmerdeep.PlayServicesPlugin");
                registerPlugin((Class<? extends Plugin>) pluginClass);
            } catch (Exception ignored) {
            }
        }
        if (BuildConfig.ENABLE_AMAZON_IAP) {
            try {
                Class<?> pluginClass = Class.forName("com.orion.glimmerdeep.AmazonIapPlugin");
                registerPlugin((Class<? extends Plugin>) pluginClass);
            } catch (Exception ignored) {
            }
        }
        registerPlugin(OrientationPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (BuildConfig.IS_ANDROID_TV && event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();
            if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_BUTTON_A) {
                KeyEvent enterEvent = new KeyEvent(
                    event.getDownTime(),
                    event.getEventTime(),
                    KeyEvent.ACTION_DOWN,
                    KeyEvent.KEYCODE_ENTER,
                    event.getRepeatCount(),
                    event.getMetaState()
                );
                return super.dispatchKeyEvent(enterEvent);
            }
        }
        return super.dispatchKeyEvent(event);
    }
}

