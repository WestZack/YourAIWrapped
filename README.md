# AI Wrapped

Your year with Claude and ChatGPT, as a Spotify Wrapped style story you tap through. By [@zack.sta](https://www.tiktok.com/@zack.sta).

It runs on your own computer. Nothing is uploaded.

<p align="center"><img src="examples/preview.gif" width="300" alt="AI Wrapped demo">&nbsp;&nbsp;<img src="examples/share-card.png" width="300" alt="AI Wrapped share card"></p>

![Every slide](examples/overview.jpg)

Everything above is **mock data**, made up for the demo. None of it is anyone's real numbers. Open `examples/demo.html` to tap through it yourself.

## What to do

First, download this repo (green Code button > Download ZIP) and unzip it. Then:

1. **Get your data.** Each app emails you a download link a few minutes after you ask.
   - Claude: claude.ai > Settings > Privacy > Export data
   - ChatGPT: chatgpt.com > Settings > Data controls > Export data
   - Use Claude Code on the web? The Claude email also links `claude_code_cloud-000.zip`. Hand that over too.
   - Another AI (Gemini, Grok, Copilot)? Not read yet. Claude, ChatGPT and Codex are.
2. **Hand over the zip.** Open Claude Code or Codex in this folder and drop the zip into the chat (or leave it in Downloads).
3. **Say "run my AI Wrapped".** The page is built on your computer and opens in your browser. Turn the sound on.

Use Claude Code or Codex already? That history is read straight from your computer, so you can skip step 1 and run it right now.

## Paste this into Claude Code or Codex

```
Download https://github.com/WestZack/YourAIWrapped and run my AI Wrapped: read its SKILL.md and follow it.
My exports are in my Downloads folder. My name is ____.
```

## Or run it yourself

Needs Node 18 or newer.

```
node scripts/wrapped.mjs "path/to/claude-export.zip" "path/to/chatgpt-export.zip" --name Alex
```

Every path is optional. `node scripts/wrapped.mjs --guide` prints the short guide. `--year 2025`, `--out <folder>`, `--no-open`, `--no-claude-code` and `--no-codex` do what they say. Output lands in `~/ai-wrapped/` as one HTML file you can open anywhere.

Want to see it without your own data? Open the page with `?demo=1` on the end of the address.

## What it reads

| Source | Where | Export needed |
|---|---|---|
| Claude Code | `~/.claude/projects` | No |
| Codex | `~/.codex/sessions` | No |
| Claude app chats | zip from claude.ai | Yes |
| ChatGPT chats | zip from chatgpt.com | Yes |

## What you get

Prompts sent, your first prompt of the year, days active, a guess-the-hours quiz, hours with AI, the split between your AI tools, your top model on a card that flips, top models, projects, skills, tools, genres, languages, your prompting clock, your biggest day, the receipts, the bill you did not pay, your top percent, an AI personality, and a 1080x1920 share card in four colors. The share card never shows your prompts, project names or chat titles.

## Examples

- `examples/demo.html`: the full story with sample data.
- `examples/slides/`: a still of every slide.
- `examples/share-card.png`: the card people post.
- `examples/guide-message.txt`: the short guide people see when they run it.
- `node examples/make-examples.mjs` rebuilds the stills.

Add `?slide=hours` (or any slide name) to the page address to open straight on one slide and hold it there, which is handy for filming.

## Install as a Claude Code skill

Copy this folder to `~/.claude/skills/ai-wrapped`, then type `/ai-wrapped` in Claude Code.

## Copyright

© 2026 Zack ([@zack.sta](https://www.tiktok.com/@zack.sta)). The AI Wrapped name, design, slide text and share card are his. The code is MIT licensed, so you can use and change it, but keep the copyright notice and the LICENSE file with any copy. See COPYRIGHT.

## Credit

Made by [@zack.sta](https://www.tiktok.com/@zack.sta). MIT licensed, see LICENSE. An unofficial fan project, not affiliated with Anthropic, OpenAI or Spotify.
