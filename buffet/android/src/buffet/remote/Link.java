package buffet.remote;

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
    // A fresh key pair on both sides, so finding out the code later does not open a recorded pairing.
    KeyPairGenerator maker = KeyPairGenerator.getInstance("EC");
    maker.initialize(new ECGenParameterSpec("secp256r1"));
    KeyPair mine = maker.generateKeyPair();
    String pub = Base64.encodeToString(mine.getPublic().getEncoded(), Base64.NO_WRAP);
    JSONObject got = post(address, new JSONObject().put("pair", 2).put("pub", pub).put("box", seal(key, "pair|" + pub, new JSONObject().put("name", name))));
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
    // Buffet says "again" without doing anything when it has restarted since the last message, so trying once more is safe.
    for (int go = 0; go < 3; go++) {
      String box = seal(key, "ask|" + id, value.put("session", session).put("n", ++n));
      JSONObject answer = unseal(key, "answer|" + id + "|" + box.substring(0, 16), post(address, new JSONObject().put("id", id).put("box", box)).getString("box"));
      if (!answer.optBoolean("again")) return answer;
      session = answer.getString("session");
      n = Math.max(n, answer.getLong("n"));
    }
    throw new IOException("no session");
  }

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

  private static JSONObject post(String address, JSONObject body) throws IOException, JSONException {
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
      return new JSONObject(new String(all.toByteArray(), StandardCharsets.UTF_8));
    } finally {
      c.disconnect();
    }
  }
}
