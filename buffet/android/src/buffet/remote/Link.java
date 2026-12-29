package buffet.remote;

import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONException;
import org.json.JSONObject;

/** The sealed connection to Buffet. The other side is src/phone.js. */
public final class Link {
  /** Buffet answered, but does not let this phone in. */
  public static final class Refused extends IOException {
    Refused() { super("refused"); }
  }

  private static final int PORT = 8770, MOST = 4_000_000;
  private final String id;
  private final byte[] key;
  private String address, session = "";
  private long n;

  public Link(String address, String id, String key) {
    this.address = address;
    this.id = id;
    this.key = Base64.decode(key, Base64.NO_WRAP);
  }

  public synchronized void setAddress(String address) { this.address = address; }

  /** Trades the code on the computer's screen for a key of this phone's own: {id, key, name, computer}. */
  public static JSONObject pair(String address, String code, String name) throws IOException, GeneralSecurityException, JSONException {
    byte[] key = codeKey(code);
    String box = seal(key, "pair", new JSONObject().put("name", name));
    return unseal(key, "paired|" + box.substring(0, 16), post(address, new JSONObject().put("pair", 1).put("box", box)));
  }

  public synchronized JSONObject ask(JSONObject value) throws IOException, GeneralSecurityException, JSONException {
    // Buffet says "again" without doing anything when it has restarted since the last message, so trying once more is safe.
    for (int go = 0; go < 3; go++) {
      String box = seal(key, "ask|" + id, value.put("session", session).put("n", ++n));
      JSONObject answer = unseal(key, "answer|" + id + "|" + box.substring(0, 16), post(address, new JSONObject().put("id", id).put("box", box)));
      if (!answer.optBoolean("again")) return answer;
      session = answer.getString("session");
      n = Math.max(n, answer.getLong("n"));
    }
    throw new IOException("no session");
  }

  static byte[] codeKey(String code) throws GeneralSecurityException {
    // HKDF with SHA-256 for one block, as hkdfSync does in Node.
    byte[] text = code.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "").replace('O', '0').replaceAll("[IL]", "1").getBytes(StandardCharsets.UTF_8);
    byte[] first = hmac("buffet-phone-1".getBytes(StandardCharsets.UTF_8), text);
    return hmac(first, "pair\u0001".getBytes(StandardCharsets.UTF_8));
  }

  private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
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
    byte[] all;
    try {
      all = Base64.decode(box, Base64.NO_WRAP);
    } catch (IllegalArgumentException e) {
      throw new GeneralSecurityException(e);
    }
    if (all.length < 28) throw new GeneralSecurityException("short");
    byte[] text = cipher(Cipher.DECRYPT_MODE, key, Arrays.copyOf(all, 12), about).doFinal(all, 12, all.length - 12);
    return new JSONObject(new String(text, StandardCharsets.UTF_8));
  }

  private static String post(String address, JSONObject body) throws IOException, JSONException {
    String host = address.trim().replaceFirst("^https?://", "").replaceFirst("/.*$", "");
    if (host.isEmpty()) throw new IOException("no address");
    if (!host.matches(".*:\\d+")) host += ":" + PORT;
    HttpURLConnection c = (HttpURLConnection) new URL("http://" + host + "/buffet").openConnection(Proxy.NO_PROXY);
    try {
      c.setConnectTimeout(5000);
      c.setReadTimeout(12000);
      c.setInstanceFollowRedirects(false);
      c.setDoOutput(true);
      c.setRequestProperty("Content-Type", "application/json");
      byte[] out = body.toString().getBytes(StandardCharsets.UTF_8);
      c.setFixedLengthStreamingMode(out.length);
      try (OutputStream o = c.getOutputStream()) {
        o.write(out);
      }
      int code = c.getResponseCode();
      if (code == 403) throw new Refused();
      if (code != 200) throw new IOException("status " + code);
      ByteArrayOutputStream all = new ByteArrayOutputStream();
      try (InputStream in = c.getInputStream()) {
        byte[] part = new byte[16384];
        for (int k; (k = in.read(part)) > 0; ) {
          all.write(part, 0, k);
          if (all.size() > MOST) throw new IOException("too long");
        }
      }
      return new JSONObject(new String(all.toByteArray(), StandardCharsets.UTF_8)).getString("box");
    } finally {
      c.disconnect();
    }
  }
}
