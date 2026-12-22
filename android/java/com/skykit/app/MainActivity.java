package com.skykit.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * SkyKit 安卓版：WebView 外壳。
 * 图像处理全部在 WebView 内的 JavaScript 里完成，这里只负责选图和把 ZIP 写进「下载/SkyKit」。
 */
public class MainActivity extends Activity {

    private static final int REQ_FILE = 1001;
    private static final int REQ_STORAGE = 1002;
    private static final String SUBDIR = "SkyKit";

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    private OutputStream outStream;
    private Uri outUri;
    private File outFile;
    private String outName;
    private Uri lastUri;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window w = getWindow();
        w.setStatusBarColor(0xFF0A0E14);
        w.setNavigationBarColor(0xFF0A0E14);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0A0E14);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        web.addJavascriptInterface(new Bridge(), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true; // 应用内没有外链，全部拦下，避免跳走
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择图片"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    toast("没有找到可用的图片选择器");
                    return false;
                }
            }
        });

        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                Uri uri = data.getData();
                if (uri != null) result = new Uri[]{uri};
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_STORAGE) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED
                    && pendingName != null) {
                String name = pendingName;
                pendingName = null;
                beginSave(name);
            } else {
                toast("没有存储权限，无法保存到「下载」");
            }
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private String pendingName;

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    /* ------------------------------------------------------------------ */
    /*  JS 桥                                                              */
    /* ------------------------------------------------------------------ */

    private class Bridge {

        @JavascriptInterface
        public boolean saveBegin(String name) {
            return beginSave(name);
        }

        @JavascriptInterface
        public boolean saveChunk(String base64) {
            try {
                if (outStream == null) return false;
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                outStream.write(bytes);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String saveEnd() {
            try {
                if (outStream == null) return "";
                outStream.flush();
                outStream.close();
                outStream = null;

                if (outUri != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues done = new ContentValues();
                        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        getContentResolver().update(outUri, done, null, null);
                    }
                    lastUri = outUri;
                    return "下载/" + SUBDIR + "/" + outName;
                }
                if (outFile != null) {
                    lastUri = null;
                    return outFile.getAbsolutePath();
                }
                return "";
            } catch (Exception e) {
                return "";
            } finally {
                outUri = null;
                outFile = null;
            }
        }

        @JavascriptInterface
        public void saveAbort() {
            try {
                if (outStream != null) outStream.close();
            } catch (Exception ignored) {
            }
            outStream = null;
            outUri = null;
            outFile = null;
        }

        @JavascriptInterface
        public void shareLast() {
            shareSaved();
        }

        @JavascriptInterface
        public void toast(String msg) {
            MainActivity.this.toast(msg);
        }

        @JavascriptInterface
        public String version() {
            return "1.0.0";
        }
    }

    private boolean beginSave(String name) {
        outName = name == null || name.trim().isEmpty() ? "sky.zip" : name.trim();
        outUri = null;
        outFile = null;
        outStream = null;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, outName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/zip");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + SUBDIR);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                outUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (outUri == null) return false;
                outStream = getContentResolver().openOutputStream(outUri, "w");
                return outStream != null;
            } catch (Exception e) {
                toast("创建文件失败：" + e.getMessage());
                return false;
            }
        }

        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingName = outName;
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
            return false;
        }

        try {
            File dir = new File(Environment.getExternalStoragePublicDirectory(
                    Environment.DIRECTORY_DOWNLOADS), SUBDIR);
            if (!dir.exists() && !dir.mkdirs()) return false;
            outFile = new File(dir, outName);
            outStream = new FileOutputStream(outFile);
            return true;
        } catch (Exception e) {
            toast("创建文件失败：" + e.getMessage());
            return false;
        }
    }

    private void shareSaved() {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("application/zip");
            if (lastUri != null) {
                send.putExtra(Intent.EXTRA_STREAM, lastUri);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(send, "分享资源包"));
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        try {
            if (web != null) {
                web.loadUrl("about:blank");
                web.destroy();
            }
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
