// AI Wrapped. Copyright (c) 2026 Zack (@zack.sta). MIT licensed, see LICENSE.
// AI Wrapped: reads a chat data export from Claude (claude.ai) or ChatGPT.
//   Claude:  Settings > Privacy > Export data
//   ChatGPT: Settings > Data controls > Export data
// Accepts the downloaded .zip, the unzipped folder, or conversations.json itself, and works out
// which app it came from. Read-only, and nothing leaves the computer.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { GAP_CAP_MS, categorize, dayKey, inc, newAgg, scorePrompt, scoreReply } from './common.mjs';

export const PROVIDERS = {
  claude: { key: 'claude', label: 'Claude', app: 'the Claude app', project: 'Claude app chats', entry: 'claude.ai' },
  chatgpt: { key: 'chatgpt', label: 'ChatGPT', app: 'ChatGPT', project: 'ChatGPT chats', entry: 'chatgpt' },
  cloud: { key: 'cloud', label: 'Claude Code cloud', app: 'Claude Code on the web', project: 'Claude Code cloud', entry: 'claude-code-cloud' },
};

// ---------- minimal zip reader (stored and deflate entries, zip64 sizes) ----------
// Reads only the central directory and the entries asked for, so a multi-GB export full of images is fine.
function readZip(file) {
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  const at = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b; };
  const tailLen = Math.min(size, 65557 + 20), tail = at(size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) { fs.closeSync(fd); throw new Error('not a zip file'); }
  let count = tail.readUInt16LE(eocd + 10), cdSize = tail.readUInt32LE(eocd + 12), cdOff = tail.readUInt32LE(eocd + 16);
  const z64 = eocd - 20;
  if ((cdOff === 0xffffffff || count === 0xffff || cdSize === 0xffffffff) && z64 >= 0 && tail.readUInt32LE(z64) === 0x07064b50) {
    const rec = at(Number(tail.readBigUInt64LE(z64 + 8)), 56);
    count = Number(rec.readBigUInt64LE(32)); cdSize = Number(rec.readBigUInt64LE(40)); cdOff = Number(rec.readBigUInt64LE(48));
  }
  const cd = at(cdOff, cdSize);
  const entries = new Map();
  for (let i = 0, p = 0; i < count && p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50; i++) {
    const method = cd.readUInt16LE(p + 10);
    let csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
    const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32);
    let loc = cd.readUInt32LE(p + 42);
    const name = cd.subarray(p + 46, p + 46 + nlen).toString('utf8');
    for (let x = p + 46 + nlen; x + 4 <= p + 46 + nlen + xlen;) {
      const id = cd.readUInt16LE(x), sz = cd.readUInt16LE(x + 2); let q = x + 4;
      if (id === 1) {
        if (usize === 0xffffffff) { usize = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (csize === 0xffffffff) { csize = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (loc === 0xffffffff) { loc = Number(cd.readBigUInt64LE(q)); }
      }
      x += 4 + sz;
    }
    entries.set(name, { method, csize, loc });
    p += 46 + nlen + xlen + clen;
  }
  const read = name => {
    const e = entries.get(name); if (!e) return null;
    const lh = at(e.loc, 30);
    const raw = at(e.loc + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28), e.csize);
    if (e.method === 0) return raw;
    if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: 2 ** 31 - 1 });
    throw new Error(`unsupported zip compression in ${name}`);
  };
  return { names: [...entries.keys()], read, close: () => fs.closeSync(fd) };
}

function findFiles(dir, re, depth = 3, out = []) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) if (e.isFile() && re.test(e.name)) out.push(path.join(dir, e.name));
  if (depth > 0 && !out.length) for (const e of ents) if (e.isDirectory()) findFiles(path.join(dir, e.name), re, depth - 1, out);
  return out;
}

// conversations.json, or the numbered shards some exports split it into (conversations-000.json ...).
const CONV_RE = /^conversations(-\d+)?\.json$/;
const asList = j => (Array.isArray(j) ? j : Array.isArray(j?.conversations) ? j.conversations : j ? [j] : []);

