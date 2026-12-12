// Adapted from always-further/nono-packs pi at commit 0817a30923eb633da9f3ac87bdfb085e0ead7724.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from "node:fs";
import type { ExtensionAPI, ToolResultEvent } from "@earendil-works/pi-coding-agent";

const DENIAL_PATTERNS = [
  /operation not permitted/i,
  /permission denied/i,
  /\bEACCES\b/i,
  /\bEPERM\b/i,
  /landlock/i,
  /sandbox(?:ed)?:?\s+deny/i,
  /sandbox denied/i,
];

const SYSTEM_CONTEXT = `
You are running inside nono, an outer OS-level sandbox. Its filesystem and network limits are enforced before Pi starts. Pi approvals, retries, chmod, chown, sudo, or operating-system privacy settings cannot grant access that nono has not allowed.

When an operation fails with a likely sandbox denial, follow the nono skill. Offer either a one-off grant or a validated profile draft. Do not silently change the active profile.
`.trim();

const DENIAL_GUIDANCE = `
[nono sandbox diagnostic]
This looks like an outer nono sandbox denial, not a Unix permission problem.

Diagnose filesystem access with:
  nono why --self --path <blocked-path> --op <read|write|readwrite>

Offer exactly two options:
  A. Restart with a one-off --read or --allow grant.
  B. Create a minimal profile draft and validate it with:
     nono profile validate --draft <name>

Do not promote the draft. Report its path, validation result, and requested capabilities.
`.trim();

function textFromEvent(event: ToolResultEvent): string {
  return event.content
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

function looksLikeDenial(event: ToolResultEvent): boolean {
  if (!event.isError) return false;
  const output = [event.toolName, textFromEvent(event), JSON.stringify(event.details ?? {})].join("\n");
  return DENIAL_PATTERNS.some((pattern) => pattern.test(output));
}

export default function (pi: ExtensionAPI) {
  const capFile = process.env.NONO_CAP_FILE;
  if (!capFile) return;

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.hasUI) ctx.ui.setStatus("nono", "nono sandbox");
  });

  pi.on("before_agent_start", async (event) => ({
    systemPrompt: `${event.systemPrompt}\n\n${SYSTEM_CONTEXT}`,
  }));

  pi.on("tool_result", async (event, ctx) => {
    if (!looksLikeDenial(event)) return;

    if (ctx.hasUI) ctx.ui.notify("nono sandbox denial detected", "warning");
    return {
      content: [...event.content, { type: "text" as const, text: DENIAL_GUIDANCE }],
      isError: true,
    };
  });

  pi.registerCommand("nono-status", {
    description: "Show nono sandbox status for this Pi session",
    handler: async (_args, ctx) => {
      if (!existsSync(capFile)) {
        ctx.ui.notify(`nono capability file is not readable: ${capFile}`, "warning");
        return;
      }

      const summary = readFileSync(capFile, "utf8").split("\n").slice(0, 12).join("\n").trim();
      ctx.ui.notify(summary || `nono capability file is empty: ${capFile}`, "info");
    },
  });
}
