// AI Wrapped. Copyright (c) 2026 Zack (@zack.sta). MIT licensed, see LICENSE.
// AI Wrapped: reads local OpenAI Codex session logs (~/.codex/sessions/**/rollout-*.jsonl, plain or .zst)
// into the same aggregate shape as the Claude Code scanner. Read-only, and nothing leaves the computer.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { GAP_CAP_MS, categorize, dayKey, inc, newAgg, scorePrompt, scoreReply } from './common.mjs';

function walk(dir, out = []) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.jsonl(\.zst)?$/.test(e.name)) out.push(p);
  }
  return out;
}
function readLog(file) {
  const buf = fs.readFileSync(file);
  if (!file.endsWith('.zst')) return buf.toString('utf8');
  if (typeof zlib.zstdDecompressSync !== 'function') throw new Error('needs Node 22.15 or newer to read compressed Codex logs');
  return zlib.zstdDecompressSync(buf).toString('utf8');
}
// Codex tool names, folded into the labels the story already knows.
const TOOL = n => (/^(shell|exec|local_shell|container\.exec|unified_exec|bash)/i.test(n) ? 'Bash' : /apply_patch|edit/i.test(n) ? 'Edit' : /^(read|view|open)/i.test(n) ? 'Read'
  : /web|search|browser/i.test(n) ? 'WebSearch' : /^mcp|__/.test(n) ? 'MCP' : /plan|todo/i.test(n) ? 'TodoWrite' : /agent|spawn/i.test(n) ? 'Agent' : n);

export function scanCodex(codexDir, year) {
  const files = walk(path.join(codexDir, 'sessions'));
  const A = newAgg();
  const YEAR_START = new Date(year, 0, 1).getTime();
  const minuteMap = new Uint8Array(367 * 1440);
  const mark = (from, to) => { const a = Math.max(0, Math.floor((from - YEAR_START) / 60000)), b = Math.min(minuteMap.length - 1, Math.floor((to - YEAR_START) / 60000)); for (let i = a; i <= b; i++) minuteMap[i] = 1; };
  const day = k => (A.days[k] ||= { prompts: 0, msgs: 0, minutes: 0, tokens: 0, sessions: 0 });
  const info = { files: 0, sessions: 0, prompts: 0, skipped: 0, error: null };

  for (const f of files) {
    let text; try { text = readLog(f); } catch (e) { info.skipped++; info.error ||= e.message; continue; }
    info.files++;
    const S = { cwd: null, start: 0, end: 0, activeMs: 0, prompts: 0, msgs: 0, tokens: 0, text: '', textPrompts: 0, days: new Set(), last: 0 };
    let model = null, sawTokenCount = false;
    const pending = [];
    for (const line of text.split('\n')) {
      if (!line) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      const p = o.payload || {};
      if (o.type === 'session_meta') { S.cwd = p.cwd || S.cwd; if (p.cli_version) inc(A.versions, 'codex ' + p.cli_version); continue; }
      if (o.type === 'turn_context') { model = p.model || model; S.cwd ||= p.cwd; continue; }
      if (o.type === 'event_msg' && p.type === 'thread_settings_applied') { model = p.thread_settings?.model || model; continue; }
      const ts = Date.parse(o.timestamp);
      if (!ts || new Date(ts).getFullYear() !== year) continue;
      const d = new Date(ts), dk = dayKey(d);
      const touch = () => {
        if (S.last && ts > S.last) { const add = Math.min(ts - S.last, GAP_CAP_MS); S.activeMs += add; day(dk).minutes += add / 60000; mark(ts - add, ts); } else mark(ts, ts);
        if (ts > S.last) S.last = ts;
        S.start ||= ts; S.end = Math.max(S.end, ts); S.days.add(dk);
      };
      const M = () => (A.models[model || 'codex'] ||= { msgs: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      if (o.type === 'response_item') {
        if (p.type === 'message') {
          const body = (Array.isArray(p.content) ? p.content : []).map(c => (typeof c?.text === 'string' ? c.text : '')).join('\n').trim();
          if (p.role === 'user') {
            // Codex injects context blocks (<environment_context>, <user_instructions> ...) as user turns.
            if (!body || body.startsWith('<')) continue;
            touch();
            A.prompts++; S.prompts++; day(dk).prompts++;
            A.hours[d.getHours()]++; A.weekdays[d.getDay()]++;
            inc(A.entrypoints, 'codex');
            const words = scorePrompt(A, body);
            if (S.textPrompts < 3) { S.text += ' ' + body.slice(0, 1500); S.textPrompts++; }
            const project = S.cwd ? path.basename(S.cwd) : null;
            if (!A.firstPrompt || ts < A.firstPrompt.ts) A.firstPrompt = { ts, text: body.replace(/\s+/g, ' ').slice(0, 160), project };
            if (!A.longestPrompt || words > A.longestPrompt.words) A.longestPrompt = { ts, words };
          } else if (p.role === 'assistant') {
            touch(); S.msgs++; A.assistantTurns++; day(dk).msgs++; M().msgs++;
            if (body) scoreReply(A, body);
          }
        } else if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
          touch();
          const name = TOOL(String(p.name || p.type));
          inc(A.tools, name);
          const args = String(p.arguments || p.input || '');
          if (name === 'Bash') { if (/\bgit\s+commit\b/.test(args)) A.gitCommits++; if (/\bgit\s+push\b/.test(args)) A.gitPushes++; }
          if (name === 'Edit') { A.filesTouched += (args.match(/\*\*\* (Add|Update) File:/g) || []).length || 1; A.linesWritten += (args.match(/^\+(?!\+\+)/gm) || []).length; }
          if (name === 'WebSearch') A.webSearches++;
          if (name === 'Agent') A.subagentsSpawned++;
        }
      } else if (o.type === 'event_msg' && p.type === 'token_count' && p.info?.last_token_usage) {
        sawTokenCount = true;
        const u = p.info.last_token_usage, cached = u.cached_input_tokens || 0, m = M();
        const input = Math.max(0, (u.input_tokens || 0) - cached), out = u.output_tokens || 0, cw = u.cache_write_input_tokens || 0;
        m.input += input; m.output += out; m.cacheRead += cached; m.cacheWrite += cw;
        const tot = input + out + cached + cw; S.tokens += tot; day(dk).tokens += tot;
      } else if (o.type === 'token_usage_record' && p.usage) {
        pending.push({ u: p.usage, dk, model });
      }
    }
    // Older logs carry usage only as token_usage_record rows.
    if (!sawTokenCount) for (const { u, dk, model: mm } of pending) {
      const m = (A.models[mm || 'codex'] ||= { msgs: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      const cached = u.cached_input_tokens || 0, input = Math.max(0, (u.input_tokens || 0) - cached), out = u.output_tokens || 0;
      m.input += input; m.output += out; m.cacheRead += cached;
      const tot = input + out + cached; S.tokens += tot; day(dk).tokens += tot;
    }
    if (!S.prompts) continue;
    info.sessions++; info.prompts += S.prompts;
    for (const k of S.days) day(k).sessions++;
    A.sessions.push({ project: S.cwd ? path.basename(S.cwd) : 'Codex', cwd: S.cwd, start: S.start, end: S.end, activeMin: Math.round(S.activeMs / 60000),
      prompts: S.prompts, msgs: S.msgs, tokens: S.tokens, entry: 'codex', cat: categorize(S.text), weekday: new Date(S.start).getDay() });
  }
  return { agg: A, minuteMap, info };
}
