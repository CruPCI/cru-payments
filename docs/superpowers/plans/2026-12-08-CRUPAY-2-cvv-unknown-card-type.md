# CRUPAY-2 CVV unknown card type Implementation Plan

> **For agentic workers:** this repo's `/implement` skill runs this plan: builder agents change app code only, the answer keys are the failing tests, and a separate checker writes the unit tests. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Stop the CVV length-for-card check from throwing when it gets a card type name it does not know. Treat that name like a missing one.

**Architecture:** One guard in `validateCardTypeLength`. Look up the card type entry once. If there is no entry, return `true`, the same as the existing "no card type" path. `validateAll` and `errors` already call this function, so they are fixed with it.

**Tech Stack:** TypeScript 4, compiled to ES5 UMD bundles by webpack 4. Karma and Jasmine tests.

**Spec:** docs/superpowers/specs/2026-12-08-CRUPAY-2-cvv-unknown-card-type-design.md

## Global Constraints

- Change only `src/credit-card/cvv/cvv.ts`. Builders do not write or edit any test, and nothing in `src/answer-key/`.
- Keep it ES5-safe: use `filter(...)[0]` and a check, not `Array.prototype.find`.
- Don't change any exported name or signature, or any error message string.
- Don't special-case any input to make tests pass. Match on the exact name, as the code does today.
- Never log, store or throw card data.
- Version impact: patch.

## Review Focus

These are for the checker's unit tests and review. The answer keys already cover the main cases.

- Names that exist on every JS object (`'toString'`, `'__proto__'`, `'constructor'`): must count as unknown, not match something on the prototype.
- A truthy non-string card type from plain JS (like `123`): must return `true`, not throw.
- Known names next to unknown ones in the same run: known names must still reject a wrong length, so a build that returns `true` for everything fails.
- `errors()` with an unknown name and a blank code: still `['CVV cannot be blank', 'CVV must contain at least 3 digits']`.
- The top-level `creditCard.validate` and `encrypt` still get a known name or `''` from `card.info.type`, so their behaviour doesn't change.

---

### Task 1: Guard the card type lookup

**Files:**

- Modify: `src/credit-card/cvv/cvv.ts`, the `validateCardTypeLength` function (around lines 14 to 26)
- Test: the answer keys at `src/answer-key/CRUPAY-2/cvv-unknown-card-type.spec.ts` (on branch `answer-key/CRUPAY-2`, commit 788c4ff). The checker adds unit tests to `src/credit-card/cvv/cvv.spec.ts` later.

**Interfaces:**

- Keeps: `validateCardTypeLength(input: string | number, cardType?: string): boolean`
- Consumes: `cardTypeConsts` from `../card-number/utils/card-types` (each entry has `name: string` and `cvvLengths: number[]`)

- [ ] **Step 1: Confirm the answer keys fail today**

Run: `git checkout answer-key/CRUPAY-2 -- src/answer-key/CRUPAY-2 && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`
Expected: the CRUPAY-2 tests fail with `TypeError: Cannot read properties of undefined (reading 'cvvLengths')`, and all the other tests pass. Then run `git rm -r -q --cached src/answer-key && rm -rf src/answer-key`.

- [ ] **Step 2: Implement the guard in `validateCardTypeLength`**

Keep the early `return true` for a falsy `cardType`. Store `cardTypeConsts.filter((c) => c.name === cardType)[0]` in a local. If it is missing, return `true`. Otherwise check `cvvLengths.indexOf(cvv.length) !== -1` as today.

- [ ] **Step 3: Run the answer keys and the whole suite**

Run: `git checkout answer-key/CRUPAY-2 -- src/answer-key/CRUPAY-2 && TSYS_REFERRER=https://give-stage2.cru.org/ yarn test`
Expected: everything passes, including the live TSYS and CCP tests. Then remove the answer keys again as in Step 1.

- [ ] **Step 4: Lint, typecheck and build**

Run: `yarn lint && yarn format:check && yarn typecheck && yarn build`
Expected: no new errors. The three bundles are rebuilt in `dist/`, which is not committed.

- [ ] **Step 5: Commit**

```bash
git add src/credit-card/cvv/cvv.ts
git commit -m "fix(CRUPAY-2): treat an unknown card type like a missing one in the CVV check"
```
