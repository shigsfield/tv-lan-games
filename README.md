# <Project Name>

> Private project created from `shigsfield/project-template`.

## Overview
<!-- Replace with a 2–3 sentence summary of what this project does and why it exists. -->

## Quick Start
<!-- Add install, run, and test commands for this project's stack. -->

```bash
# Install dependencies

# Run locally

# Run tests
```

## Multi-Agent Workflow
This repository is pre-configured for cross-agent collaboration (AntiGravity, ChatGPT Codex, Claude Code, Cursor, Muse, etc.):
- **Always-on rules & P0/P1 review rubric**: [`AGENTS.md`](./AGENTS.md) (symlinked at `CLAUDE.md`).
- **Project skills**: `.agents/skills/` (symlinked at `.claude/skills`). Sync updates anytime from `shigsfield/ai-hub` via `~/ai-hub/scripts/sync-to-project.sh .`.
- **PR safety checks**: `.github/workflows/pr-guardrails.yml` blocks accidentally committed secrets, `.env` files, large binaries, and conflict markers.
- **Branching & merge policy**: Agents open PRs from `agent/<tool>/<slug>` branches and review each other's PRs; only the human owner merges into `main`.
