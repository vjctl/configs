import { execFile } from "node:child_process";
import { copyFile, mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

// Snapshot the work tree into a hidden git ref before each agent run, keyed by the
// conversation point it starts from. On /tree navigation, offer to restore files.
// Uses a throwaway index, so the user's index, branches and stash are untouched.

const ROOT_KEY = "root";
const ID = {
  GIT_AUTHOR_NAME: "pi-rewind",
  GIT_AUTHOR_EMAIL: "pi-rewind@localhost",
  GIT_COMMITTER_NAME: "pi-rewind",
  GIT_COMMITTER_EMAIL: "pi-rewind@localhost",
};

const git = (cwd: string, args: string[], env: Record<string, string> = {}, input?: string) =>
  new Promise<string>((done, fail) => {
    const child = execFile(
      "git",
      args,
      { cwd, env: { ...process.env, ...env }, maxBuffer: 64 << 20 },
      (err, stdout, stderr) => (err ? fail(new Error(String(stderr || err.message).trim())) : done(stdout)),
    );
    if (input !== undefined) child.stdin?.end(input);
  });

async function snapshotTree(root: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "pi-rewind-"));
  const index = join(dir, "index");
  try {
    const real = resolve(root, (await git(root, ["rev-parse", "--git-path", "index"])).trim());
    await copyFile(real, index).catch(() => {}); // fresh repo has no index
    const env = { GIT_INDEX_FILE: index };
    await git(root, ["add", "-A", "--", "."], env);
    return (await git(root, ["write-tree"], env)).trim();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export default function (pi: ExtensionAPI) {
  let root: string | undefined;
  let ref = "";
  let snapshots = new Map<string, string>(); // conversation point -> tree

  const save = async (key: string): Promise<string> => {
    const tree = await snapshotTree(root!);
    if (snapshots.get(key) !== tree) {
      const parent = await git(root!, ["rev-parse", "--verify", "--quiet", ref]).then((s) => s.trim(), () => "");
      const commit = (
        await git(root!, ["commit-tree", "--no-gpg-sign", tree, ...(parent ? ["-p", parent] : []), "-m", key], ID)
      ).trim();
      await git(root!, ["update-ref", ref, commit]);
      snapshots.set(key, tree);
    }
    return tree;
  };

  // Snapshot for a point; non-agent entries share the one before them.
  // A point in the middle of a run has none.
  const snapshotFor = (ctx: ExtensionContext, leaf: string | null): string | undefined => {
    let id = leaf;
    for (;;) {
      const key = id ?? ROOT_KEY;
      if (snapshots.has(key)) return snapshots.get(key);
      if (!id) return undefined;
      const entry = ctx.sessionManager.getEntry(id) as
        | { type?: string; parentId: string | null; message?: { role?: string } }
        | undefined;
      const role = entry?.type === "message" ? entry.message?.role : undefined;
      if (!entry || role === "assistant" || role === "toolResult") return undefined;
      id = entry.parentId;
    }
  };

  pi.on("session_start", async (_event, ctx) => {
    snapshots = new Map();
    root = await git(ctx.cwd, ["rev-parse", "--show-toplevel"]).then((s) => s.trim(), () => undefined);
    if (!root) return;
    ref = `refs/rewind/${ctx.sessionManager.getSessionId()}`;
    const log = await git(root, ["log", "--format=%T %s", ref]).catch(() => "");
    for (const line of log.split("\n")) {
      const i = line.indexOf(" ");
      const [tree, key] = [line.slice(0, i), line.slice(i + 1)];
      if (tree && key && !snapshots.has(key)) snapshots.set(key, tree);
    }
  });

  // Key = the entry before the user message that starts the run.
  pi.on("agent_start", async (_event, ctx) => {
    if (!root) return;
    const leaf = ctx.sessionManager.getLeafId();
    const entry = leaf ? ctx.sessionManager.getEntry(leaf) : undefined;
    const isUser = entry?.type === "message" && (entry as { message?: { role?: string } }).message?.role === "user";
    try {
      await save((isUser ? entry!.parentId : leaf) ?? ROOT_KEY);
    } catch (e) {
      if (ctx.hasUI) ctx.ui.notify(`Rewind snapshot failed: ${(e as Error).message}`, "warning");
    }
  });

  pi.on("session_tree", async (event, ctx) => {
    if (!root || event.fromExtension || !ctx.hasUI) return;
    const target = snapshotFor(ctx, event.newLeafId);
    if (!target) return;
    try {
      // Save current files under the old point so rewinding forward restores them.
      const current = await save(event.oldLeafId ?? ROOT_KEY);
      const raw = (await git(root, ["diff", "--no-renames", "--raw", "-z", target, current])).split("\0").filter(Boolean);
      const write: string[] = [];
      const remove: string[] = [];
      for (let i = 0; i + 1 < raw.length; i += 2) {
        const [oldMode, newMode, , , status] = raw[i]!.slice(1).split(" ");
        if (oldMode === "160000" || newMode === "160000") continue; // submodules
        (status === "A" ? remove : write).push(raw[i + 1]!);
      }
      const paths = [...write, ...remove];
      if (!paths.length) return;

      const shown = paths.slice(0, 3).join(", ") + (paths.length > 3 ? `, +${paths.length - 3} more` : "");
      const restore = `Restore files to that point (${paths.length} changed: ${shown})`;
      if ((await ctx.ui.select("Files changed since then", [restore, "Keep current files"])) !== restore) return;

      for (const p of remove) await unlink(join(root, p)).catch(() => {});
      if (write.length) {
        await git(
          root,
          ["restore", `--source=${target}`, "--worktree", "--pathspec-from-file=-", "--pathspec-file-nul"],
          {},
          `${write.join("\0")}\0`,
        );
      }
      ctx.ui.notify(`Restored ${paths.length} file(s)`, "info");
    } catch (e) {
      ctx.ui.notify(`Rewind failed: ${(e as Error).message}`, "error");
    }
  });
}
