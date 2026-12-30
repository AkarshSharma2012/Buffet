package buffet.remote;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** The call: shown over the lock screen while the phone rings. */
public final class CallActivity extends Activity {
  private static CallActivity shown;
  private TextView title, text;

  static void end() { if (shown != null) shown.finish(); }

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    shown = this;
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    FrameLayout all = new FrameLayout(this);
    all.setBackgroundColor(0xff000000);
    all.addView(new Waves(this));
    LinearLayout words = column();
    words.setPadding(dp(28), dp(72), dp(28), 0);
    words.addView(line("Buffet is calling", 15, 0xffa3a3a3, 1));
    words.addView(title = line("", 32, 0xffffffff, 3));
    title.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
    title.setPadding(0, dp(10), 0, dp(10));
    words.addView(text = line("", 17, 0xffd0d0d0, 6));
    all.addView(words, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));
    LinearLayout buttons = new LinearLayout(this);
    buttons.setPadding(dp(20), 0, dp(20), dp(56));
    buttons.addView(button("Later", "×", 0xff262626, 0xffffffff, new View.OnClickListener() {
      @Override
      public void onClick(View v) { later(); }
    }), new LinearLayout.LayoutParams(0, -2, 1));
    buttons.addView(button("Answer", "›", 0xffffffff, 0xff000000, new View.OnClickListener() {
      @Override
      public void onClick(View v) { answer(); }
    }), new LinearLayout.LayoutParams(0, -2, 1));
    all.addView(buttons, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
    setContentView(all);
    fill();
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    fill();
  }

  private void fill() {
    title.setText(getIntent().getStringExtra("title"));
    text.setText(getIntent().getStringExtra("text"));
  }

  private void later() {
    sendBroadcast(new Intent(this, Wake.class).setAction("later").putExtra("alert", alert()));
    finish();
  }

  private String alert() {
    try {
      return new org.json.JSONObject().put("id", String.valueOf(SystemClock.elapsedRealtime())).put("title", getIntent().getStringExtra("title")).put("text", getIntent().getStringExtra("text")).put("go", getIntent().getStringExtra("go")).toString();
    } catch (org.json.JSONException e) { return "{}"; }
  }

  private void answer() {
    startActivity(new Intent(this, MainActivity.class).setAction("open").putExtra("go", getIntent().getStringExtra("go")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    // A locked phone asks for its lock now, and shows the chat after that.
    try { KeyguardManager.class.getMethod("requestDismissKeyguard", Activity.class, Class.forName("android.app.KeyguardManager$KeyguardDismissCallback")).invoke(getSystemService(KEYGUARD_SERVICE), this, null); } catch (Exception e) { /* the person unlocks it */ }
    Alerts.hush(this);
  }

  // Leaving with the back gesture is a Later too.
  @Override
  public void onBackPressed() { later(); }

  @Override
  protected void onDestroy() {
    if (shown == this) shown = null;
    super.onDestroy();
  }

  private int dp(float n) { return Math.round(n * getResources().getDisplayMetrics().density); }

  private LinearLayout column() {
    LinearLayout l = new LinearLayout(this);
    l.setOrientation(LinearLayout.VERTICAL);
    l.setGravity(Gravity.CENTER_HORIZONTAL);
    return l;
  }

  private TextView line(String words, int size, int color, int lines) {
    TextView t = new TextView(this);
    t.setText(words);
    t.setTextSize(size);
    t.setTextColor(color);
    t.setGravity(Gravity.CENTER);
    t.setMaxLines(lines);
    t.setEllipsize(TextUtils.TruncateAt.END);
    return t;
  }

  private View button(String name, String sign, int back, int front, View.OnClickListener tap) {
    LinearLayout l = column();
    TextView round = line(sign, 34, front, 1);
    GradientDrawable shape = new GradientDrawable();
    shape.setShape(GradientDrawable.OVAL);
    shape.setColor(back);
    round.setBackground(shape);
    round.setIncludeFontPadding(false);
    l.addView(round, new LinearLayout.LayoutParams(dp(76), dp(76)));
    TextView under = line(name, 15, 0xffffffff, 1);
    under.setPadding(0, dp(10), 0, 0);
    l.addView(under);
    l.setContentDescription(name);
    l.setOnClickListener(tap);
    return l;
  }

  /** Rings of characters that run outwards from the middle, as from a phone that rings. */
  private static final class Waves extends View {
    private static final char[] SIGNS = {'.', ':', '-', '=', '+', '*', '#'};
    private final Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final char[] one = new char[1];
    private final long began = SystemClock.uptimeMillis();
    private final float step;

    Waves(Context c) {
      super(c);
      step = 13 * getResources().getDisplayMetrics().density;
      pen.setTypeface(Typeface.MONOSPACE);
      pen.setTextSize(step);
      pen.setTextAlign(Paint.Align.CENTER);
    }

    @Override
    protected void onDraw(Canvas g) {
      float t = (SystemClock.uptimeMillis() - began) / 1000f, midX = getWidth() / 2f, midY = getHeight() * .56f, far = getWidth() * .62f;
      for (float y = step; y < getHeight(); y += step) for (float x = step / 2; x < getWidth(); x += step) {
        float d = (float) Math.hypot(x - midX, y - midY) / far;
        if (d > 1) continue;
        // Two rings, and then a pause, like the sound.
        float wave = (float) Math.sin(d * 14 - t * 5), light = Math.max(0, wave) * (1 - d) * (.55f + .45f * (float) Math.sin(t * 2.1));
        if (light < .05f) continue;
        one[0] = SIGNS[Math.min(SIGNS.length - 1, (int) (light * SIGNS.length))];
        pen.setColor(0xffffff | Math.round(40 + 190 * light) << 24);
        g.drawText(one, 0, 1, x, y, pen);
      }
      // Fifteen pictures a second look like characters and keep the phone cool.
      postInvalidateDelayed(66);
    }
  }
}
