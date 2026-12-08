# Safety nets: alerts, rollback, smoke test

What catches a bad release, who hears about it, and how to undo it.

Cru Payments is an npm library, not a deployed app. It has no server and no stage site of its own. It runs inside the apps that use it: Give Site ([give-web](https://github.com/CruGlobal/give-web)), ERT ([conf-registration-web](https://github.com/CruGlobal/conf-registration-web)) and Summer Missions ([summer_missions](https://github.com/CruGlobal/summer_missions)). So its safety nets are its own CI plus those apps' stage sites and error tracking.

## How a change ships

1. A PR is reviewed and merged to `master`. CI runs lint, the tests and the build on every PR.
2. To try a change before releasing it, an npm owner of the package publishes a release candidate by hand, like `1.4.1-rc.0`, under a dist-tag such as `rc`. The `latest` tag doesn't move, so the apps don't pick it up.
3. A Give Site branch installs the release candidate and goes to Give Site's staging site, where it gets tested. For example, give-web's `test/cru-payments-1.4.1-rc.0` branch tested the new CCP hosts (#69).
4. If stage works, create a GitHub release with the new version as its tag, like `1.4.2` (no `v`). The **CI** workflow runs lint, tests and build again, then the `🚀 Deploy to NPM` job publishes to npm with trusted publishing (no npm token is stored) and the `📨 Slack Notification` job announces it.
5. Each app gets the new version only when it upgrades on purpose. Give Site and ERT use a `^1.4.x` range in `package.json`, and their `yarn.lock` pins the exact version. Summer Missions keeps a copy of the bundle in `vendor/javascript/` and pins its version in `config/importmap.rb`.

A `release` event runs the workflow file from the tag's commit. If the deploy job fails because of the workflow itself, fix it on `master`, then delete and recreate the release so its tag points at the fix (#67).

## Who gets told

| What breaks                                   | What notices                             | Who hears                                                                   |
| --------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------- |
| A PR breaks lint, the tests or the build      | CI checks on the PR                      | The PR's author, as a failed check                                          |
| TSYS or CCP staging stops working on a PR     | The live tests in `✅ Tests`             | The PR's author, as a failed check                                          |
| TSYS or CCP staging stops working between PRs | The nightly **Live smoke test** workflow | Whoever last changed its schedule in `live-smoke-test.yml`, by GitHub email |
| A release fails to publish                    | The `🚀 Deploy to NPM` job               | Whoever created the release, by GitHub email                                |
| A release goes out                            | The `📨 Slack Notification` job          | The Slack channel behind the `SLACK_WEBHOOK_URL` secret                     |
| Card or bank errors on ERT                    | ERT's Flightdeck alert rules             | `#fd-ert`. See ERT's `docs/safety-nets.md`                                  |
| Card or bank errors on Give Site              | Give Site's Rollbar and Datadog RUM      | Not named yet. Give Site's R5 ([AIGS-50][aigs-50]) sets this up             |
| Card or bank errors on Summer Missions        | Summer Missions' Rollbar and Datadog     | Whoever Summer Missions' alerts go to. Not checked here                     |

**Owners:** the code owners in `.github/CODEOWNERS` (added in R4, [AIGS-41][aigs-41]). They watch for card and bank errors in the apps above and act on them: fix the library, hand it off, or turn it into a work item.

There is no self-healing agent here. Errors from this library show up in the apps that use it ([K5][k5]).

## Smoke tests

**The live tests, on every PR and every release.** `yarn test` includes a `perform live test` block in two specs. `src/payment-providers/tsys/tsys.spec.ts` tokenizes a test card against TSYS staging for real, through give-stage2. `src/payment-providers/ccp/ccp.spec.ts` fetches the bank account key from CCP staging and encrypts a test account number. It passes no backup key, so a CCP outage fails the test instead of falling back. TSYS checks the `Referer` header, so the tests need `TSYS_REFERRER=https://give-stage2.cru.org/` (a repository variable in CI; see `karma.conf.js`). A release can't publish unless these pass, because the deploy job needs the test job.

**The same tests every morning.** The library loads the TSYS script and fetches the CCP key at runtime, so TSYS or CCP can break it with no change in this repo. `.github/workflows/live-smoke-test.yml` runs `yarn test` at 11:00 UTC each day, so that shows up before the next PR or release. Run it from the Actions tab to check now. GitHub emails a failed scheduled run only to whoever last changed its schedule, so check the Actions tab before a release. GitHub also turns schedules off after 60 days with no commits, and shows a banner in the Actions tab to turn it back on.

**The release candidate on Give Site's stage, before a release.** Step 3 of "How a change ships". This is the only check that runs the library inside a real donation page before production.

## Roll back

Don't unpublish. npm limits unpublishing, and a version number can never be used again.

### Keep a bad version out of an app

If an app already deployed the bad version, roll that app back with its own process. ERT's is in its `docs/safety-nets.md`.

To stop an app from picking up a version, pin the last good version exactly: in `package.json` and `yarn.lock` for Give Site and ERT, or with `bin/importmap pin` for Summer Missions. Give Site did this to hold back 1.4.1 until its new bank URLs were ready (give-web #1325).

### Fix the library

1. Mark the bad version so installs show a warning. This needs an npm owner of the package:

   ```bash
   npm deprecate @cruglobal/cru-payments@<bad version> "<what is wrong>. Use <good version> instead."
   ```

2. Revert the bad change on `master` in a PR: `git revert <commit>` for a squash merge, or `git revert -m 1 <merge commit>` for a merge commit.
3. Release the next patch version as in "How a change ships". Apps on a `^` range get it at their next lockfile update.

## Drill log

| Date | Env | What | Time to roll back | Notes |
| ---- | --- | ---- | ----------------- | ----- |

[aigs-41]: https://flightdeck.cru.org/cru/browse/AIGS-41
[aigs-50]: https://flightdeck.cru.org/cru/browse/AIGS-50
[k5]: https://flightdeck.cru.org/cru/projects/AIGS/pages/140
