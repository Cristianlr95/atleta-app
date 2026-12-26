package com.cristianlr.atleta;

import static org.junit.Assert.*;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.security.NetworkSecurityPolicy;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Native assertions against the installed APK, not the Capacitor template. */
@RunWith(AndroidJUnit4.class)
public class AtletaInstrumentedTest {

    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    @Test
    public void installedPackageAndLauncherMatchAtleta() {
        assertEquals("com.cristianlr.atleta", app.getPackageName());
        Intent launcher = app.getPackageManager().getLaunchIntentForPackage(app.getPackageName());
        assertNotNull(launcher);
        assertNotNull(launcher.getComponent());
        assertEquals(MainActivity.class.getName(), launcher.getComponent().getClassName());
        assertEquals(PackageManager.PERMISSION_GRANTED,
                app.checkSelfPermission(Manifest.permission.INTERNET));
    }

    @Test
    public void installedAppDisablesBackup() {
        assertEquals(0, app.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        assertTrue(app.getApplicationInfo().targetSdkVersion >= 36);
    }

    @Test
    public void cleartextIsLocalAndDebugOnly() {
        boolean debuggable = (app.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        NetworkSecurityPolicy policy = NetworkSecurityPolicy.getInstance();
        assertFalse(policy.isCleartextTrafficPermitted("example.invalid"));
        assertEquals(debuggable, policy.isCleartextTrafficPermitted("localhost"));
    }
}
