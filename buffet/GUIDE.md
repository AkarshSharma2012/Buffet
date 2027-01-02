# Buffet guide

Details for `/build`, layouts, several machines and sharing. Start with the [README](../README.md).

Install Node 24+, GitHub CLI and jcode on PATH. Run `gh auth login` with issue, branch, PR and checks access. Use `jcode login` for OpenAI and Claude. From this repo in PowerShell or macOS Terminal:

```sh
cd buffet
npm test
npm start
```

Install once with `npm install -g ./buffet` (Node 24+), then run `buffet` from any terminal. Exit and edit `~/.buffet/config.json`. Set `repo` to `owner/disposable-repo` with initialized main, Issues, required CI checks and squash merging enabled. Restart and run `/build Add a JSON palette and a Markdown guide`. Live providers may cost money. Never enter secrets or expose them to PR jobs. Content filtering is heuristic.

- Accounts use IDs like A1 and B2 (R reserved). Use one per provider (`openai`, `claude`). Local calls use jcode's active login. `account` is a display label. Bars show the tightest jcode quota window refreshed each minute when available, otherwise remaining session calls out of `total`. Known positive quotas rank above unknowns. `budget` limits calls per goal, not dollars.
- `maxOpen`, `limit` (default 3) and available agents bound each wave. `reviewers` caps parallel reviews. Keep `requireCI` true. False accepts absent checks after static validation in disposable sandboxes. One JS script, JSON or Markdown file per issue. Only in-process creation receipts qualify. PR numbers and wait times survive restarts locally and are checked against GitHub before new goals. These records reserve capacity, not permission to review or merge. No global multi-controller queue or automatic task resumption. Stale branches use GitHub update-branch, not history rewriting. Review events: `~/.buffet/review-*.log`.
- Tab/click selects. Arrows or dragging a pane body adjusts splits. Ctrl-S stacks, Ctrl-V splits, right click rotates, Ctrl-Z/middle click zooms. `/split ID` or `/stack ID` moves that panel beside or below the focused pane. Drag a header onto the top or bottom half of another pane for the same effect. `/save NAME` and `/layout NAME` persist and recall layouts. Optional `"theme":{"active":46}`, `"fields":{"usage":true,"logs":true}`, `"keys":{"\u000e":"next"}`. Actions: next, stack, split, zoom, left, right, up, down.
- `/stop` or Ctrl-C aborts local work. Ctrl-U clears the prompt. Bracketed paste requires Enter to submit. `/quit` exits. Remote actions already sent cannot be recalled. `/undo NUMBER` writes a reversal directly on main only for locally recorded squash merges with unchanged file hashes. Branch rules may prevent it.

To wait for specific CI jobs, set `"requiredCI":["check:lint","status:tests"]` using your exact GitHub check-run names and commit status contexts. Missing entries block review and merge even if other jobs pass. Names do not authenticate the publisher. Restrict status writers and enforce required checks on GitHub too.

`/reviews` retries outstanding PR reviews from this running session with fresh CI and review checks, using the original remaining goal budget. It cannot restart unpublished tasks or authorize reviews from saved wait times.

Multiple machines can share one repo. Run `/key` on each machine and add the other machines' keys to config as `"peers":{"A1":"BASE64_KEY"}`. `/post GOAL` plans and posts signed issues without building them. On a peer, `/claim NUMBER` checks the signature, expiry (1 hour) and that the issue author has write access, then builds it, gets an independent review and merges through the usual checks. GitHub branch creation ensures only one machine wins each claim. Keys are local to each machine. Never share `claim-key.pem`.

`/pop [ID]`, Ctrl-P or Alt-right-click toggles a floating pane inside the terminal. Drag the header or use arrows to move it. Drag the body to resize. Docking restores the original split. Mouse modifiers depend on your terminal.

## PC app

Buffet for PC (Windows 10 or newer, 64-bit) runs the same Buffet in its own window. It needs `jcode` and Git, like the terminal version, but not Node.js.

1. Run `BuffetSetup.exe`. It installs for you only and needs no administrator. It is not signed, so Windows may say it protected your PC: choose **More info**, then **Run anyway**.
2. Open a project folder. You can also right-click a folder in Explorer and choose **Open with Buffet** (on Windows 11 under **Show more options**).

