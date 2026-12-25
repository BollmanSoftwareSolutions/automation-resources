# Pull request review

An AI-assisted review of a feature branch for Claude Code, GitHub Copilot, and Cursor. It compares the changes with a Jira or Azure DevOps work item, runs the repository's checks, includes SonarQube results, reviews the code, and writes a standard report. It does not change code or post comments.

Use it before opening a PR, so that problems are fixed before a reviewer spends time on them, or on a PR that is already published.

| File | Purpose |
| --- | --- |
| [review-process.md](review-process.md) | The review steps, shared by all platforms |
| [report-template.md](report-template.md) | The report format |
| [sonarqube.md](sonarqube.md) | How to get and assess SonarQube results |
| [technologies/](technologies/) | Checks and default commands for [.NET](technologies/dotnet.md), [React](technologies/react.md), and [SQL Server](technologies/sql.md) |
| [config.example.md](config.example.md) | Optional settings for each reviewed repository |
| [claude/](claude/SKILL.md), [copilot/](copilot/SKILL.md), [cursor/](cursor/SKILL.md) | The `pr-review` skill for each platform |

## Install

Copy the platform's `SKILL.md`, the three shared files, and the `technologies` directory into one skill directory in the repository you want to review:

| Platform | Skill directory |
| --- | --- |
| Claude Code | `.claude/skills/pr-review/` |
| GitHub Copilot | `.github/skills/pr-review/` |
| Cursor | `.cursor/skills/pr-review/` |

For example, for Claude Code, from the root of this repository in PowerShell:

```powershell
$source = "shared/pull-request"
$skill = "C:/path/to/your-repo/.claude/skills/pr-review"

New-Item -ItemType Directory -Force $skill
Copy-Item "$source/claude/SKILL.md", "$source/review-process.md", "$source/report-template.md", "$source/sonarqube.md" $skill
Copy-Item -Recurse -Force "$source/technologies" $skill
```

For another platform, change `claude/SKILL.md` and the skill directory. Copy the files again to pick up updates.

Copilot and Cursor may also read `.claude/skills/`, so `pr-review` can appear twice in a repository with more than one version installed.

Then, in the repository to be reviewed:

1. Copy `config.example.md` to `.pr-review/config.md`, fill it in, and commit it to the base branch. This is optional, but listing the validation commands makes reviews more consistent.
2. Add `.pr-review/reports/` to `.gitignore`.
3. Connect a work item source: a Jira or Azure DevOps MCP server, or a signed-in `acli` or `az` CLI (with the `azure-devops` extension). Without one, the review asks you to paste the work item.
4. Connect SonarQube: use the [SonarQube MCP server](https://github.com/SonarSource/sonarqube-mcp-server), or set `SONARQUBE_TOKEN` to a user token with read access. Fill in the SonarQube section of the config. If the current commit has not been analyzed, the review can offer to run the Azure pipeline, which needs the `az` CLI and permission to queue builds. Local scans are off by default. See [sonarqube.md](sonarqube.md).

## Use

Check out the feature branch and run the skill in the agent's chat:

```text
/pr-review PROJ-123
/pr-review AB#4567 feature/export-orders main
/pr-review https://dev.azure.com/<org>/<project>/_git/<repo>/pullrequest/123
```

The report is shown in chat and saved in `.pr-review/reports/`.

The checks execute code from the branch, so review untrusted branches in an isolated environment.

## Extend

- **One repository:** edit its `.pr-review/config.md`.
- **A technology:** add a file to `technologies/`, using an existing one as a model. The process reads the files that match the changed code.
- **Every review:** edit `review-process.md` or `report-template.md`. Keep platform `SKILL.md` files limited to platform differences.
