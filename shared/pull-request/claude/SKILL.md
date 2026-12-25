---
name: pr-review
description: Review a feature branch or pull request against its Jira or Azure DevOps work items, repository standards, and general correctness. Runs build, test, and lint checks and produces a standard report with review comments.
argument-hint: "[work item IDs or URLs] [branch or PR] [base branch]"
disable-model-invocation: true
allowed-tools: Read, Grep, Glob, Bash(git fetch *), Bash(git log *), Bash(git diff *), Bash(git show *), Bash(git status *)
---

# PR review

Review request: $ARGUMENTS

If the request is empty, use the defaults under "Inputs" in the process.

1. Read [review-process.md](review-process.md) in full and follow every step in order.
2. Write the report using [report-template.md](report-template.md).

These files, and the others the process refers to, are in the same directory as this skill.

## Claude Code notes

- Look for Jira, Azure DevOps, and SonarQube MCP tools before trying another method. They may be deferred, so search for them with ToolSearch if it is available.
- If you need the work item or other missing input, use AskUserQuestion.
- Run long builds and test suites in the background, and wait for them to finish before writing the report.
