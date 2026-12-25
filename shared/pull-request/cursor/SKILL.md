---
name: pr-review
description: Review a feature branch or pull request against its Jira or Azure DevOps work items, repository standards, and general correctness. Runs build, test, and lint checks and produces a standard report with review comments.
disable-model-invocation: true
---

# PR review

The text the user entered with this skill is the review request. It may contain work item IDs or URLs, a branch or PR, and a base branch. If there is none, use the defaults under "Inputs" in the process.

1. Read [review-process.md](review-process.md) in full and follow every step in order.
2. Write the report using [report-template.md](report-template.md).

These files, and the others the process refers to, are in the same directory as this skill.

## Cursor notes

- This review needs terminal access, so run it in Agent mode.
- If no terminal is available, review what you can read and mark each check as **Not run**.
