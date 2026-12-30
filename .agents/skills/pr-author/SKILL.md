---
name: pr-author
description: Safe feature-branch and pull request authoring workflow for multi-agent repositories. Use when implementing a feature, bug fix, or refactor that should be submitted as a PR for peer AI review and human merge.
---

# PR Author Workflow

Use this skill whenever making code or documentation changes in a repository managed by `shigsfield`.

## Hard Rules
1. **Never commit or push directly to `main`** (or the default branch). Always branch from an up-to-date `main`.
2. **Never self-merge.** Only the human repository owner merges PRs.
3. **Never commit secrets** (`.env`, API keys, tokens, private keys, personal emails).
4. **Stay strictly within scope.** Do not reformat unrelated files or refactor code outside the requested task.

## Step-by-Step Procedure

### 1. Create a Feature Branch
Use a consistent naming convention so peer agents and the human owner immediately know who authored the branch:

```bash
git checkout main
git pull --ff-only origin main
git checkout -b agent/<agent-name>/<short-kebab-slug>
# Examples:
#   agent/antigravity/add-retry-logic
#   agent/codex/fix-null-guard
#   agent/claude/update-auth-tests
```

### 2. Implement and Verify Locally
- Make small, focused commits with clear messages.
- Run the repository's tests, linter, or build checks before pushing.
- Inspect `git status` and `git diff main` to confirm no stray files, debug artifacts, or secrets are staged.

### 3. Push and Open a Pull Request
Push the feature branch and open a PR using the repository's PR template structure:

```bash
git push -u origin HEAD
gh pr create --base main --title "<type>: <concise summary>" --body "$(cat <<'EOF'
## Problem / Goal
<What issue or requirement this PR addresses>

## Summary of Changes
- <Key change 1>
- <Key change 2>

## Assumptions & Risks
- <Explicit assumptions, edge cases, or trade-offs>

## Verification
- [ ] Ran relevant tests / checks (`<command run and result>`)
- [ ] Verified no secrets, `.env` files, or unrelated edits are included

## Peer Review Notes
- Authored by: `<agent-name>`
- Requested review focus: <any specific areas to double-check>
EOF
)"
```

*(If GraphQL write commands return `HTTP 403` in a restricted sandbox, use `gh api -X POST repos/{owner}/{repo}/pulls` instead.)*

### 4. Responding to Peer Review Feedback
- Read all PR comments and inline review threads (`gh pr view <num> --comments` and `gh api repos/{owner}/{repo}/pulls/<num>/comments`).
- Fix all valid **P0** and **P1** findings in new commits (avoid force-pushing during active review so reviewers can see incremental fixes).
- Reply concisely to each addressed comment explaining what changed.
- **Anti-loop cap:** Stop after **2** review-and-fix rounds. If a disagreement or ambiguity remains, summarize both sides in a PR comment and ask the human owner to decide.