// Claude's export also ships claude_code_cloud-*.zip: the cloud Claude Code projects. Their messages.json is one flat list
// of project messages, so group it by thread into the same shape as a chat. Only what the person typed counts as a prompt.
const CLOUD_MSG_RE = /(^|\/)claude_code_cloud\/channels\/messages\.json$/;
const CLOUD_ANY_RE = /(^|\/)claude_code_cloud\//;
function cloudConversations(messages, channels) {
  const names = new Map();
  for (const ch of asCloud(channels)) if (ch?.channel_id) names.set(ch.channel_id, String(ch.name || ch.title || '').trim());
  const threads = new Map();
  for (const m of asCloud(messages)) {
    if (!m || typeof m.text !== 'string' || !m.text.trim() || !m.created_at) continue;
    const id = m.thread_root_message_id || m.message_id;
    let t = threads.get(id);
    if (!t) threads.set(id, t = { _cloud: true, _project: names.get(m.channel_id) || '', name: '', created_at: m.created_at, chat_messages: [] });
    t.chat_messages.push({ sender: m.author_account_uuid ? 'human' : 'assistant', created_at: m.created_at, text: m.text });
  }
  return [...threads.values()];
}
const asCloud = j => (Array.isArray(j) ? j : Array.isArray(j?.claude_code_cloud) ? j.claude_code_cloud : []);

// Returns { conversations: [...], projects: [...] | null } from a zip, folder, or json path.
export function loadChatExport(input) {
  const p = path.resolve(input);
  if (!fs.existsSync(p)) throw new Error(`can't find ${p}`);
  const parse = (b, what) => { try { return JSON.parse(b.toString('utf8')); } catch (e) { throw new Error(`${what} isn't valid JSON (${e.message})`); } };
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    const cm = findFiles(p, /^messages\.json$/).find(f => CLOUD_MSG_RE.test(f.split(path.sep).join('/')));
    if (cm) { const cj = path.join(path.dirname(cm), 'channels.json'); return { conversations: cloudConversations(parse(fs.readFileSync(cm), 'messages.json'), fs.existsSync(cj) ? parse(fs.readFileSync(cj), 'channels.json') : []), projects: null }; }
    const cs = findFiles(p, CONV_RE).sort();
    if (!cs.length) throw new Error(`no conversations.json inside ${p}`);
    const pj = path.join(path.dirname(cs[0]), 'projects.json');
    return { conversations: cs.flatMap(c => asList(parse(fs.readFileSync(c), path.basename(c)))), projects: fs.existsSync(pj) ? parse(fs.readFileSync(pj), 'projects.json') : null };
  }
  const head = Buffer.alloc(2); { const fd = fs.openSync(p, 'r'); fs.readSync(fd, head, 0, 2, 0); fs.closeSync(fd); }
  if (/\.zip$/i.test(p) || head.toString('latin1') === 'PK') {
    const z = readZip(p);
    try {
      const cm = z.names.find(n => CLOUD_MSG_RE.test(n));
      if (cm) { const cj = z.names.find(n => /(^|\/)claude_code_cloud\/channels\/channels\.json$/.test(n)); return { conversations: cloudConversations(parse(z.read(cm), cm), cj ? parse(z.read(cj), cj) : []), projects: null }; }
      if (z.names.some(n => CLOUD_ANY_RE.test(n))) throw new Error('this part of the cloud export holds only tool logs, no messages. The one that counts is claude_code_cloud-000.zip');
      const cns = z.names.filter(n => CONV_RE.test(n.split('/').pop())).sort();
      if (!cns.length) throw new Error('this zip has no conversations.json. Is it a Claude or ChatGPT data export?');
      const pn = z.names.find(n => /(^|\/)projects\.json$/.test(n));
      return { conversations: cns.flatMap(n => asList(parse(z.read(n), n))), projects: pn ? parse(z.read(pn), 'projects.json') : null };
    } finally { z.close(); }
  }
  const pj = path.join(path.dirname(p), 'projects.json');
  return { conversations: asList(parse(fs.readFileSync(p), path.basename(p))), projects: fs.existsSync(pj) ? parse(fs.readFileSync(pj), 'projects.json') : null };
}

// ChatGPT conversations carry a "mapping" tree of nodes; Claude ones carry a flat "chat_messages" list.
export function detectProvider(list) {
  for (const c of list.slice(0, 50)) {
    if (c && typeof c === 'object') {
      if (c._cloud) return 'cloud';
      if (c.mapping && typeof c.mapping === 'object') return 'chatgpt';
      if (Array.isArray(c.chat_messages)) return 'claude';
    }
  }
  return 'claude';
}