- **Agents**: talk to the Chief or any agent. Ctrl+click an agent to open it beside the others. Every command works, type `/` to see them, and `@` adds a file.
- **Code**: files, search, and an editor made with Monaco, the editor inside VS Code. Changes that agents make show up at once. If you both changed a file, Buffet asks before it overwrites anything. **Changes** shows what is different, and commits, pushes and pulls. VS Code extensions don't work in it, but Ctrl K can open the project in VS Code.
- **Board**: add tasks, and drag them to pause, continue or repeat them.
- **Browser**: open your local site, point at something, and tell an agent about it.
- **Terminals**: Ctrl+` opens one. The + also starts Claude Code, Codex, Gemini or jcode, if you have them.
- Ctrl K finds files, agents and commands. Ctrl 1 to 6 switch views.

The app and the terminal version share chats, settings and phones in `~/.buffet`. Don't open the same project in both at once. Closing the window stops its agents, and it asks first if one is working.

To build it, run `npm install` and `node build.js` in `buffet/desktop` with Node.js 24 and [NSIS](https://nsis.sourceforge.io) on PATH. The result is `release/BuffetSetup.exe`. It also builds on macOS and Linux. `npm start` runs it without installing.

## Android app

Buffet Remote (Android 8 or newer) controls the Buffet that is open on your computer. Buffet has to stay open, and the phone has to reach the computer: on the same Wi-Fi, from anywhere after `/phone anywhere`, or through a private network such as Tailscale, whose address `/phone` lists too.

1. Open https://akarshsharma2012.github.io/Buffet/ on the phone and install the APK. Android asks to allow apps from the place you opened it from.
2. Type `/phone` in Buffet. If Windows asks, let Node.js use private networks.
3. Tap **Scan** in the app and point the phone at the code. You can also type the 8 characters. Capitals, spaces and dashes don't matter, and the app finds the computer by itself on the same Wi-Fi. A code works once, for 10 minutes. `/phone add` makes another one.

- `/phone anywhere` lets paired phones connect from any network, including mobile data (app 1.5 or later). Pair on the same Wi-Fi first, turn it on, and open the app there once after `/phone` says **Works from anywhere**. Cloudflare can take up to half an hour to set up the address each time Buffet starts. `/phone wifi` turns it off again.
  - It uses a [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/): free, without an account, and without opening your router. Cloudflare promises no uptime for these and means them for testing, so expect an outage now and then. Buffet reconnects by itself.
  - The first time, Buffet downloads Cloudflare's program `cloudflared` into `~/.buffet/cloudflared` and only runs it if its SHA-256 matches the one in `src/away.js`.
  - The tunnel's address changes when Buffet restarts. Buffet leaves the new one, encrypted for each phone, on [ntfy.sh](https://ntfy.sh) under a name only that phone can work out, and the app looks there when it cannot connect.
  - Cloudflare and ntfy.sh see your internet address, times and message sizes, but cannot read, change, repeat or write messages. A message they hold back for over a minute is refused. Pairing never works through the tunnel.
- `/phone cloudflare` is the faster way to connect from anywhere (app 1.6 or later). It sets up a small relay in your own free Cloudflare account, once. The address never changes, so phones can connect as soon as Buffet opens. No domain is needed.
  - Click **Allow** in the browser that opens. If Cloudflare asks you to choose a name for `workers.dev` first, do that and type the command again. After it works, open the app once at home.
  - Buffet runs Cloudflare's `wrangler` through `npx`, and signs it out again when it is done. The relay's code is `src/cloud-worker.js`. Its key is in `~/.buffet/phones.json`.
  - The relay passes on the same encrypted messages, so it can't read or write one. The free plan's 100,000 requests a day are more than two phones use with the app open all day.
  - To remove it, delete the Worker `buffet-…` in the Cloudflare dashboard and the `relay` part of `phones.json`. `/phone anywhere` then uses the quick tunnel again.
- The app can call you (app 1.8 or later). It asks once, and **Settings > Alerts** changes it. **Calls** ring like a phone call when an agent asks you something, fails or is stuck. **Updates** are a notification with a sound when work is done. Both also come while the app is closed and on any network, as long as Buffet is open on the computer. **Try a call** rings the phone after 10 seconds.
  - An alert waits until nobody has used Buffet or the app for a minute, and goes away when you come back first. There is at most one call every 3 minutes; other problems meanwhile come as notifications. A call you don't answer in 45 seconds stays as a missed one.
  - The app keeps one connection to [ntfy.sh](https://ntfy.sh) open, which Android shows as a silent "Waiting for Buffet" notification. Buffet leaves each alert there, encrypted for that phone. ntfy.sh takes 250 messages a day from one network for free. Do Not Disturb silences calls unless you allow Buffet Remote in it.
- `/phone remove NAME` ends the access of one phone, and `/phone off` lets none connect. Nothing listens until the first `/phone`. After that, paired phones can connect whenever Buffet is open.
- A paired phone can send messages and commands like you can, so agents it steers can edit files and run commands. Remove a phone you lose. Pairing, sharing, API keys and quitting only work on the computer.
- Buffet listens on port 8770. Each phone has its own key, and every message is encrypted and signed with it (AES-256-GCM), so others on the network cannot read, change or repeat one. Keys are in `~/.buffet/phones.json`. The code goes through a slow key derivation (PBKDF2) and a fresh key exchange (ECDH), and 50 wrong tries end it. While a code is on the screen, Buffet tells apps on the network that ask for it the computer's name.
- With several Buffet windows, the first one that turns phones on is the one they see.
- The app has four tabs (since 1.7):
  - **Agents** lists everyone with what they are doing, or what they said last. Tap one to open its chat, hold it to change its model, effort or job. **+** starts something new, and the button beside it opens the settings.
  - **Tasks** is the board. Tap a task to read all of it, give it to someone else, run it again or drop it.
  - **Activity** is the log and the pull requests. A pull request opens in your browser.
  - **Usage** shows what your plans have left, the graphs, and what each agent used today.
- Swipe to the right to leave a chat. Typing `/` in one offers the same commands as Buffet's own prompt.
- App 1.7 also works with an older Buffet from the time of 1.3 or later. Only the team chat, the last messages and the full text of tasks are missing then.
- App versions before 1.1 can't pair with this Buffet. Phones that are already paired stay paired.
- The Earth is NASA's Black Marble night image. The Geist fonts are under the SIL Open Font License, and jsQR, which reads the code, is under the Apache License 2.0.
- `android/build.sh` builds the APK. Its first lines say what it needs. There is no Gradle project. The screens are in `android/ui`: `src` is Buffet's own code, and `vendor` holds ready-made components from beUI, Evil Charts, Board UI and ui-lab (all MIT, licenses beside them, changes marked with "Buffet"). For a new version, raise both version numbers in `AndroidManifest.xml`, save the APK as `site/buffet-remote.apk`, and update the version in `site/index.html`. GitHub Pages serves the `gh-pages` branch, so publish with `git push origin $(git subtree split --prefix buffet/site):gh-pages`.

## Optional sharing

Never share subscription logins. Sign in separately on your own machines. For teams, run `node src/relay.js` (loopback 8765) and separately `node src/share.js` (broker, loopback 8766) on always-on infrastructure behind private HTTPS proxies without request logging. Set `relay` and `broker` URLs in both client configs. Relay sees ciphertext. Broker sees prompts and holds the team key. Restarts invalidate pending invitations or grants.

Supply broker environment via secret manager: `TEAM_URL` (trusted HTTPS chat completions endpoint), `TEAM_KEY` (set a provider-side spending limit), `MODEL_openai`, `MODEL_claude`, `BUFFET_ADMIN` (32 random bytes encoded unpadded base64url). Supply the same admin secret only to giver. Receiver needs a separate persistent `BUFFET_VAULT` key in the same format. Never put keys in config.

`/share give A1` selects that provider on the team gateway, not the giver's login. The single-use ten-minute code displays for 30 seconds. `/share add CODE` stores one encrypted grant on receiver. Set `"shared":true` on the corresponding receiver account and restart. Each grant permits ten calls. Giver can disconnect. `/share list` on giver shows device fingerprints and remaining calls. `/share revoke` blocks all future grant calls, not in-flight requests.

## Validation scope

`npm test` is offline. Optional `BUFFET_SMOKE=yes` and `BUFFET_E2E=yes` tests write to a hardcoded private sandbox. The latter uses scripted providers, checks the exact committed file locally and publishes real GitHub commit statuses, including an intentional failure and repair. It does not run hosted CI. Sharing tests use separate processes and temporary home directories on one host. The giver exits before redemption. A restarted receiver calls a loopback broker with simulated inference, then loses access on revocation. Windows startup checked. Chat with live Claude models was tried on Windows. macOS and Linux are unverified. Popouts stay within the terminal. Not production-ready.
