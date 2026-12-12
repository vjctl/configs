---
name: nono
description: Diagnose nono sandbox denials and recommend the narrowest one-off grant or validated profile draft. Use when an operation fails with Permission denied, Operation not permitted, EACCES, EPERM, Landlock, or a sandbox-denied error.
compatibility: Requires Pi running inside nono.
---

# Working inside nono

nono enforces filesystem and network capabilities outside Pi. Pi approvals, retries, `chmod`, `chown`, `sudo`, and operating-system privacy settings cannot expand those capabilities.

## Diagnose

1. Identify the exact operation and blocked path from the failure.
2. For filesystem access, run `nono why --self --path <blocked-path> --op read`, using `write` or `readwrite` when appropriate.
3. Check `$NONO_CAP_FILE` or `/nono-status` for the current session's capability summary if useful.

## Offer two remedies

1. **One-off restart:** use `--read <path>` for read access or `--allow <path>` for write access, with the minimum path needed.
2. **Profile draft:** create a minimal draft under `~/.config/nono/profile-drafts/` and validate it with `nono profile validate --draft <name>`.

Do not edit or promote the active profile automatically. Report the draft path, validation result, and each requested capability with its reason. Follow the user's declarative configuration workflow when they ask to make a permanent change.

Never suggest bypassing a denial through another path or changing Unix permissions; request only the narrowest capability that resolves the operation.
