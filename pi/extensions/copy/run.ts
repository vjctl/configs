/**
 * The `run` action on shell code blocks: the code runs in the user's login shell, spawned from
 * pi's own process. pi's sandbox wraps only the bash tool, so this runs unsandboxed, like a
 * command typed in a new terminal. pi's own `PI_*` variables are left out of its environment.
 *
 * The output lands in the chat as a `code-run` entry when the command exits. Entries stay out
 * of the model's context. There is no terminal, so a command that reads input sees none.
 *
 * A fence runs when its tag is a shell. An untagged fence and a prompt transcript run what
 * `fences.ts` finds there, which for an untagged fence is only a script of command lines.
 */

import { spawn } from "node:child_process";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { truncateTail } from "@earendil-works/pi-coding-agent";
import { Box, type Component, Text, truncateToWidth } from "@earendil-works/pi-tui";
import { earlierCount } from "../lib/custom-tui/cell-chrome.ts";
import { fenceCommands, fenceKey } from "./fences.ts";
import type { CellAction } from "./registry.ts";

const ENTRY = "code-run";
/** Output rows a collapsed entry shows. */
const PREVIEW_ROWS = 10;

/**
 * Fence languages that run, and the shell for each; the tags without a shell use the login shell.
 * The empty key is an untagged fence, which `fences.ts` runs only when its code is all commands.
 */
const SHELLS: Record<string, string | undefined> = {
	"": undefined,
	sh: undefined,
	shell: undefined,
	"shell-session": undefined,
	console: undefined,
	terminal: undefined,
	zsh: "zsh",
	bash: "bash",
	fish: "fish",
};

export interface RunResult {
	command: string;
	shell: string;
	exitCode: number | null;
	signal: string | null;
	ms: number;
	output: string;
	truncated: boolean;
}

/** The shell for a fence language, or undefined when the language doesn't run. */
export function shellFor(lang: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
	const key = fenceKey(lang);
	if (!(key in SHELLS)) return undefined;
	return SHELLS[key] ?? env.SHELL ?? "/bin/sh";
}

/** pi's environment without pi's own variables. */
export function runEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	return Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith("PI_")));
}

/** Run `code` in a login `shell` in `cwd`, stdout and stderr interleaved. */
export function runShell(code: string, shell: string, cwd: string, signal?: AbortSignal): Promise<RunResult> {
	const started = Date.now();
	return new Promise((resolve) => {
		const child = spawn(shell, ["-l", "-c", code], { cwd, env: runEnv(), stdio: ["ignore", "pipe", "pipe"], signal });
		const chunks: Buffer[] = [];
		child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
		child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk));
		const done = (exitCode: number | null, killed: string | null, extra = "") => {
			const tail = truncateTail(Buffer.concat(chunks).toString("utf-8") + extra);
			resolve({ command: code, shell, exitCode, signal: killed, ms: Date.now() - started, output: tail.content, truncated: tail.truncated });
		};
		child.on("error", (error) => done(null, null, `${error.message}\n`));
		child.on("close", (exitCode, killed) => done(exitCode, killed));
	});
}

/** Wires the action to the chat: results become `code-run` entries; shutdown stops what still runs. */
export function registerRun(pi: ExtensionAPI): (code: string, lang: string) => CellAction | undefined {
	let cwd = process.cwd();
	let stop = new AbortController();
	pi.on("session_start", (_event, ctx) => {
		cwd = ctx.cwd;
	});
	pi.on("session_shutdown", () => {
		stop.abort();
		stop = new AbortController();
	});
	pi.registerEntryRenderer<RunResult>(ENTRY, (entry, { expanded }, th) => (entry.data ? renderRun(entry.data, expanded, th) : undefined));

	return (code, lang) => {
		const shell = shellFor(lang);
		if (!shell) return undefined;
		const commands = fenceCommands(code, lang);
		if (!commands) return undefined;
		return {
			label: "run",
			run: async () => {
				void runShell(commands, shell, cwd, stop.signal).then((result) => pi.appendEntry<RunResult>(ENTRY, result));
				return "Running…";
			},
		};
	};
}

export function renderRun(result: RunResult, expanded: boolean, th: Theme): Component {
	const ok = result.exitCode === 0;
	const status = result.signal ? th.fg("error", result.signal) : ok ? th.fg("success", "✔") : th.fg("error", `exit ${result.exitCode ?? "?"}`);
	const firstLine = result.command.trim().split("\n", 1)[0] ?? "";
	const title = `${th.fg("toolTitle", th.bold("run"))}  ${th.fg("muted", firstLine)}  ${status} ${th.fg("dim", `${(result.ms / 1000).toFixed(1)}s`)}`;
	const lines = result.output.replace(/\n$/, "").split("\n");
	const shown = expanded || lines.length <= PREVIEW_ROWS ? lines : lines.slice(-PREVIEW_ROWS);
	const hidden = lines.length - shown.length;
	const notes = [
		...(hidden > 0 ? [th.fg("dim", earlierCount(hidden))] : []),
		...(result.truncated && expanded ? [th.fg("dim", "… earlier output dropped")] : []),
	];
	// Built once: `Text` caches its wrapping per width, and pi renders every cell on every frame.
	const output = result.output.trim() ? new Text(th.fg("toolOutput", shown.join("\n")), 0, 0) : undefined;
	const box = new Box(1, 1, (text: string) => th.bg(ok ? "toolSuccessBg" : "toolErrorBg", text));
	box.addChild({
		render: (width: number) => [truncateToWidth(title, width), ...notes],
		invalidate: () => {},
	});
	box.addChild(output ?? { render: () => [th.fg("dim", "(no output)")], invalidate: () => {} });
	return box;
}
