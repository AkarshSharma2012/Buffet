package buffet.remote;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the page in assets. The key stays in the app's private storage and never reaches the page. */
public final class MainActivity extends Activity {
  // Not a real address. Every request the page makes is answered from the assets below.
  private static final String SITE = "https://buffet.invalid/";
  // The only pages outside the app that it opens: pull requests. The page shows what agents write, so nothing else may
  // pass. Letters and digits are spelled out, because on Android \w and \d also take those of other alphabets.
  private static final String PULL = "https://github\\.com/[A-Za-z0-9_-]+/(?!\\.\\.?/)[A-Za-z0-9_.-]+/pull/[0-9]{1,9}";
  // One at a time, because Buffet only accepts messages in the order they were numbered.
  private final ExecutorService work = Executors.newSingleThreadExecutor();
  private final ExecutorService search = Executors.newSingleThreadExecutor();
  private SharedPreferences saved;
  private WebView web;
  private volatile Link link;
  private PermissionRequest camera;
  // A code that came with a buffet: link, until the page has read it.
  private volatile String scan = "";
  // What an alert was about, until the page has read it.
  private volatile String go = "";

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    saved = getSharedPreferences("buffet", MODE_PRIVATE);
    connect();
    Alerts.sync(this);
    // Opened again from the list of recent apps, it gets the link of back then once more.
    if (state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) take(getIntent());
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.back));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setAllowContentAccess(false);
    s.setTextZoom(Math.round(100 * getResources().getConfiguration().fontScale));
    web.setWebViewClient(new WebViewClient() {
      // Nothing an agent writes may open a page in here, or load anything from outside.
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, String url) { return true; }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString(), name = url.startsWith(SITE) ? url.substring(SITE.length()) : "";
        String type = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : name.endsWith(".webp") ? "image/webp" : name.endsWith(".woff2") ? "font/woff2" : "text/plain";
        InputStream file = new ByteArrayInputStream(new byte[0]);
        try {
          if (name.matches("[a-z-]+\\.[a-z0-9]+")) file = getAssets().open(name);
        } catch (IOException e) { /* an empty answer */ }
        return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, file);
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      // The camera, for scanning, and nothing else. Pictures never leave the page.
      @Override
      public void onPermissionRequest(PermissionRequest request) {
        camera = request;
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) allow(true);
        else requestPermissions(new String[] {Manifest.permission.CAMERA}, 1);
      }
    });
    web.addJavascriptInterface(new Bridge(), "Native");
    setContentView(web);
    web.loadUrl(SITE + "index.html");
  }

  private void allow(boolean yes) {
    PermissionRequest request = camera;
    camera = null;
    if (request == null) return;
    for (String what : request.getResources())
      if (yes && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(what)) {
        request.grant(new String[] {what});
        return;
      }
    request.deny();
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] names, int[] answers) {
    if (code != 1) { woke(); return; }
    allow(answers.length > 0 && answers[0] == PackageManager.PERMISSION_GRANTED);
  }

  private void take(Intent intent) {
    String about = intent == null ? null : intent.getStringExtra("go");
    // Any app can send this, and all it does is open a chat or a task.
    if (about != null && about.matches("(chat|task):[A-Za-z0-9.]{1,20}")) go = about;
    if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) scan = intent.getData().toString();
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    take(intent);
    if (!scan.isEmpty() || !go.isEmpty()) web.evaluateJavascript("opened()", null);
  }

  /** Asks for what still keeps alerts away. Android has its own screen for each. */
  private void permit(String what) {
    Uri me = Uri.parse("package:" + getPackageName());
    String notify = "android.permission.POST_NOTIFICATIONS";
    Intent i = null;
    if ("notifications".equals(what)) {
      // After two refusals Android does not ask any more, and then its settings are the way.
      if (Build.VERSION.SDK_INT >= 33 && (!saved.getBoolean("asked", false) || shouldShowRequestPermissionRationale(notify))) {
        saved.edit().putBoolean("asked", true).apply();
        requestPermissions(new String[] {notify}, 2);
        return;
      }
      i = new Intent("android.settings.APP_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE", getPackageName());
    } else if ("battery".equals(what)) i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, me);
    else if ("screen".equals(what)) i = new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", me);
    try { if (i != null) startActivity(i); } catch (RuntimeException e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); }
  }

  private void woke() { web.evaluateJavascript("window.woke&&woke()", null); }

  private void connect() {
    String id = saved.getString("id", null), key = saved.getString("key", null);
    link = id == null || key == null ? null : new Link(saved.getString("address", ""), saved.getString("away", ""), id, key);
  }

  private JSONObject run(String op, JSONObject value) throws IOException, GeneralSecurityException, JSONException {
    switch (op) {
      case "opened": {
        String text = scan, about = go;
        scan = go = "";
        return new JSONObject().put("text", text).put("go", about);
      }
      case "open": {
        String url = value.optString("url");
        boolean ok = url.matches(PULL);
        try {
          if (ok) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (RuntimeException e) { ok = false; /* there is no browser */ }
        return new JSONObject().put("ok", ok);
      }
      case "about":
        return new JSONObject().put("paired", link != null).put("address", saved.getString("address", "")).put("computer", saved.getString("computer", "")).put("name", saved.getString("name", "")).put("blocked", Alerts.blocked(this));
      case "alerts": {
        if (link == null) throw new Link.Refused();
        JSONObject on = link.ask(value.put("op", op));
        saved.edit().putBoolean("calls", on.getBoolean("calls")).putBoolean("updates", on.getBoolean("updates")).commit();
        Alerts.sync(this);
        return on.put("blocked", Alerts.blocked(this));
      }
      case "allow":
        permit(Alerts.blocked(this));
        return new JSONObject();
      case "find":
        return new JSONObject().put("found", Link.find());
      case "pair": {
        String address = value.getString("address").trim();
        JSONObject got = Link.pair(address, value.getString("code"), Build.MODEL);
        saved.edit().putString("address", address).remove("away").remove("calls").remove("updates").remove("alertsSince").remove("alertsHad").putString("id", got.getString("id")).putString("key", got.getString("key")).putString("name", got.getString("name")).putString("computer", got.getString("computer")).commit();
        connect();
        return run("about", value);
      }
      case "address":
        saved.edit().putString("address", value.getString("address").trim()).commit();
        connect();
        return run("about", value);
      case "forget":
        // Tell Buffet when it can be reached. The phone forgets its key either way.
        boolean told = false;
        try {
          if (link != null) { link.ask(new JSONObject().put("op", "leave")); told = true; }
        } catch (IOException | GeneralSecurityException | JSONException e) { /* said below */ }
        saved.edit().clear().commit();
        Alerts.sync(this);
        connect();
        return run("about", value).put("told", told);
      case "state":
      case "say":
      case "suggest":
      case "set":
      case "ring":
        if (link == null) throw new Link.Refused();
        try {
          return link.ask(value.put("op", op));
        } finally {
          // Kept, so the app also finds the computer when it is opened away from home.
          if (!link.away().equals(saved.getString("away", ""))) saved.edit().putString("away", link.away()).apply();
        }
      default:
        throw new JSONException("unknown");
    }
  }

  private final class Bridge {
    @JavascriptInterface
    public void call(final int id, final String op, final String json) {
      Runnable job = new Runnable() {
        @Override
        public void run() { answer(id, op, json); }
      };
      // Not in line behind a message that still waits for the computer.
      if ("open".equals(op) || "allow".equals(op)) runOnUiThread(job);
      else ("find".equals(op) ? search : work).execute(job);
    }

    /** The short buzz under a finger. Android leaves it out when the user turned touch feedback off. */
    @JavascriptInterface
    public void buzz(final String kind) {
      final boolean fresh = Build.VERSION.SDK_INT >= 30;
      final int what = "good".equals(kind) ? (fresh ? 16 : 1) : "bad".equals(kind) ? (fresh ? 17 : 0) : "key".equals(kind) ? 3 : 1;
      runOnUiThread(new Runnable() {
        @Override
        public void run() { web.performHapticFeedback(what); }
      });
    }
  }

  private void answer(int id, String op, String json) {
    String out;
    try {
      out = run(op, new JSONObject(json)).toString();
    } catch (Link.Refused e) {
      out = "{\"error\":\"refused\"}";
    } catch (GeneralSecurityException e) {
      out = "{\"error\":\"strange\"}";
    } catch (Exception e) {
      out = "{\"error\":\"offline\"}";
    }
    // Quoted as a JSON string, so the text cannot end the script.
    final String script = "answer(" + id + "," + JSONObject.quote(out) + ")";
    runOnUiThread(new Runnable() {
      @Override
      public void run() { if (!isDestroyed()) web.evaluateJavascript(script, null); }
    });
  }

  @Override
  public void onBackPressed() {
    web.evaluateJavascript("back()", new ValueCallback<String>() {
      @Override
      public void onReceiveValue(String went) { if (!"true".equals(went)) finish(); }
    });
  }

  @Override
  protected void onPause() { super.onPause(); web.onPause(); }

  @Override
  protected void onResume() { super.onResume(); web.onResume(); woke(); Alerts.hush(this); }

  @Override
  protected void onDestroy() {
    work.shutdown();
    search.shutdown();
    web.destroy();
    super.onDestroy();
  }
}
