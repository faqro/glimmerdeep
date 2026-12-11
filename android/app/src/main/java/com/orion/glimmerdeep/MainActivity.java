package com.orion.glimmerdeep;

import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.KeyEvent;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {
    private volatile boolean backIntercept = false;
    // The Fire and Fire TV APKs share one listing, so the Fire APK can be installed on a Fire TV.
    private boolean isTelevision() {
        UiModeManager uiModeManager = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        return BuildConfig.IS_ANDROID_TV
            || (uiModeManager != null && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION);
    }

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
        if (isTelevision()) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            // While a run is active the web layer asks for Back to pause the game instead of exiting the app.
            getBridge().getWebView().addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void setBackIntercept(boolean enabled) {
                    backIntercept = enabled;
                }

                @JavascriptInterface
                public void exitApp() {
                    runOnUiThread(() -> finishAffinity());
                }
            }, "GlimmerNative");
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().onPause();
            getBridge().getWebView().pauseTimers();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().onResume();
            getBridge().getWebView().resumeTimers();
        }
    }

    private KeyEvent asKey(KeyEvent event, int keyCode) {
        return new KeyEvent(
            event.getDownTime(),
            event.getEventTime(),
            event.getAction(),
            keyCode,
            event.getRepeatCount(),
            event.getMetaState()
        );
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (isTelevision()) {
            int code = event.getKeyCode();
            // Menu and Play/Pause on the remote pause the game; Back does too while a run is active.
            if (code == KeyEvent.KEYCODE_MENU
                || code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                || (code == KeyEvent.KEYCODE_BACK && backIntercept)) {
                return super.dispatchKeyEvent(asKey(event, KeyEvent.KEYCODE_ESCAPE));
            }
        }
        if (isTelevision() && event.getAction() == KeyEvent.ACTION_DOWN) {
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

