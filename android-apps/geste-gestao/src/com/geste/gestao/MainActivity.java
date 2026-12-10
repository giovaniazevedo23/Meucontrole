package com.geste.gestao;

import android.app.Activity;
import android.app.Dialog;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {

    private static final String APP_URL = "https://adm.geste.app.br/";
    private static final String APP_TITLE = "GESTE Gestão";
    private static final String APP_SUBTITLE = "Carregando painel do gestor...";
    private static final String USER_AGENT_TAG = "GESTE_ANDROID_APP GESTE_GESTAO_APP";
    private static final int FILE_CHOOSER_REQUEST_CODE = 1001;
    private static final int NOTIF_PERMISSION_REQUEST_CODE = 2003;

    private WebView webView;
    private LinearLayout splashView;
    private LinearLayout errorView;
    private ProgressBar topProgress;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean firstLoadFinished = false;
    private boolean hasMainFrameError = false;
    private boolean pendingOpenNotifications = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        NotificationHelper.ensureChannel(this);
        if (NotificationHelper.isEnabled(this)) {
            NotificationHelper.scheduleBackgroundCheck(this);
        }
        if (getIntent() != null && getIntent().getBooleanExtra("open_notifications", false)) {
            pendingOpenNotifications = true;
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets sysBars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.ime()
                );
                v.setPadding(sysBars.left, sysBars.top, sysBars.right, sysBars.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        // Main WebView
        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        configureWebView(webView);
        root.addView(webView);

        // Subtle top loading progress bar
        topProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        topProgress.setIndeterminate(false);
        topProgress.setMax(100);
        topProgress.setVisibility(View.GONE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            topProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#FF921C")));
        }
        FrameLayout.LayoutParams progParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
        );
        progParams.gravity = Gravity.TOP;
        root.addView(topProgress, progParams);

        // Branded Splash Screen Overlay
        splashView = buildSplashView();
        root.addView(splashView);

        // Friendly Offline / Error Overlay
        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);
        root.addView(errorView);

        setContentView(root);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            String initialUrl = resolveDeepLinkUrl(getIntent());
            webView.loadUrl(initialUrl != null ? initialUrl : APP_URL);
        }
    }

    private String resolveDeepLinkUrl(Intent intent) {
        if (intent == null) return null;
        Uri data = intent.getData();
        if (data != null && "https".equalsIgnoreCase(data.getScheme())) {
            String host = data.getHost() != null ? data.getHost().toLowerCase() : "";
            if (host.equals("painel.geste.app.br") || host.equals("meucontrole-hbe8.onrender.com")) {
                return data.toString();
            }
        }
        return null;
    }

    private void configureWebView(WebView wv) {
        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " " + USER_AGENT_TAG);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(wv, true);
        wv.addJavascriptInterface(new GesteAndroidBridge(), "GesteAndroid");

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleExternalUrl(request.getUrl());
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                hasMainFrameError = false;
                if (firstLoadFinished) {
                    topProgress.setVisibility(View.VISIBLE);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                topProgress.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
                if (!hasMainFrameError) {
                    errorView.setVisibility(View.GONE);
                    if (!firstLoadFinished) {
                        firstLoadFinished = true;
                        splashView.animate()
                                .alpha(0f)
                                .setDuration(260)
                                .withEndAction(() -> splashView.setVisibility(View.GONE))
                                .start();
                    }
                    if (pendingOpenNotifications) {
                        pendingOpenNotifications = false;
                        webView.evaluateJavascript("window.onGesteOpenNotifications && window.onGesteOpenNotifications();", null);
                    }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    hasMainFrameError = true;
                    splashView.setVisibility(View.GONE);
                    topProgress.setVisibility(View.GONE);
                    errorView.setVisibility(View.VISIBLE);
                }
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                topProgress.setProgress(newProgress);
                if (newProgress >= 100) {
                    topProgress.setVisibility(View.GONE);
                }
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    String[] acceptTypes = fileChooserParams.getAcceptTypes();
                    if (acceptTypes != null && acceptTypes.length > 0 && acceptTypes[0] != null && !acceptTypes[0].isEmpty()) {
                        intent.setType("*/*");
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes);
                    } else {
                        intent.setType("*/*");
                    }
                    if (fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(Intent.createChooser(intent, "Selecionar arquivo"), FILE_CHOOSER_REQUEST_CODE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Não foi possível abrir o seletor de arquivos.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView childWebView = new WebView(MainActivity.this);
                childWebView.getSettings().setJavaScriptEnabled(true);

                final Dialog popupDialog = new Dialog(MainActivity.this, android.R.style.Theme_Material_Light_NoActionBar);
                LinearLayout container = new LinearLayout(MainActivity.this);
                container.setOrientation(LinearLayout.VERTICAL);

                LinearLayout topBar = new LinearLayout(MainActivity.this);
                topBar.setOrientation(LinearLayout.HORIZONTAL);
                topBar.setBackgroundColor(Color.WHITE);
                topBar.setPadding(dp(12), dp(10), dp(12), dp(10));
                topBar.setGravity(Gravity.CENTER_VERTICAL);

                Button closeBtn = new Button(MainActivity.this);
                closeBtn.setText("Fechar");
                closeBtn.setAllCaps(false);
                closeBtn.setOnClickListener(v -> {
                    popupDialog.dismiss();
                    childWebView.destroy();
                });

                Button printBtn = new Button(MainActivity.this);
                printBtn.setText("Imprimir / Salvar PDF");
                printBtn.setAllCaps(false);
                printBtn.setTextColor(Color.WHITE);
                GradientDrawable pBg = new GradientDrawable();
                pBg.setColor(Color.parseColor("#FF921C"));
                pBg.setCornerRadius(dp(8));
                printBtn.setBackground(pBg);
                printBtn.setPadding(dp(14), dp(6), dp(14), dp(6));
                printBtn.setOnClickListener(v -> {
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm != null) {
                        PrintDocumentAdapter adapter = childWebView.createPrintDocumentAdapter("GESTE-Documento");
                        pm.print("GESTE-Documento", adapter, new PrintAttributes.Builder().build());
                    }
                });

                topBar.addView(closeBtn);
                View spacer = new View(MainActivity.this);
                topBar.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));
                topBar.addView(printBtn);

                container.addView(topBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                container.addView(childWebView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
                popupDialog.setContentView(container);

                childWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView cv, WebResourceRequest req) {
                        Uri uri = req.getUrl();
                        if (handleExternalUrl(uri)) {
                            popupDialog.dismiss();
                            cv.destroy();
                            return true;
                        }
                        openExternalBrowser(uri);
                        popupDialog.dismiss();
                        cv.destroy();
                        return true;
                    }

                    @Override
                    public void onPageFinished(WebView cv, String url) {
                        if (url == null || url.equals("about:blank")) {
                            if (!popupDialog.isShowing()) popupDialog.show();
                        }
                    }
                });

                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(childWebView);
                resultMsg.sendToTarget();
                return true;
            }
        });

        wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                try {
                    if (url.startsWith("http://") || url.startsWith("https://")) {
                        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                        req.setMimeType(mimeType);
                        String cookies = CookieManager.getInstance().getCookie(url);
                        if (cookies != null) req.addRequestHeader("cookie", cookies);
                        req.addRequestHeader("User-Agent", userAgent);
                        String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                        req.setTitle(fileName);
                        req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                        DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                        if (dm != null) {
                            dm.enqueue(req);
                            Toast.makeText(MainActivity.this, "Baixando " + fileName + "...", Toast.LENGTH_SHORT).show();
                        }
                    } else {
                        openExternalBrowser(Uri.parse(url));
                    }
                } catch (Exception e) {
                    openExternalBrowser(Uri.parse(url));
                }
            }
        });
    }

    private boolean handleExternalUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

        if (host.contains("wa.me") || host.contains("whatsapp.com") ||
                scheme.equals("whatsapp") || scheme.equals("tel") ||
                scheme.equals("mailto") || scheme.equals("intent")) {
            openExternalBrowser(uri);
            return true;
        }

        if (!scheme.equals("http") && !scheme.equals("https")) {
            openExternalBrowser(uri);
            return true;
        }

        return false;
    }

    private void openExternalBrowser(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "Nenhum aplicativo encontrado para abrir este link.", Toast.LENGTH_SHORT).show();
        }
    }

    private LinearLayout buildSplashView() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_HORIZONTAL);
        GradientDrawable bgGrad = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.parseColor("#FFFFFF"), Color.parseColor("#FFF8F0")}
        );
        layout.setBackground(bgGrad);
        layout.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        layout.setPadding(dp(32), dp(48), dp(32), dp(40));

        // Flexible top spacer
        View topSpacer = new View(this);
        layout.addView(topSpacer, new LinearLayout.LayoutParams(1, 0, 1f));

        // Elevated rounded logo card
        FrameLayout logoCard = new FrameLayout(this);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.WHITE);
        cardBg.setCornerRadius(dp(28));
        cardBg.setStroke(dp(1), Color.parseColor("#FFE4C4"));
        logoCard.setBackground(cardBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            logoCard.setElevation(dp(10));
        }
        ImageView logoImg = new ImageView(this);
        logoImg.setImageResource(R.drawable.splash_logo);
        logoImg.setScaleType(ImageView.ScaleType.FIT_CENTER);
        FrameLayout.LayoutParams innerImg = new FrameLayout.LayoutParams(dp(84), dp(84));
        innerImg.gravity = Gravity.CENTER;
        logoCard.addView(logoImg, innerImg);

        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(dp(116), dp(116));
        cardParams.gravity = Gravity.CENTER_HORIZONTAL;
        cardParams.bottomMargin = dp(24);
        layout.addView(logoCard, cardParams);

        // Centered brand wordmark
        TextView brand = new TextView(this);
        brand.setText("GESTE");
        brand.setGravity(Gravity.CENTER);
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        brand.setLetterSpacing(0.08f);
        brand.setTextColor(Color.parseColor("#FF921C"));
        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        brandParams.gravity = Gravity.CENTER_HORIZONTAL;
        layout.addView(brand, brandParams);

        // Clean pill badge for module name
        TextView badge = new TextView(this);
        badge.setText("GESTÃO");
        badge.setGravity(Gravity.CENTER);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setLetterSpacing(0.18f);
        badge.setTextColor(Color.WHITE);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#1F2937"));
        badgeBg.setCornerRadius(dp(999));
        badge.setBackground(badgeBg);
        badge.setPadding(dp(16), dp(5), dp(16), dp(5));
        LinearLayout.LayoutParams badgeParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        badgeParams.gravity = Gravity.CENTER_HORIZONTAL;
        badgeParams.topMargin = dp(8);
        layout.addView(badge, badgeParams);

        // Flexible bottom spacer
        View bottomSpacer = new View(this);
        layout.addView(bottomSpacer, new LinearLayout.LayoutParams(1, 0, 1.15f));

        // Sleek horizontal loading bar anchored near bottom
        ProgressBar loader = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        loader.setIndeterminate(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            loader.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#FF921C")));
        }
        LinearLayout.LayoutParams loaderParams = new LinearLayout.LayoutParams(dp(156), dp(8));
        loaderParams.gravity = Gravity.CENTER_HORIZONTAL;
        loaderParams.bottomMargin = dp(10);
        layout.addView(loader, loaderParams);

        TextView sub = new TextView(this);
        sub.setText(APP_SUBTITLE);
        sub.setGravity(Gravity.CENTER);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        sub.setTextColor(Color.parseColor("#64748B"));
        LinearLayout.LayoutParams subParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subParams.gravity = Gravity.CENTER_HORIZONTAL;
        layout.addView(sub, subParams);

        return layout;
    }

    private LinearLayout buildErrorView() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.WHITE);
        layout.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        layout.setPadding(dp(32), dp(32), dp(32), dp(32));

        ImageView logoImg = new ImageView(this);
        logoImg.setImageResource(R.drawable.splash_logo);
        LinearLayout.LayoutParams imgParams = new LinearLayout.LayoutParams(dp(84), dp(84));
        imgParams.bottomMargin = dp(20);
        layout.addView(logoImg, imgParams);

        TextView title = new TextView(this);
        title.setText("Sem conexão no momento");
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.parseColor("#1F2937"));
        layout.addView(title);

        TextView desc = new TextView(this);
        desc.setText("Verifique sua internet ou aguarde alguns segundos enquanto o servidor inicia.");
        desc.setGravity(Gravity.CENTER);
        desc.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        desc.setTextColor(Color.parseColor("#6B7280"));
        LinearLayout.LayoutParams descParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        descParams.topMargin = dp(8);
        descParams.bottomMargin = dp(24);
        layout.addView(desc, descParams);

        Button retryBtn = new Button(this);
        retryBtn.setText("Tentar novamente");
        retryBtn.setAllCaps(false);
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#FF921C"));
        bg.setCornerRadius(dp(12));
        retryBtn.setBackground(bg);
        retryBtn.setPadding(dp(28), dp(12), dp(28), dp(12));
        retryBtn.setOnClickListener(v -> {
            errorView.setVisibility(View.GONE);
            topProgress.setVisibility(View.VISIBLE);
            webView.loadUrl(APP_URL);
        });
        layout.addView(retryBtn);

        return layout;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clipData = data.getClipData();
                if (clipData != null) {
                    results = new Uri[clipData.getItemCount()];
                    for (int i = 0; i < clipData.getItemCount(); i++) {
                        results[i] = clipData.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String deepUrl = resolveDeepLinkUrl(intent);
        if (deepUrl != null && webView != null) {
            webView.loadUrl(deepUrl);
            return;
        }
        if (intent != null && intent.getBooleanExtra("open_notifications", false)) {
            if (webView != null && firstLoadFinished) {
                webView.evaluateJavascript("window.onGesteOpenNotifications && window.onGesteOpenNotifications();", null);
            } else {
                pendingOpenNotifications = true;
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == NOTIF_PERMISSION_REQUEST_CODE) {
            boolean granted = grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            NotificationHelper.setEnabled(this, granted);
            notifyJsPermissionState(granted);
            if (granted) {
                Toast.makeText(this, "Notificações ativadas! Você receberá alertas de vendas e mensagens.", Toast.LENGTH_SHORT).show();
            } else {
                Toast.makeText(this, "Permissão de notificações não concedida.", Toast.LENGTH_SHORT).show();
            }
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private void notifyJsPermissionState(final boolean enabled) {
        if (webView == null) return;
        runOnUiThread(() -> webView.evaluateJavascript(
                "window.onGesteNotificationPermissionChanged && window.onGesteNotificationPermissionChanged(" + enabled + ");",
                null
        ));
    }

    private class GesteAndroidBridge {
        @JavascriptInterface
        public boolean isNativeAndroid() {
            return true;
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return NotificationHelper.hasSystemPermission(MainActivity.this);
        }

        @JavascriptInterface
        public boolean isNotificationsEnabled() {
            return NotificationHelper.isEnabled(MainActivity.this);
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33) {
                    if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, NOTIF_PERMISSION_REQUEST_CODE);
                        return;
                    }
                }
                boolean permitted = NotificationHelper.hasSystemPermission(MainActivity.this);
                NotificationHelper.setEnabled(MainActivity.this, permitted);
                notifyJsPermissionState(permitted);
                if (permitted) {
                    Toast.makeText(MainActivity.this, "Alertas de vendas e mensagens ativados no celular!", Toast.LENGTH_SHORT).show();
                } else {
                    Toast.makeText(MainActivity.this, "Ative as notificações nas configurações do Android para o GESTE Gestão.", Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void setNotificationsEnabled(boolean enabled) {
            runOnUiThread(() -> {
                if (enabled) {
                    requestNotificationPermission();
                } else {
                    NotificationHelper.setEnabled(MainActivity.this, false);
                    notifyJsPermissionState(false);
                    Toast.makeText(MainActivity.this, "Alertas no celular desativados.", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void setWatchedCompanyCnpj(String cnpj) {
            NotificationHelper.setWatchedCnpj(MainActivity.this, cnpj);
        }

        @JavascriptInterface
        public void showNotification(String id, String title, String body, String type) {
            NotificationHelper.showNotification(MainActivity.this, id, title, body, type);
        }
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        );
    }
}