// ---------- per-app readers: both return [{ ts, sender, text, model, artifacts, webSearches, attachments, images, voice, codeRuns }] ----------
function claudeText(m) {
  const parts = [];
  if (Array.isArray(m.content)) for (const b of m.content) if (b && b.type === 'text' && typeof b.text === 'string') parts.push(b.text);
  if (parts.length) return parts.join('\n');
  if (typeof m.text === 'string') return m.text;
  return typeof m.content === 'string' ? m.content : '';
}
function claudeMessages(conv) {
  const raw = (Array.isArray(conv.chat_messages) && conv.chat_messages) || (Array.isArray(conv.messages) && conv.messages) || [];
  const out = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const ts = Date.parse(m.created_at || m.updated_at || m.timestamp || conv.created_at);
    if (!ts) continue;
    const role = String(m.sender || m.role || m.author?.role || m.author || '').toLowerCase();
    const x = { ts, sender: role === 'assistant' ? 'assistant' : role === 'human' || role === 'user' ? 'human' : 'other', text: claudeText(m).trim(),
      model: m.model || conv.model, artifacts: 0, webSearches: 0, images: 0, voice: 0, codeRuns: 0,
      attachments: (m.attachments?.length || 0) + (m.files?.length || 0) };
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b?.type !== 'tool_use') continue;
      if (/artifact/i.test(b.name || '') && (b.input?.command || 'create') === 'create') x.artifacts++;
      if (/web_search/i.test(b.name || '')) x.webSearches++;
    }
    out.push(x);
  }
  return { name: conv.name, messages: out, rawCount: raw.length, keys: raw[0] && typeof raw[0] === 'object' ? Object.keys(raw[0]) : null, custom: false };
}
function chatgptMessages(conv) {
  const nodes = Object.values(conv.mapping || {});
  const out = [];
  const convTs = (Number(conv.create_time) || 0) * 1000;
  let keys = null;
  for (const n of nodes) {
    const m = n?.message; if (!m || typeof m !== 'object') continue;
    keys ||= Object.keys(m);
    const role = m.author?.role;
    if (role === 'system' || m.metadata?.is_visually_hidden_from_conversation) continue;
    const ts = (Number(m.create_time) || 0) * 1000 || convTs;
    if (!ts) continue;
    const c = m.content || {};
    const x = { ts, sender: role === 'user' ? 'human' : role === 'assistant' ? 'assistant' : 'other', text: '',
      model: m.metadata?.model_slug || conv.default_model_slug, artifacts: 0, webSearches: 0, images: 0, voice: 0, codeRuns: 0, attachments: 0 };
    const plain = c.content_type === 'text' || c.content_type === 'multimodal_text';
    for (const p of Array.isArray(c.parts) ? c.parts : []) {
      if (typeof p === 'string') { if (plain) x.text += p + '\n'; }
      else if (p?.content_type === 'audio_transcription') { x.text += (p.text || '') + '\n'; x.voice = 1; }
      else if (p?.content_type === 'image_asset_pointer') { if (role === 'tool') x.images++; else if (role === 'user') x.attachments++; }
    }
    x.text = x.text.trim();
    if (role === 'user') x.attachments += m.metadata?.attachments?.length || 0;
    if (role === 'assistant') {
      const to = String(m.recipient || 'all');
      if (/^(web|browser|search)/.test(to)) x.webSearches++;
      if (to === 'python') x.codeRuns++;
      if (/canmore\.create/.test(to)) x.artifacts++;
      // Tool calls and "thinking" turns are not replies the person read.
      if (to !== 'all' || !plain) { x.sender = 'other'; }
    }
    out.push(x);
  }
  return { name: conv.title, messages: out, rawCount: nodes.length, keys, custom: !!(conv.gizmo_id || conv.conversation_template_id) };
}

