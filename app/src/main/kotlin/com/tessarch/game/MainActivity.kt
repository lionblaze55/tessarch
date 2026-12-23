/*
 * The app's only screen: a WebView showing the game (assets/index.html, built from src/).
 *
 * The page reaches Android in two ways:
 *   window.AndroidUpdate   the updater (UpdateBridge.kt)
 *   prompt()               two reserved messages, handled in GameChrome below:
 *                            prompt('tessarch-save:<file name>', text)  saves a file the player picks a place for
 *                            prompt('tessarch-copy', text)              copies text to the clipboard
 *                          src/ui/kit.js is the only caller.
 */
package com.tessarch.game

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JsPromptResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

class MainActivity : Activity() {
    private var web: WebView? = null

    /** Waiting for the file picker: the page's file input gets the answer. */
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    /** Text waiting to be written once the player has chosen where to save it. */
    private var pendingSave: String? = null

    // JavaScript is the whole point here, and only our own bundled page is ever loaded.
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val view = WebView(this)
        web = view
        view.setBackgroundColor(BACKGROUND)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // settings live in localStorage, saves in IndexedDB
            mediaPlaybackRequiresUserGesture = false
            textZoom = 100 // a large system font would break the layout
        }
        view.webChromeClient = GameChrome()
        view.webViewClient = GameClient()
        view.addJavascriptInterface(UpdateBridge(applicationContext, view), "AndroidUpdate")
        view.loadUrl("file:///android_asset/index.html")
        setContentView(view)
    }

    override fun onResume() {
        super.onResume()
        web?.onResume()
    }

    override fun onPause() {
        web?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        web?.destroy()
        web = null
        super.onDestroy()
    }

    /**
     * The page decides what Back does: close a dialog, open the game menu or go back a screen.
     * If it has nothing to close, the app goes to the background, as on the home screen.
     */
    @Deprecated("Still the simplest way on every Android version we support")
    override fun onBackPressed() {
        val view = web ?: return moveTaskToBack(true).let { }
        view.evaluateJavascript("!!(window.__back && window.__back())") { handled ->
            if (handled != "true") moveTaskToBack(true)
        }
    }

    @Deprecated("The replacement needs a library; this works on every version")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        when (requestCode) {
            PICK_FILE -> {
                fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
                fileCallback = null
            }
            SAVE_FILE -> {
                val text = pendingSave
                pendingSave = null
                val target = data?.data
                if (resultCode == RESULT_OK && target != null && text != null) {
                    // Failing here means the chosen place can't be written to; the player can try another.
                    runCatching { contentResolver.openOutputStream(target)?.use { it.write(text.toByteArray()) } }
                }
            }
        }
    }

    private inner class GameChrome : WebChromeClient() {
        /** The page's file inputs: importing saves, mods, texture packs and maps. */
        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            fileCallback?.onReceiveValue(null)
            fileCallback = callback
            val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            return runCatching { @Suppress("DEPRECATION") startActivityForResult(pick, PICK_FILE) }.isSuccess.also { ok ->
                if (!ok) {
                    fileCallback = null
                    callback.onReceiveValue(null)
                }
            }
        }

        /** The two reserved prompt() messages described at the top of this file. Anything else is left alone. */
        override fun onJsPrompt(view: WebView, url: String?, message: String?, value: String?, result: JsPromptResult): Boolean {
            when {
                message != null && message.startsWith(SAVE_PREFIX) -> {
                    pendingSave = value
                    val create = Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, message.removePrefix(SAVE_PREFIX))
                    runCatching { @Suppress("DEPRECATION") startActivityForResult(create, SAVE_FILE) }
                }
                message == COPY -> {
                    val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("Tessarch", value.orEmpty()))
                }
                else -> return false
            }
            result.cancel()
            return true
        }
    }

    private inner class GameClient : WebViewClient() {
        /** Links (GitHub, Ko-fi) open in the browser, so the game page itself never navigates away. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.scheme == "https") {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(request.url.toString()))) }
            }
            return true
        }

        /** Android can kill the page's process when memory runs out. Start over instead of crashing. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    private companion object {
        const val PICK_FILE = 1
        const val SAVE_FILE = 2
        const val SAVE_PREFIX = "tessarch-save:"
        const val COPY = "tessarch-copy"

        /** Shown for the moment before the page has loaded; --deep in src/style.css. */
        const val BACKGROUND = 0xff0d2a38.toInt()
    }
}
