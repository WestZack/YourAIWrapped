---
name: ai-wrapped
description: Use when someone says "ai wrapped", "/ai-wrapped", "run my AI Wrapped", "my Claude Wrapped", "my ChatGPT Wrapped", "my year with AI", or drops in a Claude or ChatGPT data export and asks for a Spotify Wrapped style recap. Reads the Claude Code and Codex history already on this computer, plus any Claude or ChatGPT export zip they attach, then builds a tap-through story page with music, a quiz, a flip card for their top model, an AI personality and a shareable 1080x1920 card. By @zack.sta. Nothing is uploaded.
argument-hint: [export zip ...] [--year 2026] [--name Alex]
---

# AI Wrapped

One command turns a person's year with Claude and ChatGPT into a Spotify Wrapped style story, then a share card they can post. It works the same in Claude Code and in Codex. Everything runs on their computer: no API key, no install, no upload.

## Walk them through it

Most people arrive by pasting one line that says to download this repo and make their AI Wrapped. They may never have used a tool like this. Lead them, one step at a time, in plain words:

1. Say in one line what this is: their year with AI as a story they tap through, like Spotify Wrapped, built on their own computer.
2. Show the short guide below, so they see what to hand over and how it works.
3. Ask which AI apps they use (Claude, ChatGPT, Claude Code, Codex) and their first name. That tells you which exports to ask for.
4. If they have Claude Code or Codex history on this computer, build it now. Do not make them wait for an export email. Tell them they can add the exports later for the full picture.
5. If they need an export, tell them exactly where to tap (the guide has it), and that the email takes a few minutes. When they say it has arrived, find the zip in Downloads, say which file you found, and confirm before using it.
6. Build it, then give the short teaser and the page path. Tell them to turn the sound on and tap through.

The short guide (it is also what `--guide` prints):

> **AI Wrapped: your year with Claude and ChatGPT.**
> 1. **Get your data.** Each app emails a download link a few minutes after you ask.
>    Claude: claude.ai > Settings > Privacy > Export data.
>    ChatGPT: chatgpt.com > Settings > Data controls > Export data.
> 2. **Hand over the zip.** Drop it into this chat, or leave it in your Downloads folder.
> 3. **Say "run my AI Wrapped".** The page is built on this computer and opens in your browser.
>
> Use Claude Code or Codex? That history is read straight from this computer, so you can run it right now with no export. Nothing is uploaded. Turn the sound on.

## Four sources, any mix

| Source | Where it comes from | Needs an export? |
|---|---|---|
| Claude Code | `~/.claude/projects` on this computer | No |
| Codex | `~/.codex/sessions` on this computer | No |
| Claude app chats | the zip from claude.ai | Yes |
| ChatGPT chats | the zip from chatgpt.com | Yes |

The script works out which kind of export each file is, so the person never has to say.

## Cloud Claude Code

The Claude export email links several files. `conversations-000.zip` is the Claude app chats. `claude_code_cloud-000.zip` is their Claude Code work on the web. Pass both paths to the script. The other `claude_code_cloud` parts hold tool logs only and are not needed.

## Run it

1. Check Node (18 or newer; 22.15 or newer if their Codex logs are compressed):

   ```bash
   node --version
   ```

   If it is missing, tell them to install Node LTS from nodejs.org and stop.

2. Collect the exports:
   - Files attached to the chat, or paths they gave: use them as they are. A `.zip`, the unzipped folder, or a `conversations.json` all work.
   - They say they downloaded one but gave no path: look in Downloads for the newest zip with `conversations.json` inside, say which file you found, and confirm before using it. It holds their private chats.
   - None: run without any. That is fine.

3. Build it. Put every export path on the command line, in any order:

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" "<claude export.zip>" "<chatgpt export.zip>" --name <their first name>
   ```

   - `--year 2025` builds an earlier year. `--out <dir>` changes the output folder (default `~/ai-wrapped/`). `--no-open` skips opening the browser.
   - `--no-claude-code` and `--no-codex` leave a local source out.
   - Big histories take a minute or two. Run it in the background if you can and say it is scanning.
   - If it prints the guide and exits, there is no history on this computer and no export was given. Walk them through step 1 of the guide.
   - If one export cannot be read, it still builds from everything else. Tell them which file failed.

4. Read `ai-wrapped-<year>.json` next to the page and give a short teaser without spoiling the reveals: their hours, how many AI tools it found, and that a personality is waiting at the end. Give the page path and tell them to turn the sound on and tap through.

5. If `coverage.partial` is true, say in one line that Claude Code deletes sessions older than 30 days by default, so that part starts on `coverage.codeFirstDay`. Adding `"cleanupPeriodDays": 400` to `~/.claude/settings.json` keeps a full year for next time. Do not change their settings unless they ask.

## What's in the story

Cover, prompts sent (count-up), first prompt of the year, days active as twelve little calendars, a guess-the-hours quiz, hours with AI, the split between their AI tools (Claude Code, ChatGPT, Claude app, Codex) with a "Team Claude or Team ChatGPT" line, top model as a holographic card that flips, top five models, top projects, a slide each for Claude app chats and ChatGPT chats, top skills, tools, genres, languages, the prompting clock, biggest day, the receipts, the bill they did not pay, top percent, AI personality, and the share card in four colors.

Slides without data are skipped. A chat-only Wrapped has no skills, tools, languages or value slides, because exports do not carry that data. The top-percent slide shows for everyone.

Controls: tap right to go forward, left to go back, hold to pause. Arrow keys, space, `p` and `m` work on desktop. `?mute=1` starts muted. `?demo=1` plays sample data, which is handy for filming without showing real numbers.

## Privacy

- Reads `~/.claude/projects/**.jsonl`, `~/.claude/history.jsonl`, `~/.claude/stats-cache.json`, `~/.codex/sessions/**`, and the export files they hand over. Read-only. Nothing leaves the computer. The page only reaches out for its fonts.
- The page shows the first prompt of the year, project folder names and the title of the longest chat. The share card never shows prompt text, project names or chat titles, so it is safe to post.

## Files

- `scripts/wrapped.mjs`: finds the history, runs the scan, merges every source, computes the stats, writes the JSON and the page. `--guide` prints the short guide.
- `scripts/scan-worker.mjs`: parses Claude Code transcripts on worker threads.
- `scripts/codex-scan.mjs`: parses Codex session logs, plain or zstd.
- `scripts/chat-export.mjs`: reads a Claude or ChatGPT export (zip, folder or `conversations.json`) and tells them apart.
- `scripts/common.mjs`: the scoring rules every reader shares.
- `assets/template.html`: the story player, music engine and share card. The data is inlined, so the output is one self-contained HTML file.

## Estimates

- Hours are wall-clock time with AI working or being prompted, gaps over 10 minutes cut, overlapping sessions counted once.
- Value is list price per model times token counts from Claude Code and Codex. Chat exports add nothing to it. It is not what a subscriber paid, and the slide says so.
- Top percent ranks every user by prompts per week. The average comes from published ChatGPT totals (about 25 prompts a week per user); how spread out light and heavy users are is an assumption. An estimate, and the footnote says so. Claude Code users also get a second line, a log-normal fit to Anthropic's published Claude Code cost figures.
- Neither export format is published. If a real export reads as zero chats, compare its `conversations.json` with `chat-export.mjs`.

## Credit

AI Wrapped by @zack.sta. MIT licensed, see LICENSE.
