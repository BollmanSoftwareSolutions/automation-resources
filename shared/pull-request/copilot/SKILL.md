---
name: pr-review
description: Review a feature branch or pull request against its Jira or Azure DevOps work items, repository standards, and general correctness. Runs build, test, and lint checks and produces a standard report with review comments.
argument-hint: "[work item IDs or URLs] [branch or PR] [base branch]"
disable-model-invocation: true
---

# PR review

The text the user entered with this skill is the review request. If there is none, use the defaults under "Inputs" in the process.

1. Read [review-process.md](review-process.md) in full and follow every step in order.
2. Write the report using [report-template.md](report-template.md).

These files, and the others the process refers to, are in the same directory as this skill.

## GitHub Copilot notes

- This review needs terminal access. In VS Code, use an agent that can run commands, not Ask or Plan.
- If no terminal is available, review what you can read and mark each check as **Not run**.
