import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const DIR = join(homedir(), ".pi/agent/stash");
const fileFor = (cwd: string) =>
  join(DIR, `${createHash("sha256").update(cwd).digest("hex").slice(0, 16)}.json`);

async function load(cwd: string): Promise<string[]> {
  try {
    return JSON.parse(await readFile(fileFor(cwd), "utf8"));
  } catch {
    return [];
  }
}

async function save(cwd: string, drafts: string[]): Promise<void> {
  await mkdir(DIR, { recursive: true });
  await writeFile(fileFor(cwd), JSON.stringify(drafts));
}

async function toggle(ctx: ExtensionContext): Promise<void> {
  const text = ctx.ui.getEditorText();
  const drafts = await load(ctx.cwd);

  if (text.trim()) {
    drafts.push(text);
    await save(ctx.cwd, drafts);
    ctx.ui.setEditorText("");
    ctx.ui.notify(`Stashed (${drafts.length})`, "info");
    return;
  }

  const draft = drafts.pop();
  if (draft === undefined) return ctx.ui.notify("Stash is empty", "info");
  await save(ctx.cwd, drafts);
  ctx.ui.setEditorText(draft);
  ctx.ui.notify(`Restored (${drafts.length} left)`, "info");
}

export default function (pi: ExtensionAPI) {
  pi.registerShortcut("ctrl+shift+s", { description: "Stash / restore prompt", handler: toggle });
  pi.registerCommand("stash", {
    description: "Stash editor text, or restore newest draft if empty",
    handler: (_args, ctx) => toggle(ctx),
  });
}
