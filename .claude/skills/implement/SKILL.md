---
name: implement
description: Check the answer keys, plan, build with ultracode, then test and review with one fresh checker agent. One review round.
argument-hint: '[path-to-spec]'
disable-model-invocation: true
---

Implement the spec at $ARGUMENTS.

Run every step below, then /pr, without stopping. Do all you can before you
stop. Stop early only for a question whose answer changes what gets built.
Anything else goes in the PR description.

1. Preflight: run the preflight from CLAUDE.md. If dependencies are missing or
   the tests can't run, fix it or tell the developer before anything else. If
   only the live tests fail, check whether TSYS or CCP staging is down and tell
   the developer.
2. Start the checker: a fresh agent (Agent tool) that never commits app code.
   Keep its id, because you will send it more work later with SendMessage.
   Its first job: read the ticket, the spec and the answer-key tests (not the
   code; for risky work, read them with git show answer-key/<KEY>:<path>) and
   report:
   - Is every requirement in the ticket, and every acceptance criterion, tested?
   - Do the tests check behaviour through the public API, not names?
   - Would a wrong build still pass?
   - Is anything in the ticket or spec unclear or contradictory?

   Fix the answer keys from its report and commit, before the build. The
   checker accepts a criterion the answer-key commit message says is left to
   its unit tests. Risky work: give the checker the answer-key agent's id. The
   checker sends its report straight to that agent (SendMessage), not to you,
   and tells you only whether it went out, how many findings, and, word for
   word, any question only the developer or the BA can answer. That agent
   fixes the tests on answer-key/<KEY>, commits, switches back to the ticket
   branch, and tells you the new SHA, or that no fix was needed. Wait for that.
   If its id is lost, start a new answer-key agent the way /answer-key says
   (a fresh agent, not a fork, with the ticket, the spec and that skill), and
   give the checker the new id to resend its report. A question
   only the developer or the BA can answer: if the answer changes what gets
   built, stop and ask. If not, note it for the PR and keep going.
   Write down that commit's SHA now (the tip of answer-key/<KEY> for risky
   work). It is <answer-key commit> in step 6 and never changes after this.

3. Use superpowers:writing-plans to write a plan from the spec. Save it in
   docs/superpowers/plans/. Cut anything the spec did not ask for. Do not wait
   for anyone to read or approve it; go straight on to the build.
4. Build with ultracode: call the Workflow tool with builder agents. Give them
   the spec, the plan and the "Card and bank data (PCI)" section of CLAUDE.md.
   Tell every agent: "Do not write or edit any test, and nothing in
   <answer-key folder>. Do not special-case inputs to make tests pass."
   Retry an agent once if it dies on a network error.
5. Run the answer-key tests. If they are on the answer-key/<KEY> branch, first
   run: git checkout answer-key/<KEY> -- <answer-key folder>
   A failing test means the code is wrong, not the test. Send the failure back
   to a builder. If the build shows an answer key itself is wrong, ask the
   developer before changing it, in plain words: which criterion the test
   reads wrong and what it should check instead.
6. This must print nothing, with <answer-key commit> from step 2:
   git diff --name-only <answer-key commit> -- <answer-key folder>
   If it prints a file the developer did not approve, that is a fail. Stop and
   tell the developer.
7. Send the checker its second job (SendMessage, same agent):
   a. Write unit tests for the new code (git diff <base>...HEAD), following the
   repo's test conventions in CLAUDE.md. Do not touch the answer-key folder or
   app code. Prove each test can fail: undo the code it covers, run it, see it
   fail, put the code back.
   b. Review the whole change against the ticket, the spec and the "Card and
   bank data (PCI)" section of CLAUDE.md. Prove every finding by running
   something (a test, a script, a build), not by reading. Check: does any code
   special-case the test inputs, or do mocks replace the code under test? Can
   card or bank data reach a log, an error, storage or anywhere but TSYS and
   the CCP encryption? Do all three bundles (yarn build) still export what
   they did, and does README.md still match the public API? Does the same
   thing exist one level up or down (the credit card and bank account sides,
   the full bundle and the single-purpose ones)? What input can these tests
   not express? Report what it checked and found clean, not only problems.
   Risky work: a second fresh agent does part b, not the checker.
8. A builder fixes the blocking and should-fix findings. The checker writes a
   test for each fix that fails without it. Then send the checker its last job:
   check only the fix commits and what they touch. That is the one review
   round. Nits go in the PR description.
9. Run locally: TSYS_REFERRER=https://give-stage2.cru.org/ yarn test (the
   answer keys run with the rest), yarn lint, yarn typecheck and yarn build.
   If an existing test now fails, send it to the checker: it updates the test
   when the spec changed that behaviour, or reports that the code is wrong and
   a builder fixes it.
10. Write down how the developer can see the change on a donation page: which
    Give Site page or ERT step to open, what to enter (test card numbers and
    made-up account numbers only) and what to check. The developer builds it
    into a local Give Site, or asks an npm owner for a release candidate on
    Give Site's staging site. Never publish to npm yourself. Put these steps in
    the PR's Testing section.
11. Read .claude/skills/pr/SKILL.md and do every step in it, without stopping.
