import * as fs from "fs";
import * as path from "path";
import { safeVaultPath } from "./config.js";

const MAX_NOTE_BYTES = 100 * 1024; // 100KB

// ─── File traversal ───────────────────────────────────────────────────────────

export function getAllNotes(vaultPath: string, subfolder = ""): string[] {
  const dir = subfolder ? path.join(vaultPath, subfolder) : vaultPath;
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(vaultPath, full);
    if (entry.isDirectory()) {
      results.push(...getAllNotes(vaultPath, rel));
    } else if (entry.name.endsWith(".md")) {
      results.push(rel);
    }
  }
  return results;
}

export function getAllFolders(vaultPath: string, base = ""): string[] {
  const dir = base ? path.join(vaultPath, base) : vaultPath;
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const rel = base ? path.join(base, entry.name) : entry.name;
    results.push(rel);
    results.push(...getAllFolders(vaultPath, rel));
  }
  return results;
}

// ─── Note I/O ─────────────────────────────────────────────────────────────────

export function readNote(vaultPath: string, notePath: string): string {
  const full = safeVaultPath(vaultPath, notePath);
  if (!fs.existsSync(full)) throw new Error(`Note not found: ${notePath}`);
  const stat = fs.statSync(full);
  if (stat.size > MAX_NOTE_BYTES) {
    const partial = fs.readFileSync(full, "utf-8").slice(0, MAX_NOTE_BYTES);
    return partial + `\n\n⚠️  Note truncated — file is ${Math.round(stat.size / 1024)}KB (limit: 100KB).`;
  }
  return fs.readFileSync(full, "utf-8");
}

export function writeNote(vaultPath: string, notePath: string, content: string): void {
  const full = safeVaultPath(vaultPath, notePath.endsWith(".md") ? notePath : notePath + ".md");
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf-8");
}

export function createNote(vaultPath: string, notePath: string, content: string): string {
  const normalized = notePath.endsWith(".md") ? notePath : notePath + ".md";
  const full = safeVaultPath(vaultPath, normalized);
  if (fs.existsSync(full)) throw new Error(`Note already exists: ${normalized}`);
  writeNote(vaultPath, normalized, content);
  return normalized;
}

export function appendToNote(vaultPath: string, notePath: string, content: string): void {
  const full = safeVaultPath(vaultPath, notePath);
  if (!fs.existsSync(full)) throw new Error(`Note not found: ${notePath}`);
  fs.appendFileSync(full, "\n" + content, "utf-8");
}

export function updateNote(vaultPath: string, notePath: string, content: string): void {
  const full = safeVaultPath(vaultPath, notePath);
  if (!fs.existsSync(full)) throw new Error(`Note not found: ${notePath}`);
  fs.writeFileSync(full, content, "utf-8");
}

export function moveNote(vaultPath: string, fromPath: string, toPath: string): void {
  const fromFull = safeVaultPath(vaultPath, fromPath);
  const toFull = safeVaultPath(vaultPath, toPath.endsWith(".md") ? toPath : toPath + ".md");
  if (!fs.existsSync(fromFull)) throw new Error(`Note not found: ${fromPath}`);
  if (fs.existsSync(toFull)) throw new Error(`Destination already exists: ${toPath}`);
  fs.mkdirSync(path.dirname(toFull), { recursive: true });
  fs.renameSync(fromFull, toFull);
}

export function deleteNote(vaultPath: string, notePath: string): void {
  const full = safeVaultPath(vaultPath, notePath);
  if (!fs.existsSync(full)) throw new Error(`Note not found: ${notePath}`);
  const trashDir = path.join(vaultPath, ".trash");
  fs.mkdirSync(trashDir, { recursive: true });
  const trashDest = path.join(trashDir, path.basename(notePath));
  // Avoid collision in trash
  const finalDest = fs.existsSync(trashDest)
    ? path.join(trashDir, `${Date.now()}_${path.basename(notePath)}`)
    : trashDest;
  fs.renameSync(full, finalDest);
}

