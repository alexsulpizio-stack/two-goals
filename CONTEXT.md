# Two Goals — Context

**What it is:** A financial-planning web app built around personal financial goals, with Quicken data import.

**Repo:** `alexsulpizio-stack/two-goals` · **Deployed:** two-goals.vercel.app

---

## Direction

The app is mid-overhaul, not in maintenance. Al dislikes the existing flow — it was built before his current development approach — and has authorized dramatic changes. **Do not preserve a confusing workflow just because it already exists.**

---

## Product requirements

**Quicken imports must be auditable.** Al needs to see the detail behind an import to judge its accuracy, not just the resulting totals. Financial conclusions should trace back to source records. This shapes the data model, not just the UI. Open question: what reconciliation or validation display is actually needed beyond raw records.

**Built-in AI assistant for direction** — guidance on what to do next, not a generic chatbot. Scope is undecided: what data it can read, whether it calculates or only explains, whether it can recommend goal changes, whether conversations persist, whether it takes actions.

---

## Security status

- **Guide access protection landed.** Production Guide requests now require a private session established with `GUIDE_ACCESS_PASSWORD` (minimum 12 characters). The session uses an HttpOnly, Secure, SameSite=Strict cookie and lasts 30 days.
- **Production fails closed.** If `GUIDE_ACCESS_PASSWORD` is missing or too short, Guide does not make AI requests.
- **Unlock attempts and Guide requests are rate limited.** These are process-local safeguards, so the password still needs to be long and unique.
- **AI credentials remain server-side.** The browser calls `/api/guide`; it does not receive the OpenAI or Gateway credential.
- **Verified in production (Dec 2, 2026):** `GUIDE_ACCESS_PASSWORD` is configured (`/api/guide/access` reports `configured: true`), and unauthenticated `GET` and `POST /api/guide` both return 401 `guide_locked`.

---

## Check these first

- **Spending cap on the OpenAI key**, given auto-merge and auto-deploy are both on. Only Al can set this in the OpenAI dashboard.
- **Production unlock with the real password** — the locked state is verified; a signed-in unlock and one Guide answer still need Al to enter the password.

---

## Open work

- **AI architecture undecided.** Vercel AI Gateway refused requests without a card on file; a direct OpenAI credential is now working (`provider: openai`, `model: gpt-5.6-luna`, `credentialSource: openai-key`). Unclear whether direct access is the permanent choice or a workaround. Don't fix the Gateway path without settling that.
- **Input bug fixed (Dec 2, 2026).** Decision Engine number fields wrote 0 back the moment a field was cleared, so typing a new amount produced values like "02500000". Fields now keep the typed text separately and only save complete numbers. Verified in a browser: typing, decimals, live result updates, and persistence after reload.
- **Validation status (Dec 2, 2026):** lint, all 11 test suites, type check, and production build pass; Decision Engine inputs, recalculation, and local persistence verified in a browser; production deploy matched repo HEAD (`83c06ec`) before this change. Not yet exercised by hand: a real Quicken file import, Export/restore backup, and an unlocked Guide conversation.

---

## Calculation review (Dec 20, 2026)

Fixed: bridge and contract pay rise with inflation from the as-of year; Social Security rises at the selected scenario's inflation; annual saving earns returns before retirement (conservative case uses its own return); the mortgage payoff year counts as a full payment year.

Closed Dec 20, 2026: child support does not apply to Al's situation, so its inflation treatment was left as is. The stress amount replacing base support is intended; the field is labeled "Stress total child support." Both child support fields should be 0 for Al; a nonzero stress amount with no end year makes Combined D and the extended-support test show NOT TESTED.

Resolved Dec 20, 2026: added "Current medical costs included in spending," which removes current out-of-pocket medical costs from retirement spending so healthcare phases are not double counted. Al is not sure whether the run rate includes medical costs; the likely overlap is out-of-pocket costs paid from bank or card, not paycheck-deducted premiums. Field defaults to 0 until he fills it in.

Set aside by Al: Darlene's wages have no end date and are not inflated. This only matters when "Darlene net wages" is above 0.

Al wants results conservative (Dec 20, 2026). Done: 85% of Social Security is taxed at the scenario flat rate, and withdrawals come out at the start of each year before returns. Lean conservative on any future modeling choice.

Added Dec 22, 2026: a pension with a start age ("Monthly pension before tax," "Pension start age"). It counts in every strategy, never rises with inflation, and is fully taxed at the scenario rate. Defaults to $0 at 65, so older saved plans are unchanged. Real amounts stay in the saved plan, never in this public repo.

Confirmed by Al Dec 22, 2026: the ACA cost covers Alex and Darlene only; no child will need coverage in 2032. Screen labels now say so. The saved field names (`acaFamily...`) are unchanged so saved plans still load.

Changed Dec 22, 2026, after a full audit (approved by Al):
- **Tax method:** federal joint brackets (2027 law, indexed by inflation) or the old flat rate. With brackets, conservative and stress cases scale the tax by the ratio of their saved flat rates. Update `FEDERAL_JOINT_BRACKETS` when the law or yearly figures change.
- **Healthcare growth above inflation:** added to general inflation in every case.
- **Social Security cut:** a separate stress test, never part of the main result.
- **Yearly gap:** planned spending minus the most that lasts through the main planning age, in living-cost base-year dollars. Shown first; the largest single-year shortfall is in future dollars.
- **Bridge job:** adds Darlene's Medicare cost once she reaches Medicare.
- Removed the "Use approved timing" button: it would have changed Al's chosen planning age.
- Older saved plans load with the flat tax and no extra healthcare growth, so nothing changes until those inputs are set.

Stop-date labels (Dec 22, 2026): a saved `retirementAge` of N has always meant pay ends December 31 of the year before the primary person turns N, at age N - 1. Screens now show that stop date instead of the bare age. Only labels changed; the math and saved values did not. The chosen date is kept in the saved plan and the private project notes, not here.

## Workflow

Auto-merge and auto-deploy are both enabled for this project by preference. Ship validated work rather than pausing for approval at each step — this does not extend to destructive operations or unrelated changes.

See `AGENTS.md` for working conventions.
