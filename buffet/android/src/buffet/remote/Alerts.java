package buffet.remote;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import org.json.JSONException;
import org.json.JSONObject;

/** Waits for alerts from Buffet while the app is closed, and rings. The other side is src/alerts.js. */
public final class Alerts extends Service {
  private static final String LINK = "link", CALLS = "calls", UPDATES = "updates", MISSED = "missed";
  private static final int HERE = 1, CALL = 2, RINGS = 45000, LATE = 180;
  // ntfy.sh says something every 45 seconds, so a connection that is silent for longer is gone.
  private static final int SILENCE = 100000, CHECK = 15 * 60000;
  static volatile Alerts live;
  private static final Handler main = new Handler(Looper.getMainLooper());
  private static Runnable giveUp;
  private volatile boolean running;
  private volatile HttpURLConnection line;
  private volatile long heard;
  private final Object nap = new Object();
  private boolean skip;
  private ConnectivityManager.NetworkCallback networks;

  static SharedPreferences saved(Context c) { return c.getSharedPreferences("buffet", MODE_PRIVATE); }

  static boolean wanted(Context c) {
    SharedPreferences s = saved(c);
    return s.getString("key", null) != null && (s.getBoolean("calls", false) || s.getBoolean("updates", false));
  }

  /** Starts or stops waiting, as the person chose. */
  static void sync(Context c) {
    Intent i = new Intent(c, Alerts.class);
    if (!wanted(c)) {
      c.stopService(i);
      alarm(c, false);
      hush(c);
      return;
    }
    alarm(c, true);
    Alerts now = live;
    if (now != null) { now.check(); return; }
    // Android may not allow it from the background right now. The alarm tries again.
    try { Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i); } catch (Exception e) { /* later */ }
  }

  // Wakes the phone now and then, because a connection can die without a word while it sleeps.
  private static void alarm(Context c, boolean on) {
    AlarmManager m = (AlarmManager) c.getSystemService(ALARM_SERVICE);
    PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Wake.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    if (on) m.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + CHECK, p);
    else m.cancel(p);
  }

  @Override
  public IBinder onBind(Intent intent) { return null; }

  @Override
  public void onCreate() {
    super.onCreate();
    channels(this);
    startForeground(HERE, builder(this, LINK).setContentTitle("Waiting for Buffet").setContentIntent(open(this, "", 1)).setShowWhen(false).build());
    live = this;
    running = true;
    networks = new ConnectivityManager.NetworkCallback() {
      @Override
      public void onAvailable(Network n) { redial(); }
    };
    ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerNetworkCallback(new NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), networks);
    new Thread("alerts") {
      @Override
      public void run() { listen(); }
    }.start();
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int id) { return START_STICKY; }

  @Override
  public void onDestroy() {
    running = false;
    if (live == this) live = null;
    try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(networks); } catch (RuntimeException e) { /* it was not there */ }
    redial();
    super.onDestroy();
  }

  void check() { if (SystemClock.elapsedRealtime() - heard > SILENCE) redial(); }

  private void redial() {
    // Closing a connection can take a moment, and this may be the main thread.
    final HttpURLConnection was = line;
    if (was != null) new Thread() {
      @Override
      public void run() { was.disconnect(); }
    }.start();
    synchronized (nap) { skip = true; nap.notifyAll(); }
  }

  private void listen() {
    int tries = 0;
    while (running) {
      SharedPreferences s = saved(this);
      String id = s.getString("id", null), key = s.getString("key", null);
      if (id == null || key == null) { stopSelf(); return; }
      synchronized (nap) { skip = false; }
      try {
        // What came while the phone was off comes now. The first time there is nothing to catch up on.
        long since = s.getLong("alertsSince", 0);
        if (since == 0) s.edit().putLong("alertsSince", since = System.currentTimeMillis() / 1000).commit();
        HttpURLConnection c = line = Link.board(key, "alerts", "/json?since=" + since, SILENCE);
        try {
          if (c.getResponseCode() != 200) throw new IOException("status");
          BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
          for (String text; running && (text = in.readLine()) != null; ) {
            heard = SystemClock.elapsedRealtime();
            tries = 0;
            if (text.length() < 10000) take(id, key, text);
          }
        } finally {
          line = null;
          c.disconnect();
        }
      } catch (IOException | GeneralSecurityException | RuntimeException e) { /* again below */ }
      synchronized (nap) {
        // A network that just came back is worth a try at once, but never more than one a second.
        long wait = Math.min(300000, 2000L << Math.min(tries++, 8)), end = SystemClock.elapsedRealtime() + wait;
        try {
          nap.wait(1000);
          for (long left; running && !skip && (left = end - SystemClock.elapsedRealtime()) > 0; ) nap.wait(left);
        } catch (InterruptedException e) { return; }
      }
    }
  }

  private void take(String id, String key, String text) {
    try {
      JSONObject note = new JSONObject(text);
      if (!"message".equals(note.optString("event"))) return;
      JSONObject a = Link.alert(id, key, note.optString("message"));
      SharedPreferences s = saved(this);
      // The same one can come twice: Buffet sends again when it is not sure, and so does ntfy.sh after a new connection.
      String mine = a.getString("id"), had = s.getString("alertsHad", "");
      String[] all = had.split(" ");
      boolean old = Arrays.asList(all).contains(mine);
      if (!old) had = (had + " " + mine).trim();
      if (all.length > 60) had = had.substring(had.indexOf(' ') + 1);
      long sent = note.optLong("time");
      s.edit().putString("alertsHad", had).putLong("alertsSince", Math.max(sent, s.getLong("alertsSince", 0))).commit();
      if (old) return;
      // Long enough to ring, and to say that a call was missed.
      ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "buffet:alert").acquire(RINGS + 5000);
      boolean late = System.currentTimeMillis() / 1000 - sent > LATE;
      if (a.optBoolean("urgent") && s.getBoolean("calls", false)) {
        if (late) missed(this, a); else ring(this, a);
      } else if (s.getBoolean("updates", false)) tell(this, a);
    } catch (GeneralSecurityException | JSONException e) { /* not from Buffet */ }
  }

  static void ring(final Context c, final JSONObject a) {
    channels(c);
    String title = a.optString("title"), text = a.optString("text"), go = a.optString("go");
    Intent screen = new Intent(c, CallActivity.class).putExtra("title", title).putExtra("text", text).putExtra("go", go).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    PendingIntent full = PendingIntent.getActivity(c, 2, screen, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    PendingIntent later = PendingIntent.getBroadcast(c, 3, new Intent(c, Wake.class).setAction("later").putExtra("alert", a.toString()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    final Notification n = builder(c, CALLS).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setCategory(Notification.CATEGORY_CALL).setPriority(Notification.PRIORITY_MAX)
      .setOngoing(true).setContentIntent(full).setFullScreenIntent(full, true)
      .addAction(new Notification.Action.Builder(null, "Later", later).build()).addAction(new Notification.Action.Builder(null, "Answer", open(c, go, 4)).build()).build();
    // Rings until someone does something.
    n.flags |= Notification.FLAG_INSISTENT;
    main.post(new Runnable() {
      @Override
      public void run() {
        hush(c);
        manager(c).notify(CALL, n);
        giveUp = new Runnable() {
          @Override
          public void run() { hush(c); missed(c, a); }
        };
        main.postDelayed(giveUp, RINGS);
      }
    });
  }

  /** Ends the ringing. */
  static void hush(final Context c) {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      main.post(new Runnable() {
        @Override
        public void run() { hush(c); }
      });
      return;
    }
    if (giveUp != null) main.removeCallbacks(giveUp);
    giveUp = null;
    manager(c).cancel(CALL);
    CallActivity.end();
  }

  static void missed(Context c, JSONObject a) { put(c, a, MISSED); }

  private static void tell(Context c, JSONObject a) { put(c, a, UPDATES); }

  private static void put(Context c, JSONObject a, String channel) {
    channels(c);
    String text = a.optString("text");
    int id = 10 + (a.optString("id").hashCode() & 0xffffff);
    manager(c).notify(id, builder(c, channel).setContentTitle(a.optString("title")).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(open(c, a.optString("go"), id)).build());
  }

  static NotificationManager manager(Context c) { return (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE); }

  private static PendingIntent open(Context c, String go, int code) {
    return PendingIntent.getActivity(c, code, new Intent(c, MainActivity.class).setAction("open").putExtra("go", go).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  // The Android that build.sh compiles against is older than channels, so those go by name.
  private static Notification.Builder builder(Context c, String channel) {
    Notification.Builder b = new Notification.Builder(c).setSmallIcon(R.drawable.mark).setColor(0xff000000);
    try { Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, channel); } catch (Exception e) { throw new IllegalStateException(e); }
    return b;
  }

  static void channels(Context c) {
    channel(c, LINK, "Connection", 1, null, 0);
    channel(c, CALLS, "Calls", 4, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), AudioAttributes.USAGE_NOTIFICATION_RINGTONE);
    channel(c, UPDATES, "Updates", 4, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), AudioAttributes.USAGE_NOTIFICATION);
    channel(c, MISSED, "Missed calls", 2, null, 0);
  }

  private static void channel(Context c, String id, String name, int importance, Uri sound, int usage) {
    try {
      Class<?> kind = Class.forName("android.app.NotificationChannel");
      Object made = kind.getConstructor(String.class, CharSequence.class, int.class).newInstance(id, name, importance);
      kind.getMethod("setSound", Uri.class, AudioAttributes.class).invoke(made, sound, sound == null ? null : new AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
      if (CALLS.equals(id)) kind.getMethod("setVibrationPattern", long[].class).invoke(made, (Object) new long[] {0, 900, 700, 900, 700});
      kind.getMethod("enableVibration", boolean.class).invoke(made, sound != null);
      if (LINK.equals(id)) kind.getMethod("setShowBadge", boolean.class).invoke(made, false);
      NotificationManager.class.getMethod("createNotificationChannel", kind).invoke(manager(c), made);
    } catch (Exception e) { throw new IllegalStateException(e); }
  }

  /** What the person still has to allow before calls can arrive: notifications, battery, screen or nothing. */
  static String blocked(Context c) {
    if (!allowed(c, "areNotificationsEnabled")) return "notifications";
    if (!((PowerManager) c.getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(c.getPackageName())) return "battery";
    if (saved(c).getBoolean("calls", false) && !allowed(c, "canUseFullScreenIntent")) return "screen";
    return "";
  }

  // An Android without the question has nothing to allow either.
  private static boolean allowed(Context c, String question) {
    try { return (Boolean) NotificationManager.class.getMethod(question).invoke(manager(c)); } catch (Exception e) { return true; }
  }
}