// ─── Frontmatter parser ───────────────────────────────────────────────────────

export interface Frontmatter {
  [key: string]: string | string[] | number | boolean | null;
}

export function parseFrontmatter(content: string): Frontmatter {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const result: Frontmatter = {};
  for (const line of match[1].split(/\r?\n/)) {
    const colonIdx = line.indexOf(":");
    if (colonIdx < 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();
    if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      result[key] = rawVal.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']|["']$/g, ""));
    } else if (rawVal === "true") {
      result[key] = true;
    } else if (rawVal === "false") {
      result[key] = false;
    } else if (!isNaN(Number(rawVal)) && rawVal !== "") {
      result[key] = Number(rawVal);
    } else {
      result[key] = rawVal.replace(/^["']|["']$/g, "") || null;
    }
  }
  return result;
}

// ─── Tags ─────────────────────────────────────────────────────────────────────

export function extractTags(content: string): string[] {
  const tags = new Set<string>();
  // Frontmatter tags field
  const fm = parseFrontmatter(content);
  const fmTags = fm["tags"] ?? fm["tag"];
  if (Array.isArray(fmTags)) fmTags.forEach((t) => tags.add(String(t).replace(/^#/, "")));
  else if (typeof fmTags === "string" && fmTags) tags.add(fmTags.replace(/^#/, ""));

  // Inline #tags (not inside code blocks)
  const stripped = content.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
  for (const m of stripped.matchAll(/#([\w/\-]+)/g)) {
    tags.add(m[1]);
  }
  return [...tags];
}

export function getAllTags(vaultPath: string): Map<string, string[]> {
  const tagMap = new Map<string, string[]>(); // tag → [note paths]
  for (const notePath of getAllNotes(vaultPath)) {
    const content = readNote(vaultPath, notePath);
    for (const tag of extractTags(content)) {
      if (!tagMap.has(tag)) tagMap.set(tag, []);
      tagMap.get(tag)!.push(notePath);
    }
  }
  return tagMap;
}

// ─── Wikilinks / Knowledge Graph ─────────────────────────────────────────────

export function extractWikilinks(content: string): string[] {
  const links: string[] = [];
  for (const m of content.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
    links.push(m[1].trim());
  }
  return [...new Set(links)];
}

export function getBacklinks(vaultPath: string, targetNote: string): string[] {
  const targetBase = path.basename(targetNote, ".md").toLowerCase();
  const backlinks: string[] = [];
  for (const notePath of getAllNotes(vaultPath)) {
    if (notePath === targetNote) continue;
    const content = readNote(vaultPath, notePath);
    const links = extractWikilinks(content);
    if (links.some((l) => l.toLowerCase() === targetBase || l.toLowerCase() === targetNote.toLowerCase())) {
      backlinks.push(notePath);
    }
  }
  return backlinks;
}

// ─── Daily Notes ──────────────────────────────────────────────────────────────

interface DailyNotesConfig {
  folder?: string;
  format?: string;
}

function getDailyNotesConfig(vaultPath: string): DailyNotesConfig {
  const configPath = path.join(vaultPath, ".obsidian", "daily-notes.json");
  if (!fs.existsSync(configPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(configPath, "utf-8")) as DailyNotesConfig;
  } catch {
    return {};
  }
}

function formatDate(date: Date, format: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return format
    .replace("YYYY", String(date.getFullYear()))
    .replace("MM", pad(date.getMonth() + 1))
    .replace("DD", pad(date.getDate()))
    .replace("M", String(date.getMonth() + 1))
    .replace("D", String(date.getDate()));
}

export function getTodayNotePath(vaultPath: string): string {
  const cfg = getDailyNotesConfig(vaultPath);
  const folder = cfg.folder ?? "";
  const format = cfg.format ?? "YYYY-MM-DD";
  const today = new Date();
  const filename = formatDate(today, format) + ".md";
  return folder ? path.join(folder, filename) : filename;
}

export function getOrCreateTodayNote(vaultPath: string): { path: string; created: boolean; content: string } {
  const notePath = getTodayNotePath(vaultPath);
  const full = path.join(vaultPath, notePath);
  if (fs.existsSync(full)) {
    return { path: notePath, created: false, content: fs.readFileSync(full, "utf-8") };
  }
  const today = new Date();
  const dateStr = today.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const initialContent = `# ${path.basename(notePath, ".md")}\n\n*${dateStr}*\n\n`;
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, initialContent, "utf-8");
  return { path: notePath, created: true, content: initialContent };
}

export function getRecentNotes(vaultPath: string, days: number): { path: string; modifiedAt: Date }[] {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const results: { path: string; modifiedAt: Date }[] = [];
  for (const notePath of getAllNotes(vaultPath)) {
    const full = path.join(vaultPath, notePath);
    const stat = fs.statSync(full);
    if (stat.mtimeMs >= cutoff) {
      results.push({ path: notePath, modifiedAt: stat.mtime });
    }
  }
  return results.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());
}

// ─── Search ───────────────────────────────────────────────────────────────────

export function searchNotes(vaultPath: string, query: string): { path: string; snippet: string }[] {
  const q = query.toLowerCase();
  const results: { path: string; snippet: string }[] = [];
  for (const notePath of getAllNotes(vaultPath)) {
    const content = readNote(vaultPath, notePath);
    const titleMatch = path.basename(notePath, ".md").toLowerCase().includes(q);
    const bodyIdx = content.toLowerCase().indexOf(q);
    if (titleMatch || bodyIdx >= 0) {
      let snippet = "(match in title)";
      if (bodyIdx >= 0) {
        const s = Math.max(0, bodyIdx - 80);
        const e = Math.min(content.length, bodyIdx + 120);
        snippet = "..." + content.slice(s, e).replace(/\n/g, " ") + "...";
      }
      results.push({ path: notePath, snippet });
    }
  }
  return results;
}

export function searchByFrontmatter(
  vaultPath: string,
  property: string,
  value: string
): string[] {
  const results: string[] = [];
  const valLower = value.toLowerCase();
  for (const notePath of getAllNotes(vaultPath)) {
    const fm = parseFrontmatter(readNote(vaultPath, notePath));
    const fmVal = fm[property];
    if (fmVal === null || fmVal === undefined) continue;
    const fmStr = Array.isArray(fmVal)
      ? fmVal.map(String).join(",").toLowerCase()
      : String(fmVal).toLowerCase();
    if (fmStr.includes(valLower)) results.push(notePath);
  }
  return results;
}

// ─── Vault stats ──────────────────────────────────────────────────────────────

export interface VaultStats {
  totalNotes: number;
  totalWords: number;
  totalFolders: number;
  totalTags: number;
  topLinkedNotes: { note: string; backlinkCount: number }[];
  notesByFolder: Record<string, number>;
}

export function getVaultStats(vaultPath: string): VaultStats {
  const notes = getAllNotes(vaultPath);
  const folders = getAllFolders(vaultPath);
  let totalWords = 0;
  const linkCounts = new Map<string, number>();
  const notesByFolder: Record<string, number> = {};

  for (const notePath of notes) {
    const content = readNote(vaultPath, notePath);
    totalWords += content.split(/\s+/).filter(Boolean).length;

    const folder = path.dirname(notePath) === "." ? "(root)" : path.dirname(notePath);
    notesByFolder[folder] = (notesByFolder[folder] ?? 0) + 1;

    for (const link of extractWikilinks(content)) {
      linkCounts.set(link, (linkCounts.get(link) ?? 0) + 1);
    }
  }

  const topLinkedNotes = [...linkCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([note, backlinkCount]) => ({ note, backlinkCount }));

  const tagMap = getAllTags(vaultPath);

  return {
    totalNotes: notes.length,
    totalWords,
    totalFolders: folders.length,
    totalTags: tagMap.size,
    topLinkedNotes,
    notesByFolder,
  };
}
