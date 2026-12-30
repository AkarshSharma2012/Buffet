package buffet.remote;

import android.os.SystemClock;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Proxy;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The sealed connection to Buffet. The other side is src/phone.js. */
public final class Link {
  /** Buffet answered, but does not let this phone in. */
  public static final class Refused extends IOException {
    Refused() { super("refused"); }
  }

  /** Whatever answered was not Buffet, so nothing was done with the message. */
  private static final class Other extends IOException {
    Other(String text) { super(text); }
  }

  // The only addresses a message may go to besides the one the person chose. The other sides are src/away.js and src/cloud.js.
  private static final String TUNNEL = "https://(?:[a-z0-9-]+\\.trycloudflare\\.com|[a-z0-9-]+\\.[a-z0-9-]+\\.workers\\.dev)", BOARD = "https://ntfy.sh/";
  private static final int PORT = 8770, MOST = 4_000_000;
  private final String id;
  private final byte[] key;
  private String address, away, session = "";
  private long n, clock, heard, triedHome = -60000, looked = -60000;
  private boolean out;

  public Link(String address, String away, String id, String key) {
    this.address = address;
    this.away = away.matches(TUNNEL) ? away : "";
    this.id = id;
    this.key = Base64.decode(key, Base64.NO_WRAP);
  }

  /** Where Buffet can be reached from other networks, or nothing. */
  public synchronized String away() { return away; }

