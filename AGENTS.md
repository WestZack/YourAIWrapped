# AI Wrapped (instructions for Codex and other coding agents)

When the user says "run my AI Wrapped", "ai wrapped", or hands you a Claude or ChatGPT data export, follow `SKILL.md` in this folder. In short:

1. If they attached nothing, show them the short guide first: `node scripts/wrapped.mjs --guide`.
2. Run `node scripts/wrapped.mjs "<each export zip>" --name <first name>`. Exports are optional. Claude Code and Codex history on this computer is read automatically.
3. Read `ai-wrapped-<year>.json` in the output folder, give a short teaser without spoiling the reveals, and tell them the page path.

Rules: read-only, never upload their data anywhere, never paste their chat contents back at them, and confirm before using an export you found on your own.