// Turns one export into the same aggregate shape the Claude Code scanner produces, plus a chat summary.
export function scanChatExport(input, year) {
  const { conversations, projects } = loadChatExport(input);
  const list = asList(conversations);
  const provider = PROVIDERS[detectProvider(list)];
  const reader = provider.key === 'chatgpt' ? chatgptMessages : claudeMessages;
  const A = newAgg();
  const YEAR_START = new Date(year, 0, 1).getTime();
  const minuteMap = new Uint8Array(367 * 1440);
  const mark = (from, to) => { const a = Math.max(0, Math.floor((from - YEAR_START) / 60000)), b = Math.min(minuteMap.length - 1, Math.floor((to - YEAR_START) / 60000)); for (let i = a; i <= b; i++) minuteMap[i] = 1; };
  const day = k => (A.days[k] ||= { prompts: 0, msgs: 0, minutes: 0, tokens: 0, sessions: 0 });
  // What the file held, so a format we don't recognise is reported instead of read as zero.
  const seen = { conversations: 0, messages: 0, inYear: 0, years: {}, convKeys: null, msgKeys: null };
  const chat = { provider: provider.key, label: provider.label, conversations: 0, messages: 0, prompts: 0, artifacts: 0, attachments: 0, webSearches: 0,
    images: 0, voiceChats: 0, codeRuns: 0, customChats: 0, projects: 0, longest: null, firstDay: null, lastDay: null };

  for (const conv of list) {
    if (!conv || typeof conv !== 'object') continue;
    seen.conversations++; seen.convKeys ||= Object.keys(conv).slice(0, 12);
    const r = reader(conv);
    seen.messages += r.rawCount; if (r.keys) seen.msgKeys ||= r.keys.slice(0, 12);
    for (const x of r.messages) inc(seen.years, new Date(x.ts).getFullYear());
    const msgs = r.messages.filter(x => new Date(x.ts).getFullYear() === year).sort((a, b) => a.ts - b.ts);
    seen.inYear += msgs.length;
    if (!msgs.length) continue;
    const S = { start: msgs[0].ts, end: msgs.at(-1).ts, activeMs: 0, prompts: 0, msgs: 0, text: '', textPrompts: 0, days: new Set(), voice: 0, count: 0 };
    const C = { artifacts: 0, attachments: 0, webSearches: 0, images: 0, codeRuns: 0, messages: 0 };
    let last = 0;
    for (const x of msgs) {
      const ts = x.ts, d = new Date(ts), dk = dayKey(d);
      if (last && ts > last) { const add = Math.min(ts - last, GAP_CAP_MS); S.activeMs += add; day(dk).minutes += add / 60000; mark(ts - add, ts); }
      else mark(ts, ts);
      if (ts > last) last = ts;
      S.days.add(dk);
      C.artifacts += x.artifacts; C.attachments += x.attachments; C.webSearches += x.webSearches; C.images += x.images; C.codeRuns += x.codeRuns;
      if (x.voice) S.voice = 1;
      if (x.sender === 'assistant') {
        C.messages++; S.count++; S.msgs++; A.assistantTurns++; day(dk).msgs++;
        if (x.text) scoreReply(A, x.text);
        if (typeof x.model === 'string' && x.model && x.model !== 'auto') (A.models[x.model] ||= { msgs: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }).msgs++;
      } else if (x.sender === 'human') {
        C.messages++; S.count++;
        if (!x.text) continue;
        A.prompts++; S.prompts++; day(dk).prompts++;
        A.hours[d.getHours()]++; A.weekdays[d.getDay()]++;
        inc(A.entrypoints, provider.entry);
        const words = scorePrompt(A, x.text);
        if (S.textPrompts < 3) { S.text += ' ' + x.text.slice(0, 1500); S.textPrompts++; }
        if (!A.firstPrompt || ts < A.firstPrompt.ts) A.firstPrompt = { ts, text: x.text.replace(/\s+/g, ' ').slice(0, 160), project: conv._project || provider.app };
        if (!A.longestPrompt || words > A.longestPrompt.words) A.longestPrompt = { ts, words };
      }
    }
    if (!S.prompts) continue;
    chat.conversations++; chat.prompts += S.prompts; chat.messages += C.messages;
    chat.artifacts += C.artifacts; chat.attachments += C.attachments; chat.webSearches += C.webSearches; chat.images += C.images; chat.codeRuns += C.codeRuns;
    A.webSearches += C.webSearches;
    if (S.voice) chat.voiceChats++;
    if (r.custom) chat.customChats++;
    for (const k of S.days) day(k).sessions++;
    if (!chat.longest || S.count > chat.longest.messages)
      chat.longest = { name: String(r.name || '').trim().slice(0, 80) || 'Untitled chat', messages: S.count, date: dayKey(new Date(S.start)) };
    A.sessions.push({
      project: conv._project || provider.project, cwd: null, start: S.start, end: S.end, activeMin: Math.round(S.activeMs / 60000),
      prompts: S.prompts, msgs: S.msgs, tokens: 0, entry: provider.entry, cat: categorize(S.text), weekday: new Date(S.start).getDay(),
    });
  }
  const dayKeys = Object.keys(A.days).sort();
  chat.firstDay = dayKeys[0] || null; chat.lastDay = dayKeys.at(-1) || null;
  if (Array.isArray(projects)) chat.projects = projects.filter(p => !p?.created_at || new Date(p.created_at).getFullYear() === year).length;
  return { agg: A, minuteMap, chat, seen, provider };
}
