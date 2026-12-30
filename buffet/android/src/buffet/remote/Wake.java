package buffet.remote;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONException;
import org.json.JSONObject;

/** The phone started, the app was updated, the alarm went off, or someone tapped Later. */
public final class Wake extends BroadcastReceiver {
  @Override
  public void onReceive(Context c, Intent intent) {
    if (!"later".equals(intent.getAction())) { Alerts.sync(c); return; }
    Alerts.hush(c);
    try { Alerts.missed(c, new JSONObject(intent.getStringExtra("alert"))); } catch (JSONException | RuntimeException e) { /* nothing to keep */ }
  }
}
