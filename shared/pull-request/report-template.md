# Report template

Copy everything below the line and replace each `<placeholder>`. Keep every section. Write "None" when a section is empty, except for the two marked optional.

Write each review comment so it can be pasted into a GitHub or Azure DevOps PR unchanged. Begin it with a one- or two-word category and a colon, such as `Convention:`, `Nit:`, or `Error Handling:`. Be terse and direct: state the problem, its effect, and the fix. Do not compliment or praise the author. Number comments `C1`, `C2`, ... with the most severe first. Use a `suggestion` block only for an exact replacement of the cited lines.

---

# PR Review: <PR title, or a short description of the change>

**Recommendation:** <Approve | Approve with comments | Request changes | Unable to complete>
**Review type:** <Pre-PR | Published PR>
**Branch:** `<head>` into `<base>`
**Commit reviewed:** `<short SHA>`
**Pull request:** <link, or "Not opened">

## Related work items

- [<ID>: <title>](<URL>)

## Summary

<Two to four sentences: what changed, and how.>

## Requirements

**Meets requirements:** <Yes | Partially | No | Cannot verify | Not assessed>

| # | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| AC1 | <requirement> | <Met / Partially met / Not met / Cannot verify> | <`path:line`, test name, or reason> |

## Shortcomings

<One line for each Blocking, Major, and Minor finding, unmet requirement, and failed check, including a failed SonarQube quality gate. Refer to the comment that has the detail.>

- **<Severity>:** <shortcoming> (<C1>)

## Validation

| Check | Status | Command or source | Details |
| --- | --- | --- | --- |
| Build | <Pass / Fail / Not run / Not configured> | `<command>` | <result or reason> |
| Tests | | | <passed, failed, and skipped counts> |
| Lint | | | |
| SonarQube quality gate | | <link to the analysis> | <failed conditions with actual and required values, or reason> |
| <Other> | | | |

## SonarQube

**Quality gate:** <Passed | Failed | Not run | Not configured>
**Analyzed commit:** `<short SHA>` (<matches the reviewed commit | does not match | could not be determined>)
**Source:** <Existing analysis | Azure pipeline run started by this review, with link | Local scan>
**New code:** <coverage>% coverage, <duplication>% duplication, <count> issues, <count> security hotspots to review

| Issue | Location | SonarQube severity | Review severity | Assessment |
| --- | --- | --- | --- | --- |
| [<rule key>: <message>](<link>) | `<path>:<line>` | <severity, or Hotspot> | <Blocking / Major / Minor / Question / None> | <Confirmed (C1) / Likely false positive: reason / Needs decision (C2)> |

## Review comments

### C1. <Severity>: `<path>:<line or range>`

<Category>: <What is wrong, when it happens, and what the effect is. Cite the standard if one applies.>

<Proposed fix.>

```suggestion
<replacement code, if exact>
```

### General comments

- <Category>: <comment that does not belong to a specific line>

## Pre-existing issues (optional)

- `<path>:<line>`: <issue, and why it matters to this change>

## Review limitations (optional)

- <Files not reviewed, checks not run, work items not accessible, or assumptions made.>
