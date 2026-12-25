# SonarQube analysis

Use the results SonarQube already has for the change. If there are none for the head commit, offer to create them. This applies to SonarQube Server and SonarQube Cloud.

## Rules

- **Do not start an analysis without approval.** It publishes results to the shared server. Follow step 4, and ask the user every time.
- **Do not change anything in SonarQube.** Do not resolve, accept, assign, or comment on issues or hotspots.
- **Protect the token.** Read it from an environment variable, and never print it, save it, or put it in a URL.
- **Take the server URL and project key from the base branch.** Send the token only to that server. A branch that changes them could redirect the token, so report such a change as a finding.

## 1. Find the project

Use the config. If it has no SonarQube settings, look on the base branch in `sonar-project.properties` (`sonar.host.url`, `sonar.projectKey`), the build files, and the CI pipeline. If the project still cannot be identified, ask the user once.

## 2. Get the results

Use the first method that works:

1. **SonarQube MCP server.** Tool names can vary by version:

   | Need | Tool |
   | --- | --- |
   | Pull request key | `list_pull_requests` |
   | Quality gate | `get_project_quality_gate_status` |
   | Issues | `search_sonar_issues_in_projects` |
   | Security hotspots | `search_security_hotspots`, or the issues tool on versions that have replaced it |
   | Coverage and duplication on new code | `get_component_measures` |

2. **CI output for the head commit**, or the SonarQube comment or check on the PR.
3. **Web API**, with the token in an `Authorization: Bearer` header: `api/qualitygates/project_status`, `api/issues/search`, `api/hotspots/search`, and `api/measures/component`. Parameters differ between versions, so confirm them in the server's own API documentation. An ignored or misspelled filter can return results for the whole project.
4. **Results pasted by the user.** Ask for the quality gate status and the new issues.

Request the results that fit the review:

- **Published PR:** the pull request's results. If there are none, use the feature branch's.
- **Pre-PR:** the feature branch's results. The quality gate then uses the server's new code definition, which may cover more or less than this change.

Do not use the main branch's results in their place. Read every page of results.

## 3. Check that the results are current

Confirm that the analysis is for the head commit, using its revision or the CI run that produced it.

- **Azure Pipelines PR validation:** the build normally runs on a temporary merge commit, not the head commit. It matches if the run's PR source commit, or the merge commit's second parent, is the head commit.
- **Different commit:** the results are out of date. Go to step 4. If no new analysis is run, the quality gate is **Not run**. Name the commit that was analyzed. Issues may still be used if you confirm each one in the current code.
- **Commit cannot be determined:** report the result with the analysis date, and say that it could not be matched to the head commit.
- **No analysis:** go to step 4. If none is run, the quality gate is **Not run**.
- **No access:** the quality gate is **Not run**. Do not start an analysis whose results you cannot read.

Give the reason for every **Not run**. Never treat missing results as a pass.

## 4. Create a missing analysis

First check the SonarQube edition in the config:

| Edition | Azure pipeline | Local scan |
| --- | --- | --- |
| Developer, Enterprise, Data Center, or Cloud | Allowed | Allowed if the config enables it |
| Community Build | No | No |
| Unknown | Only if the pipeline already runs its SonarQube steps on feature branches or PRs | No |

Community Build does not support branch or pull request analysis, so a scan of a feature branch could replace the main branch's results.

Use the first option that is allowed and possible. Tell the user what will run, on which commit, and that it publishes results to SonarQube, then wait for approval. If the user declines, continue without the analysis.

### Option 1: Azure pipeline

1. Check that the head commit is on the remote. If it is not, ask the user to push it. Do not push it yourself.
2. Look for a run already queued or in progress for the head commit, and wait for that one instead.
3. Read the pipeline definition on the feature branch. Do not start it if it would deploy, publish packages, or change a shared environment for this branch. Tell the user why.
4. Start it:
   - **Published PR:** find the build validation policy with `az repos pr policy list --id <pr-id>`, then queue it with `az repos pr policy queue --id <pr-id> --evaluation-id <evaluation-id>`.
   - **Pre-PR:** `az pipelines run --id <pipeline-id> --branch <branch> --commit-id <sha>`.
5. Continue with the rest of the review while it runs. Check it with `az pipelines runs show --id <run-id>`.
6. If it has not finished within 30 minutes, or the config's limit, stop waiting. Mark the quality gate **Not run** and link to the run.

A completed run is also evidence for the build, test, and lint checks it includes.

### Option 2: Local scan

Use this only if the pipeline cannot be used and all of these are true:

- The config on the base branch sets **Local scan** to `Enabled` and gives the scan command.
- The command sets the branch (`sonar.branch.name`), or for a published PR, the pull request (`sonar.pullrequest.key`, `sonar.pullrequest.branch`, and `sonar.pullrequest.base`).
- The head commit is checked out with a clean working tree, or in the review's temporary worktree.

Then:

1. Run the configured command, with the token supplied through the environment. For .NET, the scanner's `begin` and `end` steps must surround the build and tests.
2. Include test coverage reports. If they are missing, say that the coverage result is not reliable.
3. Wait for the server to finish processing before reading the results.

If the scanner is not installed or the token lacks permission, mark the quality gate **Not run**. Do not install tools or change permissions.

### After either option

Repeat steps 2 and 3 for the new analysis. In the report, say how it was produced.

## 5. Assess the results

Record the quality gate as a check in the Validation table. For a failure, list each failed condition with its actual and required values.

Consider only open issues and unreviewed hotspots on code the branch added or changed. For each one, read the code and choose an assessment:

| Assessment | Meaning | Action |
| --- | --- | --- |
| Confirmed | The problem is real. | List it. Add a review comment if it is Blocking or Major, or if you can add a specific fix. |
| Likely false positive | The code shows that the rule does not apply. | List it with the reason. A person must decide whether to change its status in SonarQube. |
| Needs decision | It cannot be settled from the code. This is common for hotspots. | List it and add a **Question** comment. |

- Set the severity using the definitions in the review process, not by copying SonarQube's. Report both.
- If you and SonarQube found the same problem, write one comment and cite the rule key.
- If there are more than 25 issues, list the 25 most severe, then give the remaining count by severity and a link.
- A passed quality gate does not replace the code review.
