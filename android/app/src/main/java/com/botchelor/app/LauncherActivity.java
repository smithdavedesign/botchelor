package com.botchelor.app;

import android.net.Uri;

/**
 * Opens botchelor.com full screen. Every address it opens says it came from the app (lib/store-app.ts STORE_APP_PARAM), so
 * the site leaves out what Google Play doesn't allow here: anything for sale, and After Dark.
 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    private static final String PARAM = "bz_app";
    private static final String VALUE = "play";

    @Override
    protected Uri getLaunchingUrl() {
        Uri url = super.getLaunchingUrl();
        if (VALUE.equals(url.getQueryParameter(PARAM))) return url;
        return url.buildUpon().appendQueryParameter(PARAM, VALUE).build();
    }
}
