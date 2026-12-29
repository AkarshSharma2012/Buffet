package buffet.remote;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows assets/index.html. The key stays in the app's private storage and never reaches the page. */
public final class MainActivity extends Activity {
  private static final String PAGE = "file:///android_asset/index.html";
  // One at a time, because Buffet only accepts messages in the order they were numbered.
  private final ExecutorService work = Executors.newSingleThreadExecutor();
  private SharedPreferences saved;
  private WebView web;
  private volatile Link link;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    saved = getSharedPreferences("buffet", MODE_PRIVATE);
    connect();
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
        return PAGE.equals(request.getUrl().toString()) ? null : new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
      }
    });
    web.addJavascriptInterface(new Bridge(), "Native");
    setContentView(web);
    web.loadUrl(PAGE);
  }

  private void connect() {
    String id = saved.getString("id", null), key = saved.getString("key", null);
    link = id == null || key == null ? null : new Link(saved.getString("address", ""), id, key);
  }

  private JSONObject run(String op, JSONObject value) throws IOException, GeneralSecurityException, JSONException {
    switch (op) {
      case "about":
        return new JSONObject().put("paired", link != null).put("address", saved.getString("address", "")).put("computer", saved.getString("computer", "")).put("name", saved.getString("name", ""));
      case "pair": {
        String address = value.getString("address").trim();
        JSONObject got = Link.pair(address, value.getString("code"), Build.MODEL);
        saved.edit().putString("address", address).putString("id", got.getString("id")).putString("key", got.getString("key")).putString("name", got.getString("name")).putString("computer", got.getString("computer")).commit();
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
        connect();
        return run("about", value).put("told", told);
      case "state":
      case "say":
        if (link == null) throw new Link.Refused();
        return link.ask(value.put("op", op));
      default:
        throw new JSONException("unknown");
    }
  }

  private final class Bridge {
    @JavascriptInterface
    public void call(final int id, final String op, final String json) {
      work.execute(new Runnable() {
        @Override
        public void run() { answer(id, op, json); }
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
  protected void onResume() { super.onResume(); web.onResume(); }

  @Override
  protected void onDestroy() {
    work.shutdown();
    web.destroy();
    super.onDestroy();
  }
}
