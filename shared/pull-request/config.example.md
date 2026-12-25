# PR review configuration

Copy this file to `.pr-review/config.md` in the repository being reviewed and commit it to the base branch. Every setting is optional: delete the rows you do not need and the review will use its defaults.

## General

| Setting | Value |
| --- | --- |
| Base branch | `main` |
| Report directory | `.pr-review/reports` |

## Work items

| Setting | Value |
| --- | --- |
| Tracker | `Jira` or `Azure DevOps` |
| Base URL | `https://example.atlassian.net/browse/` or `https://dev.azure.com/<org>/<project>/_workitems/edit/` |
| ID format | `PROJ-123` or `AB#123` |
| Acceptance criteria location | Description, or the name of the field |

## Validation commands

Run in this order from the repository root. Use check-only commands that do not modify files.

| Check | Command |
| --- | --- |
| Setup | |
| Build | |
| Tests | |
| Lint | |
| Other | |

## SonarQube

| Setting | Value |
| --- | --- |
| Server URL | `https://sonarqube.example.com` |
| Project key | |
| Organization (SonarQube Cloud only) | |
| Token environment variable | `SONARQUBE_TOKEN` |
| Edition | `Unknown`, `Community Build`, `Developer`, `Enterprise`, `Data Center`, or `Cloud` |
| Azure DevOps organization and project | `https://dev.azure.com/<org>`, `<project>` |
| Azure pipeline ID that runs the analysis | |
| Pipeline wait limit | 30 minutes |
| Local scan | `Disabled` |
| Local scan command | |

Enter the name of the variable, never the token.

Leave the edition as `Unknown` until it is confirmed. Local scans stay off until it is set to an edition that supports branch analysis.

## Standards

Documents to review against, in addition to the ones found automatically:

- `docs/coding-standards.md`

## Exclusions

Paths that do not need review:

- `**/generated/**`

## Additional review rules

- Example: every public API change needs a changelog entry.
