# Buffet | experimental terminal agent team

Use only on disposable repos. This MIT jcode fork **automatically squash-merges changes**. The original jcode guide follows.

Install Node 24+, GitHub CLI and jcode on PATH. Run `gh auth login` with issue, branch, PR and checks access. Use `jcode login` for OpenAI and Claude. From this repo in PowerShell or macOS Terminal:

```sh
cd buffet
npm test
npm start
```

Install once with `npm install -g ./buffet` (Node 24+), then run `buffet` from any terminal. Exit and edit `~/.buffet/config.json`. Set `repo` to `owner/disposable-repo` with initialized main, Issues, required CI checks and squash merging enabled. Restart and enter a goal such as `Add a JSON palette and a Markdown guide`. Live providers may cost money. Never enter secrets or expose them to PR jobs. Content filtering is heuristic.

- Accounts use IDs like A1 and B2 (R reserved). Use one per provider (`openai`, `claude`). Local calls use jcode's active login. `account` is a display label. Bars show the tightest jcode quota window refreshed each minute when available, otherwise remaining session calls out of `total`. Known positive quotas rank above unknowns. `budget` limits calls per goal, not dollars.
- `maxOpen`, `limit` (default 3) and available agents bound each wave. `reviewers` caps parallel reviews. Keep `requireCI` true. False accepts absent checks after static validation in disposable sandboxes. One JS script, JSON or Markdown file per issue. Only in-process creation receipts qualify. PR numbers and wait times survive restarts locally and are checked against GitHub before new goals. These records reserve capacity, not permission to review or merge. No global multi-controller queue or automatic task resumption. Stale branches use GitHub update-branch, not history rewriting. Review events: `~/.buffet/review-*.log`.
- Tab/click selects. Arrows or dragging a pane body adjusts splits. Ctrl-S stacks, Ctrl-V splits, right click rotates, Ctrl-Z/middle click zooms. `/split ID` or `/stack ID` moves that panel beside or below the focused pane. Drag a header onto the top or bottom half of another pane for the same effect. `/save NAME` and `/layout NAME` persist and recall layouts. Optional `"theme":{"active":46}`, `"fields":{"usage":true,"logs":true}`, `"keys":{"\u000e":"next"}`. Actions: next, stack, split, zoom, left, right, up, down.
- `/stop` or Ctrl-C aborts local work. Ctrl-U clears the prompt. Bracketed paste requires Enter to submit. `/quit` exits. Remote actions already sent cannot be recalled. `/undo NUMBER` writes a reversal directly on main only for locally recorded squash merges with unchanged file hashes. Branch rules may prevent it.

To wait for specific CI jobs, set `"requiredCI":["check:lint","status:tests"]` using your exact GitHub check-run names and commit status contexts. Missing entries block review and merge even if other jobs pass. Names do not authenticate the publisher. Restrict status writers and enforce required checks on GitHub too.

`/resume` retries outstanding PR reviews from this running session with fresh CI and review checks, using the original remaining goal budget. It cannot restart unpublished tasks or authorize reviews from saved wait times.

Multiple machines can share one repo. Run `/key` on each machine and add the other machines' keys to config as `"peers":{"A1":"BASE64_KEY"}`. `/post GOAL` plans and posts signed issues without building them. On a peer, `/claim NUMBER` checks the signature, expiry (1 hour) and that the issue author has write access, then builds it, gets an independent review and merges through the usual checks. GitHub branch creation ensures only one machine wins each claim. Keys are local to each machine. Never share `claim-key.pem`.

`/pop [ID]`, Ctrl-P or Alt-right-click toggles a floating pane inside the terminal. Drag the header or use arrows to move it. Drag the body to resize. Docking restores the original split. Mouse modifiers depend on your terminal.

## Optional sharing

Never share subscription logins. Sign in separately on your own machines. For teams, run `node src/relay.js` (loopback 8765) and separately `node src/share.js` (broker, loopback 8766) on always-on infrastructure behind private HTTPS proxies without request logging. Set `relay` and `broker` URLs in both client configs. Relay sees ciphertext. Broker sees prompts and holds the team key. Restarts invalidate pending invitations or grants.

