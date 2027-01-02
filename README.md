# Buffet

**Run a team of AI coding agents from one terminal.**

Tell the Chief what you want. It splits the job into tasks, hands them to Claude and Codex agents, and reports back.

![Buffet's map of agents at work, with the activity log below](buffet/screenshot.png)

## What it does

- **Plans and delegates:** tasks go on a board, and each one goes to an agent that suits it.
- **Keeps work apart:** each sub agent gets its own copy of your Git project by default.
- **Shows everything:** a live map, task board, logs, and graphs of tokens and speed.
- **Limits usage:** cap tokens per second or per day, for one agent or the whole team.
- **Compares models:** `/race` has two models build the same thing and keeps the better one.

## Get started

You need [Node 24+](https://nodejs.org), [Git 2.40+](https://git-scm.com), the [GitHub CLI](https://cli.github.com), [jcode](https://github.com/1jehuang/jcode#installation), and your own Claude or OpenAI login.

```sh
jcode login --provider claude    # or: --provider openai
git clone --depth 1 https://github.com/AkarshSharma2012/Buffet.git
npm install -g ./Buffet/buffet
```

Then open your project's folder and start it:

```sh
buffet
```

Type what you want built, and press Enter.

## Handy commands

| Command | What it does |
|---|---|
| `/add sonnet` | Add a sub agent |
| `/tasks`, `/map` | Follow the work |
| `/usage`, `/graphs` | See tokens, limits and speed |
| `/set speedTeam 500` | Cap the team at 500 tokens a second |
| `/stop` | Stop the agent you are talking to |
| `/resume` | Open an older chat |
| `/phone` | Control Buffet from your Android phone |
| `/SKILL` | Use a skill you installed for jcode or Claude, by its name |
| `/help` | List every command |

## Buffet for PC

A Windows app with the same agents in a real window: chats side by side, a code editor with search and Git, the task board, terminals that also run Claude Code and Codex, a browser where you can point at things, usage and activity. It uses the logins, chats and settings you already have. See the [guide](buffet/GUIDE.md#pc-app) for how to install or build it.

## Control it from your phone

Buffet Remote is an Android app that shows your agents, their chats and the task board, and lets you message, pause and stop them. [Install it from this page](https://akarshsharma2012.github.io/Buffet/) on your phone, type `/phone` in Buffet, and scan the code it shows. Only phones you pair can connect. See the [guide](buffet/GUIDE.md#android-app) for details.

## Before you use it

Buffet is experimental. Try it on a project you have backed up.

- Agents edit files and run commands on your computer.
- `/build` opens pull requests on the repo you set and **merges them automatically**.
- Agents use your own plan or API keys, which may cost money.
- It has been tested on Windows. macOS and Linux are untested.

More detail is in the [guide](buffet/GUIDE.md).

## Credits

Built on [jcode](https://github.com/1jehuang/jcode), an open source coding agent by Jeremy Huang. [MIT license](LICENSE).
