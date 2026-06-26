import * as fs from "fs";
import * as path from "path";
import * as os from "os";

export interface VaultConfig {
  vaults: Record<string, string>; // name → absolute path
  active: string;
}

const CONFIG_DIR = path.join(os.homedir(), "AppData", "Roaming", "obsidian-brainstorm");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

// Environment variable takes top priority — enables npx / marketplace usage
export function getActiveVaultPath(): string {
  const envPath = process.env.OBSIDIAN_VAULT_PATH;
  if (envPath) {
    if (!fs.existsSync(envPath)) {
      throw new Error(`Vault path from OBSIDIAN_VAULT_PATH does not exist: "${envPath}"`);
    }
    return envPath;
  }

  const cfg = readConfig();
  const vaultPath = cfg.vaults[cfg.active];
  if (!vaultPath) {
    throw new Error(
      `No active vault configured. Run setup.ps1 or set the OBSIDIAN_VAULT_PATH environment variable.`
    );
  }
  if (!fs.existsSync(vaultPath)) {
    throw new Error(
      `Active vault "${cfg.active}" path does not exist: "${vaultPath}". Run setup.ps1 to update it.`
    );
  }
  return vaultPath;
}

export function getActiveVaultName(): string {
  if (process.env.OBSIDIAN_VAULT_PATH) {
    return path.basename(process.env.OBSIDIAN_VAULT_PATH);
  }
  const cfg = readConfig();
  return cfg.active || path.basename(cfg.vaults[cfg.active] ?? "");
}

export function readConfig(): VaultConfig {
  if (!fs.existsSync(CONFIG_FILE)) {
    return { vaults: {}, active: "" };
  }
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8")) as VaultConfig;
  } catch {
    return { vaults: {}, active: "" };
  }
}

export function writeConfig(cfg: VaultConfig): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), "utf-8");
}

export function addVault(name: string, vaultPath: string): void {
  if (!fs.existsSync(vaultPath)) throw new Error(`Path does not exist: "${vaultPath}"`);
  const cfg = readConfig();
  cfg.vaults[name] = vaultPath;
  if (!cfg.active) cfg.active = name;
  writeConfig(cfg);
}

export function switchVault(name: string): void {
  const cfg = readConfig();
  if (!cfg.vaults[name]) throw new Error(`Vault "${name}" is not configured.`);
  cfg.active = name;
  writeConfig(cfg);
}

export function listVaults(): { name: string; path: string; active: boolean }[] {
  if (process.env.OBSIDIAN_VAULT_PATH) {
    return [{ name: path.basename(process.env.OBSIDIAN_VAULT_PATH), path: process.env.OBSIDIAN_VAULT_PATH, active: true }];
  }
  const cfg = readConfig();
  return Object.entries(cfg.vaults).map(([name, p]) => ({
    name,
    path: p,
    active: name === cfg.active,
  }));
}

// Validate that a resolved path stays within the vault (prevent path traversal)
export function safeVaultPath(vaultPath: string, userInput: string): string {
  const resolved = path.resolve(vaultPath, userInput);
  if (!resolved.startsWith(path.resolve(vaultPath))) {
    throw new Error(`Path "${userInput}" is outside the vault.`);
  }
  return resolved;
}
