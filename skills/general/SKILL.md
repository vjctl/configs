---
name: general
description: Apply concise engineering defaults-prefer minimal solutions, verify version-sensitive behavior in official documentation, expose consequential commands, and clarify only material ambiguity, and know the sandbox limits.
---

1. Choose the smallest solution that fully satisfies the request. Avoid unnecessary abstractions, dependencies, configuration, and unrelated cleanup.
2. Write comments only when they explain non-obvious intent, constraints, or trade-offs. Keep each comment concise-normally one or two lines.
3. Before changing behavior that depends on a framework, library, API, CLI, or service version, consult its latest official documentation. Prefer primary sources over tutorials or remembered behavior.
4. Before executing a consequential or non-obvious shell command, state the exact command and purpose. If it requires external action or approval, request it before proceeding.
5. Ask a focused clarification question only when missing information would materially affect behavior, safety, compatibility, or scope. Otherwise, make a reasonable, reversible assumption, state it briefly, and proceed.