  /** Trades the code on the computer's screen for a key of this phone's own: {id, key, name, computer}. */
  public static JSONObject pair(String address, String code, String name) throws IOException, GeneralSecurityException, JSONException {
    byte[] key = codeKey(code);
    // A fresh key pair on both sides, so finding out the code later does not open a recorded pairing.
    KeyPairGenerator maker = KeyPairGenerator.getInstance("EC");
    maker.initialize(new ECGenParameterSpec("secp256r1"));
    KeyPair mine = maker.generateKeyPair();
    String pub = Base64.encodeToString(mine.getPublic().getEncoded(), Base64.NO_WRAP);
    JSONObject got = post(address, new JSONObject().put("pair", 2).put("pub", pub).put("box", seal(key, "pair|" + pub, new JSONObject().put("name", name))), 5000, false);
    String theirs = got.getString("pub");
    KeyAgreement meet = KeyAgreement.getInstance("ECDH");
    meet.init(mine.getPrivate());
    meet.doPhase(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(decode(theirs))), true);
    return unseal(hmac(key, meet.generateSecret()), "paired|" + pub + "|" + theirs, got.getString("box"));
  }

  /** Asks the local network which computers show a code right now: [{name, address}]. */
  public static JSONArray find() throws JSONException {
    JSONArray found = new JSONArray();
    Set<String> seen = new HashSet<String>();
    byte[] ask = "buffet?".getBytes(StandardCharsets.UTF_8);
    try (DatagramSocket socket = new DatagramSocket()) {
      socket.setBroadcast(true);
      socket.setSoTimeout(150);
      List<InetAddress> everyone = new ArrayList<InetAddress>();
      everyone.add(InetAddress.getByName("255.255.255.255"));
      for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces()))
        if (n.isUp() && !n.isLoopback()) for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getBroadcast() != null) everyone.add(a.getBroadcast());
      for (int go = 0; go < 6; go++) {
        if (go % 3 == 0) for (InetAddress to : everyone) {
          // One network that cannot be reached must not stop the others.
          try { socket.send(new DatagramPacket(ask, ask.length, to, PORT)); } catch (IOException e) { /* try the next */ }
        }
        try {
          while (true) {
            DatagramPacket p = new DatagramPacket(new byte[512], 512);
            socket.receive(p);
            String address = p.getAddress().getHostAddress();
            JSONObject said;
            try { said = new JSONObject(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8)); } catch (JSONException e) { continue; }
            String name = said.optString("name");
            if (said.optInt("port", PORT) != PORT) address += ":" + said.optInt("port");
            if (said.optInt("buffet") == 2 && found.length() < 8 && seen.add(name)) found.put(new JSONObject().put("name", name).put("address", address));
          }
        } catch (SocketTimeoutException e) { /* nobody else for now */ }
        if (found.length() > 0 && go > 1) break;
      }
    } catch (IOException e) { /* no network: nothing found */ }
    return found;
  }

  public synchronized JSONObject ask(JSONObject value) throws IOException, GeneralSecurityException, JSONException {
    // Asking what is going on twice does no harm. Everything else must never happen twice.
    boolean harmless = "state".equals(value.optString("op")) || "suggest".equals(value.optString("op"));
    // Buffet says "again" without doing anything when it has restarted since the last message, so trying once more is safe.
    for (int go = 0; go < 3; go++) {
      String was = session;
      value.put("session", session).put("n", ++n).put("at", clock + SystemClock.elapsedRealtime() - heard);
      String box = seal(key, "ask|" + id, value);
      JSONObject answer = unseal(key, "answer|" + id + "|" + box.substring(0, 16), send(new JSONObject().put("id", id).put("box", box), harmless).getString("box"));
      if (!answer.optBoolean("again")) {
        if (answer.has("away")) {
          String told = answer.getString("away");
          away = told.matches(TUNNEL) ? told : "";
          answer.remove("away");
        }
        return answer;
      }
      session = answer.getString("session");
      n = Math.max(n, answer.getLong("n"));
      clock = answer.optLong("time");
      heard = SystemClock.elapsedRealtime();
      // Buffet already has this very message: something on the way delivered it twice. Sending a new one would repeat it.
      if (!harmless && session.equals(was) && !answer.optBoolean("late")) throw new IOException("already delivered");
    }
    throw new IOException("no session");
  }

  /** Tries the home network first, then the tunnel, and stays with what works. */
  private JSONObject send(JSONObject body, boolean harmless) throws IOException, GeneralSecurityException, JSONException {
    if (away.isEmpty()) return post(address, body, 5000, false);
    long time = SystemClock.elapsedRealtime();
    // Once a minute it looks whether the phone is home again.
    boolean homeFirst = !out || time - triedHome > 60000;
    IOException last = null;
    for (int go = 0; go < 2; go++) {
      boolean home = homeFirst == (go == 0);
      if (home) triedHome = time;
      try {
        JSONObject got = post(home ? address : away, body, home ? 1500 : 8000, true);
        if (!got.has("box")) throw new Other("not Buffet");
        out = !home;
        return got;
      } catch (Refused e) {
        // Another computer's Buffet can have the home address by now, so this only counts when the other way fails too.
        last = e;
      } catch (Other e) {
        if (last == null) last = e;
      } catch (IOException e) {
        // The message may have arrived, and only its answer got lost.
        if (!harmless) { out = home; throw e; }
        if (last == null) last = e;
      }
    }
    // The address of a relay of one's own never changes, so there is nothing to look up.
    if (harmless && !away.endsWith(".workers.dev") && time - looked > 30000) {
      looked = time;
      String fresh = lookUp();
      if (!fresh.isEmpty()) {
        // Kept only once it answers, because it may be an older one that is gone too.
        JSONObject got = post(fresh, body, 8000, true);
        away = fresh;
        out = true;
        return got;
      }
    }
    throw last;
  }

  /** The newest tunnel address Buffet left for this phone. Only Buffet can write one that opens with the key. */
  private String lookUp() {
    String best = "";
    long newest = 0;
    try {
      HttpURLConnection c = board(key, "away", "/json?poll=1&since=12h", 12000);
      try {
        if (c.getResponseCode() != 200) return "";
        for (String line : read(c).split("\n")) {
          try {
            JSONObject note = unseal(key, "away|" + id, new JSONObject(line).optString("message"));
            // Not the one that just failed: a computer whose clock was ahead has given an old address the newest time.
            if (note.getLong("at") > newest && note.getString("url").matches(TUNNEL) && !note.getString("url").equals(away)) {
              newest = note.getLong("at");
              best = note.getString("url");
            }
          } catch (GeneralSecurityException | JSONException e) { /* not from Buffet */ }
        }
      } finally {
        c.disconnect();
      }
    } catch (IOException | GeneralSecurityException e) { /* no network: nothing new */ }
    return best;
  }

  /** What Buffet left for this phone on ntfy.sh, under a name only the two can work out. */
  static HttpURLConnection board(String key, String what, String rest, int silence) throws IOException, GeneralSecurityException { return board(decode(key), what, rest, silence); }

  private static HttpURLConnection board(byte[] key, String what, String rest, int silence) throws IOException, GeneralSecurityException {
    StringBuilder topic = new StringBuilder("buffet-");
    for (byte b : hmac(key, what.getBytes(StandardCharsets.UTF_8))) topic.append(String.format("%02x", b));
    HttpURLConnection c = open(BOARD + topic.substring(0, 47) + rest, 8000);
    c.setReadTimeout(silence);
    return c;
  }

  static JSONObject alert(String id, String key, String box) throws GeneralSecurityException, JSONException { return unseal(decode(key), "alert|" + id, box); }

  static byte[] codeKey(String code) throws GeneralSecurityException {
    // Slow on purpose, so nobody can try all codes while one is valid.
    String text = code.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "").replace('O', '0').replaceAll("[IL]", "1");
    PBEKeySpec spec = new PBEKeySpec(text.toCharArray(), "buffet-phone-2".getBytes(StandardCharsets.UTF_8), 300000, 256);
    return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
  }

  private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
  }

  private static byte[] decode(String text) throws GeneralSecurityException {
    try {
      return Base64.decode(text, Base64.NO_WRAP);
    } catch (IllegalArgumentException e) {
      throw new GeneralSecurityException(e);
    }
  }

  private static Cipher cipher(int mode, byte[] key, byte[] iv, String about) throws GeneralSecurityException {
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
    c.updateAAD(about.getBytes(StandardCharsets.UTF_8));
    return c;
  }

  private static String seal(byte[] key, String about, JSONObject value) throws GeneralSecurityException {
    byte[] iv = new byte[12];
    new SecureRandom().nextBytes(iv);
    byte[] text = cipher(Cipher.ENCRYPT_MODE, key, iv, about).doFinal(value.toString().getBytes(StandardCharsets.UTF_8));
    byte[] all = Arrays.copyOf(iv, iv.length + text.length);
    System.arraycopy(text, 0, all, iv.length, text.length);
    return Base64.encodeToString(all, Base64.NO_WRAP);
  }

  private static JSONObject unseal(byte[] key, String about, String box) throws GeneralSecurityException, JSONException {
    byte[] all = decode(box);
    if (all.length < 28) throw new GeneralSecurityException("short");
    byte[] text = cipher(Cipher.DECRYPT_MODE, key, Arrays.copyOf(all, 12), about).doFinal(all, 12, all.length - 12);
    return new JSONObject(new String(text, StandardCharsets.UTF_8));
  }

  private static HttpURLConnection open(String url, int wait) throws IOException {
    // At home nothing may sit in between. Away, the phone's own proxy may be the only way out.
    HttpURLConnection c = (HttpURLConnection) (url.startsWith("https:") ? new URL(url).openConnection() : new URL(url).openConnection(Proxy.NO_PROXY));
    c.setConnectTimeout(wait);
    c.setReadTimeout(12000);
    c.setInstanceFollowRedirects(false);
    // Without this, Android names the phone's model.
    c.setRequestProperty("User-Agent", "Buffet");
    return c;
  }

  private static String read(HttpURLConnection c) throws IOException {
    ByteArrayOutputStream all = new ByteArrayOutputStream();
    try (InputStream in = c.getInputStream()) {
      byte[] part = new byte[16384];
      for (int k; (k = in.read(part)) > 0; ) {
        all.write(part, 0, k);
        if (all.size() > MOST) throw new IOException("too long");
      }
    }
    return new String(all.toByteArray(), StandardCharsets.UTF_8);
  }

  private static JSONObject post(String address, JSONObject body, int wait, boolean named) throws IOException {
    boolean far = address.matches(TUNNEL);
    String url = address;
    if (!far) {
      String host = address.trim().replaceFirst("^https?://", "").replaceFirst("/.*$", "");
      if (host.isEmpty()) throw new Other("no address");
      if (!host.matches(".*:\\d+")) host += ":" + PORT;
      url = "http://" + host;
    }
    HttpURLConnection c = open(url + "/buffet", wait);
    try {
      c.setDoOutput(true);
      c.setRequestProperty("Content-Type", "application/json");
      byte[] out = body.toString().getBytes(StandardCharsets.UTF_8);
      c.setFixedLengthStreamingMode(out.length);
      try {
        c.connect();
      } catch (IOException e) {
        throw new Other("not reachable");
      }
      try (OutputStream o = c.getOutputStream()) {
        o.write(out);
      }
      int code = c.getResponseCode();
      // `named`: this Buffet is known to name itself, so a refusal without the name comes from something else.
      if (code == 403 && (!named || c.getHeaderField("X-Buffet") != null)) throw new Refused();
      if (code != 200) throw new Other("status " + code);
      try {
        return new JSONObject(read(c));
      } catch (JSONException e) {
        throw new Other("not Buffet");
      }
    } finally {
      c.disconnect();
    }
  }
}
