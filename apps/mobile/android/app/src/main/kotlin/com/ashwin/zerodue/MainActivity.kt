package com.ashwin.zerodue

import android.webkit.CookieManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // the app side of the same channel the background service uses: read what the receiver kept
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, IngestChannel.NAME)
            .setMethodCallHandler(IngestChannel.handler(applicationContext) {})
    }

    // The web view keeps its sign-in cookie in memory and writes it to disk some time later. If the
    // app is closed before that, the sign-in is lost, so write it out whenever the app leaves the screen.
    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onStop() {
        CookieManager.getInstance().flush()
        super.onStop()
    }
}