Supply broker environment via secret manager: `TEAM_URL` (trusted HTTPS chat completions endpoint), `TEAM_KEY` (set a provider-side spending limit), `MODEL_openai`, `MODEL_claude`, `BUFFET_ADMIN` (32 random bytes encoded unpadded base64url). Supply the same admin secret only to giver. Receiver needs a separate persistent `BUFFET_VAULT` key in the same format. Never put keys in config.

`/share give A1` selects that provider on the team gateway, not the giver's login. The single-use ten-minute code displays for 30 seconds. `/share add CODE` stores one encrypted grant on receiver. Set `"shared":true` on the corresponding receiver account and restart. Each grant permits ten calls. Giver can disconnect. `/share list` on giver shows device fingerprints and remaining calls. `/share revoke` blocks all future grant calls, not in-flight requests.

## Validation scope

`npm test` is offline. Optional `BUFFET_SMOKE=yes` and `BUFFET_E2E=yes` tests write to a hardcoded private sandbox. The latter uses scripted providers, checks the exact committed file locally and publishes real GitHub commit statuses, including an intentional failure and repair. It does not run hosted CI. Sharing tests use separate processes and temporary home directories on one host. The giver exits before redemption. A restarted receiver calls a loopback broker with simulated inference, then loses access on revocation. Windows startup checked. macOS and live AI unverified. Popouts stay within the terminal. Not production-ready.

---

<div align="center">

<p>
<a href="https://trendshift.io/repositories/25042?utm_source=repository-badge&amp;utm_medium=badge&amp;utm_campaign=badge-repository-25042" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/repositories/25042" alt="1jehuang/jcode | Trendshift" width="250" height="55"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/jcode-mark-dark.png">
  <img src="assets/brand/jcode-mark.png" alt="jcode drafted torus logo" width="160">
</picture>

# jcode

<p>
  <strong>High-performance coding agents.</strong><br>
  Run dozens of agents in parallel without melting your machine. More agents, less RAM, no lag.
</p>

