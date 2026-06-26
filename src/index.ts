#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import * as path from "path";
import {
  getActiveVaultPath,
  getActiveVaultName,
  listVaults,
  switchVault,
} from "./config.js";
import {
  getAllNotes,
  getAllFolders,
  readNote,
  createNote,
  updateNote,
  appendToNote,
  moveNote,
  deleteNote,
  searchNotes,
  searchByFrontmatter,
  extractWikilinks,
  getBacklinks,
  getAllTags,
  getOrCreateTodayNote,
  getRecentNotes,
  getVaultStats,
} from "./vault.js";

// ─── Server ───────────────────────────────────────────────────────────────────

const server = new Server(
  { name: "obsidian-brainstorm", version: "2.0.0" },
  { capabilities: { tools: {}, resources: {} } }
);

// ─── Resources ────────────────────────────────────────────────────────────────

server.setRequestHandler(ListResourcesRequestSchema, async () => {
  try {
    const vault = getActiveVaultPath();
    const vaultName = getActiveVaultName();
    const notes = getAllNotes(vault);
    return {
      resources: notes.map((notePath) => ({
        uri: `obsidian-brainstorm://${vaultName}/${notePath.replace(/\\/g, "/")}`,
        name: path.basename(notePath, ".md"),
        description: notePath,
        mimeType: "text/markdown",
      })),
    };
  } catch {
    return { resources: [] };
  }
});

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const uri = request.params.uri;
  const vault = getActiveVaultPath();
  const vaultName = getActiveVaultName();
  const prefix = `obsidian-brainstorm://${vaultName}/`;
  if (!uri.startsWith(prefix)) throw new Error(`Unknown resource URI: ${uri}`);
  const notePath = uri.slice(prefix.length).replace(/\//g, path.sep);
  const content = readNote(vault, notePath);
  return {
    contents: [{ uri, mimeType: "text/markdown", text: content }],
  };
});

