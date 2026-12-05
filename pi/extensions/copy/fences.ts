/**
 * What a fence runs. A tagged fence runs all its code, except that a terminal tag runs only the
 * commands of a prompt transcript: its `$ ` and `% ` lines, with the prompt removed. An untagged
 * fence runs only when every command line in it looks like a command, so pasted prose and log
 * output never run. Which language tags run at all is decided in `run.ts`.
 */

import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";

/** Languages whose fences may show a prompt transcript; an untagged fence may hold one too. */
const TRANSCRIPTS = new Set(["console", "shell-session", "terminal"]);

/** Shell builtins and keywords a command line may start with. */
const BUILTINS = new Set([
	"!",
	".",
	":",
	"[",
	"[[",
	"]]",
	"{",
	"}",
	"alias",
	"bg",
	"bind",
	"break",
	"builtin",
	"case",
	"cd",
	"command",
	"compgen",
	"complete",
	"continue",
	"coproc",
	"declare",
	"dirs",
	"disown",
	"do",
	"done",
	"echo",
	"elif",
	"else",
	"enable",
	"esac",
	"eval",
	"exec",
	"exit",
	"export",
	"false",
	"fc",
	"fg",
	"fi",
	"for",
	"function",
	"getopts",
	"hash",
	"help",
	"history",
	"if",
	"in",
	"jobs",
	"kill",
	"let",
	"local",
	"logout",
	"mapfile",
	"popd",
	"printf",
	"pushd",
	"pwd",
	"read",
	"readarray",
	"readonly",
	"return",
	"select",
	"set",
	"shift",
	"shopt",
	"source",
	"suspend",
	"test",
	"then",
	"time",
	"times",
	"trap",
	"true",
	"type",
	"typeset",
	"ulimit",
	"umask",
	"unalias",
	"unset",
	"until",
	"wait",
	"while",
]);

/** `VAR=value` before the first word sets a variable rather than naming a command. */
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

/** Answers whether `word` names an executable file: a path when it holds `/`, else a file on `PATH`. */
export type ExecutableLookup = (word: string) => boolean;

/** A fence's language tag, lowercased and without extra words such as `title="x"`. */
export function fenceKey(lang: string): string {
	return lang.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? "";
}

/**
 * The commands a fence runs, or undefined when it holds none worth running. A tagged fence runs
 * all its code; a terminal tag and an untagged fence run their prompt transcript's commands when
 * they have one, and an untagged fence runs its code only as a script of command lines.
 */
export function fenceCommands(code: string, lang: string, executable: ExecutableLookup = pathExecutable()): string | undefined {
	if (code.trim() === "") return undefined;
	const key = fenceKey(lang);
	if (key !== "" && !TRANSCRIPTS.has(key)) return code;
	const prompts = promptLines(code);
	const commands = prompts.length > 0 ? prompts.join("\n") : code;
	if (key !== "") return commands;
	const lines = commandLines(commands);
	return lines.length > 0 && lines.every((line) => startsWithCommand(line, executable)) ? commands : undefined;
}

/** An `ExecutableLookup` over `path`, answering each word once. */
export function executableLookup(path: string | undefined = process.env.PATH): ExecutableLookup {
	const dirs = (path ?? "").split(delimiter).filter(Boolean);
	const answers = new Map<string, boolean>();
	return (word) => {
		const known = answers.get(word);
		if (known !== undefined) return known;
		const found = word.includes("/") ? isExecutable(word) : dirs.some((dir) => isExecutable(join(dir, word)));
		answers.set(word, found);
		return found;
	};
}

let shared: ExecutableLookup | undefined;

/** The process-wide lookup, built from `PATH` on first use. */
function pathExecutable(): ExecutableLookup {
	return (shared ??= executableLookup());
}

/** The commands of a prompt transcript: the lines that open with `$ ` or `% `, prompts removed. */
function promptLines(code: string): string[] {
	return code
		.split("\n")
		.filter((line) => line.startsWith("$ ") || line.startsWith("% "))
		.map((line) => line.slice(2).trim());
}

/** The lines that start a command: not blank, not a `#` comment, not a continuation of the line above. */
function commandLines(code: string): string[] {
	const lines: string[] = [];
	let continued = false;
	for (const line of code.split("\n")) {
		if (!continued && line.trim() !== "" && !line.trimStart().startsWith("#")) lines.push(line);
		continued = line.trimEnd().endsWith("\\");
	}
	return lines;
}

/** Whether `line` opens with a builtin, a keyword or an executable. */
function startsWithCommand(line: string, executable: ExecutableLookup): boolean {
	const word = line
		.trim()
		.split(/\s+/)
		.find((part) => !ASSIGNMENT.test(part));
	return word !== undefined && (BUILTINS.has(word) || executable(word));
}

function isExecutable(file: string): boolean {
	try {
		if (!statSync(file).isFile()) return false;
		accessSync(file, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}
