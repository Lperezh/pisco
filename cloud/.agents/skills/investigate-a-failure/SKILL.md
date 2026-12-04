---
name: investigate-a-failure
description: Find the cause of a crash, wrong output, flaky test, or slow run in cloud/ with evidence, fix it at its source, and leave a notebook a person can learn from. Use when something fails intermittently, when the first fix idea is "raise the timeout" or "swap the version", or when asked "why does this break" or "make this stable".
---

# Investigate a failure

Find why something fails before you change it. A fix chosen before the cause is known can hide the failure without
removing it. Swapping a version or a provider until the symptom stops teaches nothing, and the next failure stays as
mysterious as this one.

Read `cloud/AGENTS.md` first. In this repository, `docs/hosts.md` is a worked case: a wall that looked like the
browser's and was ours, found by profiling first.

## Terms used here

- **Repro:** a script that makes the failure happen on demand, at a known rate.
- **Hypothesis:** one testable claim about the cause. It stays a hypothesis until an experiment proves it.
- **Probe:** temporary instrumentation that checks a hypothesis and stops the run cleanly, with the values it saw.
- **Asynchronous error:** an error reported after the work that caused it. Its stack names where it surfaced.
- **Notebook:** the running record of the investigation, written as it happens.

## 1. Bound the symptom

Write down what fails, how often, and under which conditions. Keep receipts: logs, status codes, headers, timestamps,
inputs. Separate the failure from events near it.

## 2. Make it happen on demand

Write the smallest repro. Report its rate as counts ("17 in 1,000 runs"). Make it deterministic where you can. For
the Worker, a repro is usually a request against `LocalSite` (miniflare) or a `curl` against the deployed site.

## 3. Rebuild what runs

Investigate code you can read and rebuild. The deployed Worker is `apps/site/src/` bundled by Alchemy at the pinned
versions; confirm the local build reproduces the failure before trusting an experiment on it. Where local and
deployed differ (the edge rewrites `Accept-Encoding`; caching; compression), say so and test against both.

## 4. Test one hypothesis at a time

Record each hypothesis, then run one experiment that can prove or falsify it. Change one setting per experiment, and
repeat it enough times to see the rate change. A falsified hypothesis is a result: write it down.

## 5. Fix at the cause

Fix the cause where it lives, not where it surfaced. A setting that avoids the failure (a longer timeout, a disabled
feature) is a workaround: measure its cost and label it as one. Prove the fix with the repro.

Example (rat-stack's, kept from upstream): two web tests read a build output while the build rewrote it; repro runs
found 17 and 28 torn reads; writing each file to a temporary path and renaming it fixed it, with none in 8.5 million
reads.

## 6. Leave a notebook and a recipe

Write the notebook as you go. Each entry: the hypothesis, the exact command, what happened, what it rules in or out.
End with the cause and its proof, each setting touched and what it trades, and the recipe to reproduce it. If the
cause is upstream, sending the maintainer a repro is an outward action: ask the owner first.

## Report

The cause and the experiment that proved it; the falsified hypotheses; the fix and its proof, as a rate before and
after; any workaround and its cost; where the notebook is.