[![Last Commit](https://img.shields.io/github/last-commit/1jehuang/jcode/master?style=flat-square&logo=github)](https://github.com/1jehuang/jcode/commits/master)
[![GitHub Stars](https://img.shields.io/github/stars/1jehuang/jcode?style=flat-square&logo=github)](https://github.com/1jehuang/jcode/stargazers)
[![GitHub Downloads](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2F1jehuang%2Fjcode%2Fmaster%2Fdocs%2Fbadges%2Fdownloads.json&style=flat-square&logo=github)](https://github.com/1jehuang/jcode/releases)

[![Discord](https://img.shields.io/badge/Discord-Join%20Community-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/nBe9vGyK9a)
[![Y Combinator](https://img.shields.io/badge/Y%20Combinator-S26-F26625?style=flat-square&logo=ycombinator&logoColor=white)](https://www.ycombinator.com/companies/jcode)
[![X (Twitter)](https://img.shields.io/badge/follow-%401jehuang-000000?style=flat-square&logo=x&logoColor=white)](https://x.com/1jehuang)

</div>

<div align="center">

  <a href="https://github.com/1jehuang/jcode/releases/download/readme-assets/jcode-performance-demo-2026-10.mp4">
    <img src="https://github.com/1jehuang/jcode/releases/download/readme-assets/jcode-performance-demo-2026-10-30fps.webp" alt="jcode performance demonstration" width="900">
  </a>

  <p><em>jcode performance demonstration (1x speed)</em></p>

<a href="https://github.com/1jehuang/jcode/releases/download/readme-assets/jcode-yc-launch.mp4">
  <img src="https://github.com/1jehuang/jcode/releases/download/readme-assets/jcode-yc-launch.webp" alt="jcode YC launch video" width="800">
</a>

</div>

<div align="center">

## Installation

</div>

```bash
# macOS & Linux
curl -fsSL https://jcode.sh/install | bash
```

**Windows:** Open PowerShell (not Git Bash) and run:

```powershell
irm https://jcode.sh/install.ps1 | iex
jcode
```

The installer picks x64 or ARM64 automatically. You can use your existing terminal. See [Windows setup and troubleshooting](docs/WINDOWS.md) if `jcode` is not found.

Want to switch to prereleases (Linux x86_64) and live-update running sessions? Run:

```bash
curl -fsSL https://jcode.sh/install | bash -s -- --prerelease
```

Already on a recent build? You can also run `jcode update --prerelease` (or `/update prerelease` inside jcode), and switch back anytime with `jcode update --stable` (or `/update stable`). See [Update channels](docs/UPDATE_CHANNELS.md) and [Linux self-dev prereleases](RELEASING.md#linux-self-dev-prereleases).

<div align="center">

## Benches

</div>

### RAM per additional session (headless)

| Tool | First session | Each additional session | Comparison (additional) |
|---|---|---|---|
| **jcode** | **71.3 MB** | **~3.3 MB** | baseline |
| **OpenCode** | 637.1 MB | ~5.9 MB | **1.8× more RAM** |
| **pi** | 84.0 MB | ~79.6 MB | **24.1× more RAM** |
| **Claude Code** | 272.9 MB | ~169.3 MB | **51.3× more RAM** |
| **Codex CLI** | 398.6 MB | ~194.1 MB | **58.8× more RAM** |

[Reproduce](scripts/bench_headless_memory.py).

### Time to first input

Time until typed text appears on screen, across 10 interactive launches.

| Tool | Time to first input | Comparison |
|---|---|---|
| **jcode** | **19.1 ms** | baseline |
| **pi** | 596.4 ms | **31.2× slower** |
| **Codex CLI** | 905.8 ms | **47.4× slower** |
| **OpenCode** | 1047.9 ms | **54.9× slower** |
| **Claude Code** | 3512.8 ms | **183.9× slower** |

Full numbers on [jcode.sh](https://jcode.sh).

<div align="center">

## Screenshots

[Browse the interactive gallery on jcode.sh](https://jcode.sh/#screenshots).

<table>
  <tr>
    <td align="center"><a href="https://jcode.sh/screenshots/inline-image-rendering.webp"><img src="https://jcode.sh/screenshots/thumbs/inline-image-rendering.webp" alt="Jcode rendering screenshots inline after reading image files" width="440" /></a><br>Inline images</td>
    <td align="center"><a href="https://jcode.sh/screenshots/resume-menu.webp"><img src="https://jcode.sh/screenshots/thumbs/resume-menu.webp" alt="Jcode resume menu with a session list and preview" width="440" /></a><br>Resume menu</td>
  </tr>
  <tr>
    <td align="center"><a href="https://jcode.sh/screenshots/latex-math-rendering.webp"><img src="https://jcode.sh/screenshots/thumbs/latex-math-rendering.webp" alt="Jcode rendering LaTeX mathematics inline" width="440" /></a><br>Inline LaTeX</td>
    <td align="center"><a href="https://jcode.sh/screenshots/cache-cold-notification.webp"><img src="https://jcode.sh/screenshots/thumbs/cache-cold-notification.webp" alt="Jcode warning that the prompt cache went cold" width="440" /></a><br>Cache cold notification</td>
  </tr>
</table>

</div>

## Swarm

Spawn two or more agents in the same repo, and they will automatically be managed by the server to allow native collaboration. When agent A edits a file that agent B has read (code shifting under its feet), the server notifies agent B. Agent B can ignore it if it is not relevant, or it can check the diff to make sure that it doesn't conflict. Each agent has messaging abilities, capable of DMing just one agent, broadcasting to all other agents hosted by the server, or just agents working in that repo. This allows you to spawn multiple sessions in the same repo, and have all conflicts automatically resolved.

Agents are also able to spawn their own swarms autonomously. They have a swarm tool which allows them to spawn in their own teamates to accomplish tasks in parallel. Doing so turns the main agent into a coordinator and the spawned agents into workers. Groups of agents, their messaging channels, their completion statuses, etc are all automatically managed. This can be done headlessly or headed.


## OAuth and Providers

Supports a [wide range of providers](https://jcode.sh/docs#providers), including Claude OAuth and OpenAI Codex OAuth.

## Customizability / Self-Dev

Jcode is inventing a new form of customizability. One that doesn't limit you to what a plugin or extension can do. Tell your jcode agent to enter self dev mode, and it will start modifying its own source code. Jcode is optimized to iterate on itself. There is significant infrastructure around self development, which allows it to edit, build, and test its own source code, then reload its own binary and continue work in your (potentially many) sessions, fully automatically.


<!-- Add self-dev demo thumbnail/video and fuller writeup here. -->

## Other

- [Token optimization](docs/HARNESS.md#token-optimization)
- [KV cache](docs/HARNESS.md#kv-cache)
- [Hill-climbable measurements](docs/HARNESS.md#hill-climbable-measurements)
