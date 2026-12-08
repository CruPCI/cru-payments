---
name: spec
description: Write a spec for a ticket with superpowers. Run first, before any tests or code.
argument-hint: '[ticket-key]'
disable-model-invocation: true
---

Write a spec for ticket $ARGUMENTS.

1. Read the ticket and any project docs the developer gives you. Work on a
   branch named for the ticket key (for example AIGS-123); create it from the
   latest master if you are not on one.
2. Use superpowers:brainstorming to write the spec. Ask one question at a time.
   Where brainstorming asks the developer to approve the design, use step 4
   below instead.
3. Save it to docs/superpowers/specs/YYYY-MM-DD-<KEY>-<topic>-design.md with:
   Why, What changes for the apps that use Cru Payments (Give Site, ERT,
   Summer Missions), In scope, Out of scope, Acceptance criteria (numbered,
   each one testable), a line that reads exactly "Risky: yes" or "Risky: no"
   (yes when it touches a one-way-door path in CLAUDE.md, which is almost
   everything here), Questions for the BA, and last, Design notes. Write every
   section above Design notes in plain words that someone who does not read
   code can check: what a donor or an app sees or what happens, with no code,
   file or function names. Files, approach, exact test inputs and whether the
   change is a patch, minor or major version go in Design notes, for the
   agents.
4. Send a fresh agent (Agent tool) the ticket, the spec and the code it
   touches. It checks, by running things where it can: the spec covers the
   ticket and nothing more; every criterion is testable and has test inputs;
   the plain part has no code in it; the Design notes match how the code works
   today; the Risky line matches the files the Design notes name; any change to
   the public API in CLAUDE.md has the right version bump. Fix what it finds.
   Then give the developer the sections above Design notes and ask whether
   they say what the developer wants. The developer answers about behaviour,
   not code. Then:
   - Not clear: pause and research. Explain it in plain words, or point them
     to the part of the README or the payment page it affects.
   - Wrong: change it. If the change reaches Design notes, run the fresh-agent
     check again.
   - A business question you cannot answer: add it to "Questions for the BA".
     Do not guess.
5. If "Questions for the BA" is not empty, stop. Tell the developer to ask
   the BA and run /spec again with the answers.
6. When the developer says the plain part says what they want, commit the
   spec.
   Tell them to share it with their Tech Lead, then run /answer-key <spec-path>.
   From there the agent runs to an open PR with CI green before it stops.

Do not write tests, a plan or code.