// ─── Tools ────────────────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    // ── Vault info ──────────────────────────────────────────────────────────
    {
      name: "get_vault_info",
      description: "Returns the name and path of the active Obsidian vault.",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    {
      name: "get_vault_stats",
      description: "Returns statistics about the vault: note count, word count, top linked notes, folder distribution, and tag count.",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    // ── Multi-vault ─────────────────────────────────────────────────────────
    {
      name: "list_vaults",
      description: "Lists all configured Obsidian vaults and shows which one is currently active.",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    {
      name: "switch_vault",
      description: "Switches the active vault by name. Use list_vaults to see available names.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Name of the vault to activate." },
        },
        required: ["name"],
      },
    },
    // ── Browse ──────────────────────────────────────────────────────────────
    {
      name: "list_folders",
      description: "Lists all folders inside the active Obsidian vault.",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    {
      name: "list_notes",
      description: "Lists all notes (.md files) in the vault. Optionally filter by folder.",
      inputSchema: {
        type: "object",
        properties: {
          folder: { type: "string", description: "Subfolder to filter by (optional). Example: 'Projects'" },
        },
        required: [],
      },
    },
    // ── Read ────────────────────────────────────────────────────────────────
    {
      name: "read_note",
      description: "Reads the full content of a note. Notes larger than 100KB are automatically truncated.",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Relative path of the note inside the vault. Example: 'Projects/My Note.md'" },
        },
        required: ["note_path"],
      },
    },
    // ── Write ───────────────────────────────────────────────────────────────
    {
      name: "create_note",
      description: "Creates a new note in the vault. Fails if the note already exists.",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Where to create the note. Example: 'Ideas/New Idea.md'" },
          content: { type: "string", description: "Markdown content for the new note." },
        },
        required: ["note_path", "content"],
      },
    },
    {
      name: "update_note",
      description: "Replaces the entire content of an existing note.",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Relative path of the note to update." },
          content: { type: "string", description: "New Markdown content (replaces everything)." },
        },
        required: ["note_path", "content"],
      },
    },
    {
      name: "append_to_note",
      description: "Appends text to the end of an existing note without overwriting it.",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Relative path of the note." },
          content: { type: "string", description: "Text to append." },
        },
        required: ["note_path", "content"],
      },
    },
    {
      name: "move_note",
      description: "Moves or renames a note within the vault.",
      inputSchema: {
        type: "object",
        properties: {
          from_path: { type: "string", description: "Current relative path of the note." },
          to_path: { type: "string", description: "New relative path (destination)." },
        },
        required: ["from_path", "to_path"],
      },
    },
    {
      name: "delete_note",
      description: "Moves a note to the vault's .trash folder (safe delete — recoverable from Obsidian).",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Relative path of the note to delete." },
        },
        required: ["note_path"],
      },
    },
    // ── Search ──────────────────────────────────────────────────────────────
    {
      name: "search_notes",
      description: "Searches notes whose title or body contains the given query string. Returns matching notes with a snippet of context.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Text to search for." },
        },
        required: ["query"],
      },
    },
    {
      name: "search_by_frontmatter",
      description: "Finds notes where a YAML frontmatter property matches a value. Example: property='status', value='active'.",
      inputSchema: {
        type: "object",
        properties: {
          property: { type: "string", description: "Frontmatter key to search." },
          value: { type: "string", description: "Value to match (partial match, case-insensitive)." },
        },
        required: ["property", "value"],
      },
    },
    // ── Tags ────────────────────────────────────────────────────────────────
    {
      name: "list_tags",
      description: "Lists all unique tags in the vault (from YAML frontmatter and inline #tags), sorted by frequency.",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    {
      name: "get_notes_by_tag",
      description: "Returns all notes that contain a specific tag.",
      inputSchema: {
        type: "object",
        properties: {
          tag: { type: "string", description: "Tag name to search for (without #). Example: 'project'" },
        },
        required: ["tag"],
      },
    },
    // ── Knowledge Graph ─────────────────────────────────────────────────────
    {
      name: "get_outgoing_links",
      description: "Extracts all [[wikilinks]] from a note — the notes it links to.",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Relative path of the note." },
        },
        required: ["note_path"],
      },
    },
    {
      name: "get_backlinks",
      description: "Finds all notes in the vault that link to the given note (backlinks / incoming links). Useful for exploring your knowledge graph.",
      inputSchema: {
        type: "object",
        properties: {
          note_path: { type: "string", description: "Relative path of the note to find backlinks for." },
        },
        required: ["note_path"],
      },
    },
    // ── Daily Notes ─────────────────────────────────────────────────────────
    {
      name: "get_today_note",
      description: "Gets today's daily note. Creates it automatically if it doesn't exist yet. Respects your Obsidian Daily Notes plugin settings (folder and date format).",
      inputSchema: { type: "object", properties: {}, required: [] },
    },
    {
      name: "append_to_today",
      description: "Quick capture: appends text to today's daily note. Creates the daily note if it doesn't exist.",
      inputSchema: {
        type: "object",
        properties: {
          content: { type: "string", description: "Text to append to today's note." },
        },
        required: ["content"],
      },
    },
    {
      name: "get_recent_notes",
      description: "Returns notes modified in the last N days, sorted by most recently modified.",
      inputSchema: {
        type: "object",
        properties: {
          days: { type: "number", description: "How many days back to look. Default: 7." },
        },
        required: [],
      },
    },
  ],
}));

