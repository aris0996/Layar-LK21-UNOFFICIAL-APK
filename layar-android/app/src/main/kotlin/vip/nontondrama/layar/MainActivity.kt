package vip.nontondrama.layar

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import vip.nontondrama.layar.data.LocalCatalogApi

class MainActivity : ComponentActivity() {
  private lateinit var webView: WebView
  private lateinit var chromeClient: WebChromeClient
  private lateinit var container: FrameLayout
  private var fullScreenView: View? = null
  private var fullScreenCallback: WebChromeClient.CustomViewCallback? = null
  private var previousSystemUiVisibility = 0
  private var previousWindowFlags = 0
  private var previousRequestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
  private var safeInsetTop = 0
  private var safeInsetBottom = 0

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Keep the app's browsing UI in portrait; fullscreen video temporarily
    // switches to sensor landscape and restores this orientation on exit.
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
    WindowCompat.setDecorFitsSystemWindows(window, false)
    window.statusBarColor = android.graphics.Color.rgb(16, 17, 21)
    window.navigationBarColor = android.graphics.Color.rgb(16, 17, 21)

    container = FrameLayout(this)
    container.setBackgroundColor(android.graphics.Color.rgb(16, 17, 21))
    ViewCompat.setOnApplyWindowInsetsListener(container) { view, insets ->
      val safe = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      safeInsetTop = safe.top
      safeInsetBottom = safe.bottom
      if (fullScreenView == null) view.setPadding(0, safeInsetTop, 0, safeInsetBottom)
      insets
    }
    webView = WebView(this)
    webView.layoutParams = FrameLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    )
    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      databaseEnabled = true
      mediaPlaybackRequiresUserGesture = true
      mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
      allowFileAccess = false
      allowContentAccess = false
      setSupportZoom(false)
      builtInZoomControls = false
      displayZoomControls = false
      loadWithOverviewMode = true
      useWideViewPort = true
      textZoom = 100
      javaScriptCanOpenWindowsAutomatically = false
      setSupportMultipleWindows(false)
      safeBrowsingEnabled = true
      cacheMode = WebSettings.LOAD_DEFAULT
    }
    CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
    webView.webViewClient = LayarWebViewClient(assets, LocalCatalogApi()) { url -> openExternal(url) }
    chromeClient = object : WebChromeClient() {
      override fun onShowCustomView(view: View, callback: CustomViewCallback) {
        if (fullScreenView != null) {
          callback.onCustomViewHidden()
          return
        }
        fullScreenView = view
        fullScreenCallback = callback
        previousRequestedOrientation = requestedOrientation
        // HTML video fullscreen generally reports a landscape surface. Allow
        // either landscape direction so Android rotates with the video.
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        previousSystemUiVisibility = window.decorView.systemUiVisibility
        previousWindowFlags = window.attributes.flags
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.decorView.systemUiVisibility = (
          View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
          )
        webView.visibility = View.GONE
        container.setPadding(0, 0, 0, 0)
        container.addView(view, FrameLayout.LayoutParams(-1, -1))
      }

      override fun onHideCustomView() {
        val shown = fullScreenView ?: return
        container.removeView(shown)
        fullScreenView = null
        webView.visibility = View.VISIBLE
        requestedOrientation = previousRequestedOrientation
        window.decorView.systemUiVisibility = previousSystemUiVisibility
        window.attributes = window.attributes.apply { flags = previousWindowFlags }
        container.setPadding(0, safeInsetTop, 0, safeInsetBottom)
        fullScreenCallback?.onCustomViewHidden()
        fullScreenCallback = null
      }
    }
    webView.webChromeClient = chromeClient
    container.addView(webView)
    setContentView(container)
    ViewCompat.requestApplyInsets(container)

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (fullScreenView != null) {
          webView.evaluateJavascript("document.exitFullscreen && document.exitFullscreen()", null)
          // Give the embedded player a chance to exit through its own
          // fullscreen API first. Some third-party players do not expose that
          // API to the top document, so retain a fallback to restore portrait.
          container.postDelayed({
            if (fullScreenView != null) chromeClient.onHideCustomView()
          }, 250)
        } else {
          // Some WebView players use the DOM Fullscreen API without creating
          // a WebChromeClient custom view. Consume Back for that state too,
          // otherwise the Activity can close while the video is fullscreen.
          webView.evaluateJavascript(
            "Boolean(document.fullscreenElement || document.webkitFullscreenElement)",
          ) { isFullscreen ->
            if (isFullscreen == "true") {
              webView.evaluateJavascript(
                "document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen()",
                null,
              )
            } else if (webView.canGoBack()) {
              webView.goBack()
            } else {
              finish()
            }
          }
        }
      }
    })

    if (savedInstanceState == null) {
      webView.loadUrl("${LocalCatalogApi.LOCAL_ORIGIN}/")
    } else {
      webView.restoreState(savedInstanceState)
    }
  }

  private fun openExternal(url: String) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    webView.saveState(outState)
    super.onSaveInstanceState(outState)
  }

  override fun onResume() {
    super.onResume()
    if (::webView.isInitialized) webView.onResume()
  }

  override fun onPause() {
    if (::webView.isInitialized) webView.onPause()
    super.onPause()
  }

  override fun onDestroy() {
    if (::webView.isInitialized) {
      (webView.parent as? ViewGroup)?.removeView(webView)
      webView.stopLoading()
      webView.destroy()
    }
    super.onDestroy()
  }
}

