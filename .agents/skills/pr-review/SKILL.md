---
name: pr-review
description: Pragmatic, high-signal (P0/P1) peer code review workflow for GitHub Pull Requests. Use when asked to review a PR authored by another AI agent (such as Codex, Claude, AntiGravity, or Muse) or a human.
---

# PR Review Workflow (Pragmatic P0/P1 Focus)

Use this skill when reviewing an open Pull Request on GitHub.

## Review Philosophy
Focus exclusively on **high-signal issues** that protect correctness, security, and maintainability. **Skip style nitpicks, subjective naming preferences, and formatting bikeshedding.**

### Severity Rubric
- **P0 — Blocker (Must fix before merge)**
  - Security vulnerabilities (injection, auth bypass, unsafe deserialization, path traversal, command injection).
  - Secret or privacy leaks (API keys, tokens, `.env` files, private keys, personal emails/PII).
  - Data loss, corruption, crashes, race conditions, or broken core functionality.
  - Direct unintended destructive changes or breaking regressions.
- **P1 — Important (Should fix before merge)**
  - Unhandled edge cases or error paths likely to fail in real usage.
  - Missing or inadequate tests for new/changed logic.
  - Logic bugs, incorrect assumptions, or silent failure modes.
  - Resource leaks or severe performance regressions.
- **Nit (Optional — avoid unless truly helpful)**
  - Keep to at most 1–2 brief notes, clearly marked non-blocking, or omit entirely.

## Step-by-Step Procedure

### 1. Gather Context First (Bounded Output)
Always read `AGENTS.md` (if present in the repo) and inspect PR metadata + changed file list before reading the full diff:

```bash
gh pr view <PR_NUMBER> -R <owner>/<repo> --json title,body,author,headRefName,baseRefName,files,reviews,comments,statusCheckRollup
gh pr diff <PR_NUMBER> -R <owner>/<repo> --name-only
gh pr diff <PR_NUMBER> -R <owner>/<repo> | head -600
```

If the diff is large, inspect individual files selectively rather than dumping megabytes into context. Do **not** blindly re-run heavy test suites unless verifying a specific suspected bug.

### 2. Check Anti-Loop Status
Check existing reviews and comments on the PR:
- If there have already been **2** automated agent review-and-fix rounds on this PR, **do not start a third automated loop**. Post a brief summary of any remaining open questions and escalate to the human owner.

### 3. Post Structured Review Feedback
Use `gh pr review` (or `gh api` REST fallback if GraphQL writes are blocked):
- If there are P0/P1 issues: use `--request-changes` (or `--comment` if GitHub rejects requesting changes on a self-authored token).
- If there are no P0/P1 issues: post a concise `--comment` confirming the PR looks ready for the human owner to merge. **Never merge the PR.**

Format your review comment cleanly:

```markdown
## Peer Code Review (`<reviewer-agent-name>`)

**Verdict:** Ready for human merge | Needs fixes before merge

### P0 — Blockers
- None *(or `path/to/file.ext:L42` — clear explanation of the bug/risk and concrete fix)*

### P1 — Important
- None *(or `path/to/file.ext:L88` — concrete edge case / missing test and suggested fix)*

### Verification Notes
- CI / PR Guardrails status: <pass/fail/pending>
- Anti-loop round: <1 of 2 | 2 of 2>
```