// ─── Tool handlers ────────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  const ok = (text: string) => ({ content: [{ type: "text" as const, text }] });
  const err = (msg: string) => ({ content: [{ type: "text" as const, text: `❌ ${msg}` }], isError: true });

  try {
    // ── Vault info ──────────────────────────────────────────────────────────
    if (name === "get_vault_info") {
      const vault = getActiveVaultPath();
      const vaultName = getActiveVaultName();
      return ok(`**Vault:** ${vaultName}\n**Path:** ${vault}`);
    }

    if (name === "get_vault_stats") {
      const vault = getActiveVaultPath();
      const vaultName = getActiveVaultName();
      const stats = getVaultStats(vault);
      const topLinked = stats.topLinkedNotes.length > 0
        ? stats.topLinkedNotes.map((t) => `  • ${t.note} (${t.backlinkCount} links)`).join("\n")
        : "  (no links found)";
      const folderBreakdown = Object.entries(stats.notesByFolder)
        .sort((a, b) => b[1] - a[1])
        .map(([f, n]) => `  • ${f}: ${n} note${n !== 1 ? "s" : ""}`)
        .join("\n");
      return ok(
        `## Vault Stats — "${vaultName}"\n\n` +
        `📝 **Notes:** ${stats.totalNotes}\n` +
        `📁 **Folders:** ${stats.totalFolders}\n` +
        `🏷️  **Tags:** ${stats.totalTags}\n` +
        `📖 **Total words:** ${stats.totalWords.toLocaleString()}\n\n` +
        `**Top linked notes:**\n${topLinked}\n\n` +
        `**Notes by folder:**\n${folderBreakdown}`
      );
    }

    // ── Multi-vault ─────────────────────────────────────────────────────────
    if (name === "list_vaults") {
      const vaults = listVaults();
      if (vaults.length === 0) return ok("No vaults configured. Run setup.ps1 or set OBSIDIAN_VAULT_PATH.");
      return ok(
        "**Configured vaults:**\n" +
        vaults.map((v) => `  ${v.active ? "✅" : "  "} **${v.name}** → ${v.path}`).join("\n")
      );
    }

    if (name === "switch_vault") {
      const vaultName = String(args.name);
      switchVault(vaultName);
      return ok(`✅ Switched to vault: **${vaultName}**`);
    }

    // ── Browse ──────────────────────────────────────────────────────────────
    if (name === "list_folders") {
      const vault = getActiveVaultPath();
      const vaultName = getActiveVaultName();
      const folders = getAllFolders(vault);
      return ok(folders.length > 0
        ? `**Folders in "${vaultName}":**\n` + folders.map((f) => `  📁 ${f}`).join("\n")
        : `The vault "${vaultName}" has no subfolders.`
      );
    }

    if (name === "list_notes") {
      const vault = getActiveVaultPath();
      const vaultName = getActiveVaultName();
      const folder = typeof args.folder === "string" ? args.folder : "";
      const notes = getAllNotes(vault, folder);
      const label = folder ? `folder "${folder}"` : `vault "${vaultName}"`;
      return ok(notes.length > 0
        ? `**Notes in ${label} (${notes.length}):**\n` + notes.map((n) => `  📄 ${n}`).join("\n")
        : `No notes found in ${label}.`
      );
    }

    // ── Read ────────────────────────────────────────────────────────────────
    if (name === "read_note") {
      const vault = getActiveVaultPath();
      return ok(readNote(vault, String(args.note_path)));
    }

    // ── Write ───────────────────────────────────────────────────────────────
    if (name === "create_note") {
      const vault = getActiveVaultPath();
      const created = createNote(vault, String(args.note_path), String(args.content));
      return ok(`✅ Note created: **${created}**`);
    }

    if (name === "update_note") {
      const vault = getActiveVaultPath();
      updateNote(vault, String(args.note_path), String(args.content));
      return ok(`✅ Note updated: **${args.note_path}**`);
    }

    if (name === "append_to_note") {
      const vault = getActiveVaultPath();
      appendToNote(vault, String(args.note_path), String(args.content));
      return ok(`✅ Content appended to: **${args.note_path}**`);
    }

    if (name === "move_note") {
      const vault = getActiveVaultPath();
      moveNote(vault, String(args.from_path), String(args.to_path));
      return ok(`✅ Moved: **${args.from_path}** → **${args.to_path}**`);
    }

    if (name === "delete_note") {
      const vault = getActiveVaultPath();
      deleteNote(vault, String(args.note_path));
      return ok(`✅ Note moved to .trash: **${args.note_path}**`);
    }

    // ── Search ──────────────────────────────────────────────────────────────
    if (name === "search_notes") {
      const vault = getActiveVaultPath();
      const results = searchNotes(vault, String(args.query));
      if (results.length === 0) return ok(`No notes found matching "${args.query}".`);
      return ok(
        `**Search results for "${args.query}" (${results.length}):**\n\n` +
        results.map((r) => `📄 **${r.path}**\n   ${r.snippet}`).join("\n\n")
      );
    }

    if (name === "search_by_frontmatter") {
      const vault = getActiveVaultPath();
      const results = searchByFrontmatter(vault, String(args.property), String(args.value));
      if (results.length === 0) return ok(`No notes found where \`${args.property}\` contains "${args.value}".`);
      return ok(
        `**Notes where \`${args.property}\` contains "${args.value}" (${results.length}):**\n` +
        results.map((n) => `  📄 ${n}`).join("\n")
      );
    }

    // ── Tags ────────────────────────────────────────────────────────────────
    if (name === "list_tags") {
      const vault = getActiveVaultPath();
      const tagMap = getAllTags(vault);
      if (tagMap.size === 0) return ok("No tags found in the vault.");
      const sorted = [...tagMap.entries()].sort((a, b) => b[1].length - a[1].length);
      return ok(
        `**Tags in vault (${tagMap.size} unique):**\n` +
        sorted.map(([tag, notes]) => `  #${tag} — ${notes.length} note${notes.length !== 1 ? "s" : ""}`).join("\n")
      );
    }

    if (name === "get_notes_by_tag") {
      const vault = getActiveVaultPath();
      const tag = String(args.tag).replace(/^#/, "");
      const tagMap = getAllTags(vault);
      const notes = tagMap.get(tag) ?? [];
      if (notes.length === 0) return ok(`No notes found with tag #${tag}.`);
      return ok(
        `**Notes with #${tag} (${notes.length}):**\n` +
        notes.map((n) => `  📄 ${n}`).join("\n")
      );
    }

    // ── Knowledge Graph ─────────────────────────────────────────────────────
    if (name === "get_outgoing_links") {
      const vault = getActiveVaultPath();
      const content = readNote(vault, String(args.note_path));
      const links = extractWikilinks(content);
      if (links.length === 0) return ok(`No outgoing links found in "${args.note_path}".`);
      return ok(
        `**Links from "${args.note_path}" (${links.length}):**\n` +
        links.map((l) => `  🔗 [[${l}]]`).join("\n")
      );
    }

    if (name === "get_backlinks") {
      const vault = getActiveVaultPath();
      const backlinks = getBacklinks(vault, String(args.note_path));
      if (backlinks.length === 0) return ok(`No notes link to "${args.note_path}".`);
      return ok(
        `**Notes linking to "${args.note_path}" (${backlinks.length}):**\n` +
        backlinks.map((n) => `  🔗 ${n}`).join("\n")
      );
    }

    // ── Daily Notes ─────────────────────────────────────────────────────────
    if (name === "get_today_note") {
      const vault = getActiveVaultPath();
      const { path: notePath, created, content } = getOrCreateTodayNote(vault);
      const status = created ? "📝 Created today's note" : "📅 Today's note";
      return ok(`${status}: **${notePath}**\n\n---\n\n${content}`);
    }

    if (name === "append_to_today") {
      const vault = getActiveVaultPath();
      const { path: notePath } = getOrCreateTodayNote(vault);
      appendToNote(vault, notePath, String(args.content));
      return ok(`✅ Appended to today's note: **${notePath}**`);
    }

    if (name === "get_recent_notes") {
      const vault = getActiveVaultPath();
      const days = typeof args.days === "number" ? args.days : 7;
      const recent = getRecentNotes(vault, days);
      if (recent.length === 0) return ok(`No notes modified in the last ${days} days.`);
      return ok(
        `**Notes modified in the last ${days} day${days !== 1 ? "s" : ""} (${recent.length}):**\n` +
        recent
          .map((r) => `  📄 ${r.path} — ${r.modifiedAt.toLocaleDateString()}`)
          .join("\n")
      );
    }

    return err(`Unknown tool: ${name}`);
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((e) => {
  console.error("Fatal error:", e);
  process.exit(1);
});