private class LayarWebViewClient(
  private val appAssets: android.content.res.AssetManager,
  private val api: LocalCatalogApi,
  private val openExternal: (String) -> Unit,
) : WebViewClient() {
  override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest): android.webkit.WebResourceResponse? {
    val uri = request.url
    if (!uri.host.equals(LocalCatalogApi.LOCAL_HOST, ignoreCase = true)) return null
    val path = uri.path.orEmpty().ifBlank { "/" }
    if (request.method.equals("GET", ignoreCase = true) && isApiPath(path)) {
      val result = api.handle(path, uri.encodedQuery)
      return android.webkit.WebResourceResponse(
        result.mimeType,
        "UTF-8",
        result.status,
        if (result.status in 200..299) "OK" else "Bad Gateway",
        mapOf("Cache-Control" to "no-store", "Access-Control-Allow-Origin" to LocalCatalogApi.LOCAL_ORIGIN),
        result.body.byteInputStream(),
      )
    }

    val assetPath = when {
      path == "/" -> "index.html"
      path == "/watch" || path.startsWith("/watch/") -> "watch.html"
      path.substringAfterLast('/').isNotBlank() -> path.trimStart('/')
      else -> "index.html"
    }
    val mime = when (assetPath.substringAfterLast('.', "html").lowercase()) {
      "html" -> "text/html"
      "js" -> "application/javascript"
      "css" -> "text/css"
      "json" -> "application/json"
      "svg" -> "image/svg+xml"
      "png" -> "image/png"
      "jpg", "jpeg" -> "image/jpeg"
      "webp" -> "image/webp"
      else -> return notFound()
    }
    return try {
      android.webkit.WebResourceResponse(mime, "UTF-8", appAssets.open(assetPath))
    } catch (_: Exception) {
      notFound()
    }
  }

  override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
    val uri = request.url
    if (uri.host.equals(LocalCatalogApi.LOCAL_HOST, ignoreCase = true)) return false
    if (!request.isForMainFrame) return false
    openExternal(uri.toString())
    return true
  }

  private fun isApiPath(path: String): Boolean =
    path == "/movies" || path == "/series" || path == "/search" || path == "/genres" || path == "/countries" || path == "/years" ||
      path.startsWith("/movies/") || path.startsWith("/series/") || path.startsWith("/genres/") || path.startsWith("/countries/") || path.startsWith("/years/") ||
      path == "/popular/movies" || path == "/popular/series" || path == "/recent-release/movies" || path == "/recent-release/series" ||
      path == "/top-rated/movies" || path == "/top-rated/series"

  private fun notFound() = android.webkit.WebResourceResponse(
    "text/plain", "UTF-8", 404, "Not Found", mapOf("Cache-Control" to "no-store"), "Not found".byteInputStream(),
  )
}
