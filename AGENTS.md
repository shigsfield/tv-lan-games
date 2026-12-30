# AGENTS.md

Shared instructions for all AI coding agents (AntiGravity, ChatGPT Codex, Claude Code, Cursor, Muse, and others) working in this repository.

## Project Context
- **App:** アクワイア（Acquire）— Living-room TV (`/tv`) + Smartphone (`/play`) local Wi-Fi multiplayer board game in Japanese.
- **Stack:** TypeScript 5.7, Node.js 22, Express 4, Socket.io 4, Zod 3, React 19, Vite 6, esbuild, Vitest 3, Vanilla CSS (`DESIGN.md` v0.7 tokens with 8 color packs + bundled `@fontsource` fonts).
- **Install:** `npm install`
- **Test:** `npm test`
- **Lint / Typecheck:** `npm run typecheck`
- **Build:** `npm run build` (outputs `dist/client/` and single-file `dist/server.cjs`)
- **Zero-CUI Launch:** `start.command` (macOS double-click) / `start.bat` (Windows double-click)

## Hard Workflow Rules
1. **Never push directly to `main`.** Always create a branch from `main` using `agent/<agent-name>/<short-kebab-slug>` (e.g., `agent/antigravity/fix-parser`, `agent/codex/add-retry`) and open a Pull Request.
2. **Never force-push to `main`** and avoid force-pushing an active PR branch after review comments have started.
3. **Human merge gate:** Agents may author PRs, respond to feedback, and post code reviews, but **never merge PRs**.
4. **Keep changes scoped:** Touch only the files needed for the requested task. Do not reformat or refactor unrelated code.
5. **Privacy & security first:** Never commit `.env` files, API keys, tokens, private keys, personal emails, or sensitive user data.
6. **Verify before opening a PR:** Run relevant tests/checks once as the authoring agent and include the exact commands and results in the PR description. Reviewing agents should inspect the diff and CI checks rather than redundantly re-running full heavy suites unless confirming a specific bug.

## Code Review Rules (Pragmatic P0/P1 Focus)
When reviewing Pull Requests (including Codex Automatic Review, `@codex review`, AntiGravity `pr-review`, or other peer agents):
- **Flag P0 (Blockers):**
  - Security vulnerabilities (injection, auth/permission bypass, unsafe parsing, path traversal).
  - Secret or privacy leaks (hardcoded credentials, `.env` files, personal emails/PII, exposing private data).
  - Crashes, data loss, race conditions, or broken core behavior.
- **Flag P1 (Important):**
  - Real regressions or logic bugs.
  - Unhandled edge cases or error paths likely to fail in practice.
  - Missing tests for new or modified critical behavior.
  - Resource leaks or major performance bottlenecks.
- **Skip noise:** Do **not** leave blocking comments for formatting, subjective naming preferences, minor style nitpicks, or speculative refactors outside the PR's scope.

## Multi-Agent Anti-Loop Policy
- Limit automated review-and-fix cycles to **at most 2 rounds** per PR.
- If a finding is still contested, ambiguous, or unresolved after 2 rounds, **stop**, summarize the trade-off clearly in a PR comment, and escalate to the human repository owner.

## Skills
- Reusable workflow skills for this repository live in `.agents/skills/` (symlinked to `.claude/skills/`).
- The canonical personal library lives in `shigsfield/ai-hub` (sync locally via `scripts/link-local.sh` or into this repo via `scripts/sync-to-project.sh`).
