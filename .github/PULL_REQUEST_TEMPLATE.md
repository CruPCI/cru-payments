## Links

- Work item: <!-- Flightdeck or Jira link (required) -->
- Spec: <!-- link to the spec, if there is one -->

## Description

Please give a bullet-point summary of the changes.
List any PRs that this PR depends on.

## Testing

<!--
Please tell the reviewer how to test your changes. What steps should they take to prove that the code fixed the bug or to see the new feature added?

Example:
- Run `yarn test` with TSYS_REFERRER set
- Build with `yarn build` and load dist/cru-payments.js in an app that uses it
- Check that a test card tokenizes
-->

- Run ...
- Do ...
- Check that ...

## AI review

Findings I did not fix, and why:

## Checklist

- [ ] My PR title is the work item key, then a summary of 80 characters or less (example: `CRUPAY-123 Add sortable columns`)
- [ ] I have applied the appropriate labels
- [ ] I have run the Claude Code `/agent-review:review` command locally and fixed each finding or listed it above
- [ ] The `github-actions` bot has approved the PR (it approves once `/agent-review:review` leaves no open blockers; it never approves a one-way door)
- [ ] I have asked a code owner to review, if this is a one-way door (it touches a path in `.github/CODEOWNERS`; pr-guard adds the one-way-door label)
- [ ] I have tested my changes in an app that uses cru-payments, if they change how it behaves
- [ ] I have cleaned up my commit history
