package com.orion.glimmerdeep;

import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Orientation")
public class OrientationPlugin extends Plugin {
    @PluginMethod
    public void setLandscape(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() ->
                getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE)
            );
        }
        call.resolve();
    }

    @PluginMethod
    public void setPortrait(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() ->
                getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT)
            );
        }
        call.resolve();
    }
}
