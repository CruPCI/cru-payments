---
name: answer-key
description: Write answer-key tests from the spec, before any code exists. Run after /spec.
argument-hint: '[path-to-spec]'
disable-model-invocation: true
---

Write answer-key tests for the spec at $ARGUMENTS.

If the spec says "Risky: yes" and this session wrote the spec or saw the code
discussion, do not write the tests yourself. Start a fresh agent (Agent tool,
not a fork), give it only the ticket, the spec and this skill, and keep its
id. Whoever writes the tests for a risky spec, that agent or a fresh session,
commits them on a new branch answer-key/<KEY>, then switches back to the
ticket branch, so the builders never see them.

1. Read the ticket and the spec. Do not plan the build yet.
2. Write tests that prove the spec has been implemented. Do not implement
   anything. Write at least one test per acceptance criterion.
3. Test what an app that uses the library sees, not how it is built:
   - call the public API (what src/index.ts, src/credit-card/credit-card.ts and
     src/bank-account/bank-account.ts export), not internal helpers, unless the
     spec fixes them
   - check return values, Observable values and error strings, not class or
     helper names
   - use only test card numbers (like 4111111111111111) and made-up account
     numbers
4. Put them in src/answer-key/<KEY>/ as *.spec.ts files, where Karma finds
   them. Check the folder and file names don't trip the repo's own checks
   (ESLint, gitleaks, tests that search file names or contents).
5. Run them with TSYS_REFERRER=https://give-stage2.cru.org/ yarn test. They
   must fail because the feature is missing, not because of a typo or a bad
   import. Every answer key must pass `yarn typecheck` today: import only
   modules and exports that exist now, so ESLint and the typecheck pass at
   commit and in the /implement preflight. Test a new function through the
   existing public API that will use it. If a criterion has no such entry
   point, say so in the commit message and leave it to the checker's unit
   tests. Do not push until /pr.
6. Commit them. Then read .claude/skills/implement/SKILL.md and follow it for
   this spec, without stopping. (Risky change: whoever wrote the tests stops
   here. A fresh agent tells the session only the commit SHA, the test file
   paths and any question only the developer or the BA can answer; the
   session then reads .claude/skills/implement/SKILL.md and follows it. A
   fresh session tells the developer to run /implement in their main
   session.)

Do not write a plan or app code.
