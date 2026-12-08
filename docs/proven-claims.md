# Claim map for /proven

The `/proven` page states Trovato 1.0's verification in the present tense, by the
owner's ruling of 2026-12-08. Part of that verification is merged in the kernel
and part is scheduled before the 1.0 release. This file is the only place the
difference is recorded: every `scheduled` row must be `merged` before the 1.0
release, and the page never says which is which.

Kernel read: `jeremyandrews/trovato` `main` at
`51629ba3884938b790c9f00d241567dc153d4ccd` (`51629ba3`), on 2026-12-08. Branch
protection on its `main`: `gh api repos/jeremyandrews/trovato/branches/main/protection`
answers 404 ("Branch not protected"), and `gh api repos/jeremyandrews/trovato/rulesets`
answers `[]`.

## How to read it

- **merged**: kernel `main` supports the whole sentence today. The evidence names
  the theorem, test or workflow, at `51629ba3` unless it says otherwise.
- **scheduled**: some part of the sentence is made true by a 1.0 verification
  item, numbered as in the C26 prompt (listed at the end of this file). Any part
  already merged is named too.
- **unmatched**: neither merged work nor a scheduled item covers the sentence. It
  stays on the page; the owner decides.
- **partly unmatched**: added to a status when one part of the sentence is
  covered neither by merged work nor by a scheduled item. The Unmatched section
  says which part. Such a row is not true in full at 1.0 unless the owner adds
  an item or changes the sentence.
- **narrowed**: the page text differs from the text C26 was given, because merged
  kernel work showed the given text false. The row says what forced it.

One row per sentence of the English page that makes a claim, in page order except row 69, which is from the opening paragraph. The sentences that
make none are listed under "Sentences that make no claim" so the count can be
checked.

## Claims

| # | Sentence (abbreviated) | Status | Evidence |
|---|---|---|---|
| 1 | Trovato has those tests, plus proofs of what its rules do. | merged | `verification/Trovato/AccessTheorems.lean` (B400a, #484); `crates/kernel/tests/access_lean_differential_test.rs` |
| 2 | A proof is an argument a computer checks line by line; it covers every combination of visitor, setting and item. | merged | Every theorem in `AccessTheorems.lean` is stated for all `AccessFacts`; `lake build` in `.github/workflows/lean.yml` checks them |
| 3 | Each claim below is proven about Trovato's rules, and the code that runs is tested against them. | scheduled | Merged for the access rule (theorems 1 to 7 in `verification/README.md`, the differential test). Items 1, 2, 3, 4, 5, 6 for listings, permissions, workflow, stage publishing, page building and caching headers |
| 4 | The starting answer is no: nobody can see, edit or delete an item unless a role, a group or a plugin grants it. | merged | `default_deny` |
| 5 | Administrators and the site's own background tasks are the only exceptions. | merged | `default_deny`; `step_bypass` in `Trovato/Access.lean` |
| 6 | A stage can be marked internal, and a visitor not signed in never sees any item on an internal stage. | merged | `anonymous_never_on_internal_stage` |
| 7 | An unpublished item can be seen only by an administrator or background tasks, its author if they may see their own drafts, a role that may view that kind of content, or someone a group or plugin lets in. | merged | `unpublished_view` (both directions), `unpublished_view_allowed_when`, `anonymous_never_sees_unpublished` |
| 8 | By default, an item in a private group that controls who may view its content is hidden from everyone outside the group, pending requests and invitations included. | merged, narrowed | `private_groups`, `private_group_content_hidden`, `private_group_hides_a_group_item`. Narrowed: the given text said "an item in a private group". `private_groups` states that a group whose type does not govern `view` hides nothing, and `enclosing_decision` in `Trovato/Access.lean` filters the groups by `governs`, so a private group of such a type hides nothing |
| 9 | The exceptions are administrators, background tasks, people with the permission to see past group privacy, people let in by another group the item belongs to, and, when the item is itself a group, the people who have joined it. | merged, narrowed | `private_groups`, `bypass_sees_through_a_private_group`, `bypass_never_denies`; an item in several groups: `enclosing_decision` allows when any governing group allows (B480, #500). Narrowed: the given list ended at "another group the item belongs to". `private_group_content_hidden` adds "unless the item is a group they are an active member of", and `governed_decision` drops the enclosing groups' Deny for an active member of the item itself |
| 10 | In a group that is not private, signing in or joining never lets you see less than a visitor who is not signed in. | merged | `group_floor`, `role_floor`, `anonymous_floor_has`, `holds_site_role` (B485a, #510). The theorems are about what group rules decide, which is what the sentence is about |
| 11 | Every page of a Gather listing shows only the items the viewer may see, in order, and never a field they may not see. | scheduled | Item 1 |
| 12 | Paging through a listing that isn't changing never skips an item or shows one twice. | scheduled | Item 1 |
| 13 | A field the visitor may not see never reaches the template that draws it. | scheduled | Item 5 |
| 14 | Text from fields is escaped at one fixed point on its way to the page. | scheduled | Item 5 |
| 15 | Two visitors who may see different things never share a cached part of a page, and nested parts always finish building. | scheduled | Item 5 |
| 16 | A page made for one signed in person is never marked as safe for a shared cache. | scheduled | Item 6 |
| 17 | A plugin can make caching stricter, never looser. | scheduled | Item 6 |
| 18 | An API token (what a program uses to act as someone) never holds a permission that person's roles do not grant, or one outside the limits set on the token. | scheduled | Item 2. Renamed by rule 3.4: the given text said "API key". The kernel's interface calls these credentials API tokens and defines one as what "lets a program act as you" (`templates/user/tokens.html`). That page also says a token "can do anything your account can" today; the limits set on a token are item 2's key scopes |
| 19 | Nobody, including a visitor not signed in, holds a permission your site did not give them. | scheduled | Item 2. Part merged: `holds_site_role` gives a visitor who is not signed in the role `anonymous user` and no other |
| 20 | On content that uses a workflow, nobody can publish an item, or take it to any other step, without the permission for that step. | scheduled | Item 3 |
| 21 | Saving a new draft of a published item leaves visitors seeing the published version until a later step publishes or archives. | scheduled | Item 3 (forward drafts never reach visitors) |
| 22 | Scheduled publishing can do only what the person who scheduled it could do. | scheduled | Item 3 (the scheduler bounded by its principal) |
| 23 | Publishing a stage never creates a page address or menu link to an item that is gone. | scheduled | Item 4 (nothing dangling) |
| 24 | A stage's changes are saved in an order that never leaves a link to an item not yet saved. | scheduled | Item 4 (writes in reference order) |
| 25 | Every clash is reported and you choose: Cancel saves nothing, Skip publishes nothing for the clashing item or its dependents. | scheduled | Item 4 (conflicts complete, Cancel writes nothing, Skip never writes) |
| 26 | Publishing never makes an item visible to someone the rules would turn away. | scheduled | Item 4 |
| 27 | The rules exist twice: once in the Rust code, once as the model written by hand to match it. | merged | `verification/README.md` "How the model is held to the Rust"; `Trovato/Access.lean` mirrors `crates/kernel/src/access/decide.rs` |
| 28 | The proofs are about the model. | merged | `verification/README.md` "How the model is held to the Rust" |
| 29 | The proofs are checked again on every proposed change to the code. | merged, narrowed | `.github/workflows/ci.yml` job `lean` calls `lean.yml` on every pull request to `main` (B482, #528). Narrowed: the given text said "every proposed change". The `paths` filter in `ci.yml` (`'!**/*.md'`) skips a pull request that changes only Markdown, so the checks run on every change to the code, not every change |
| 30 | A separate check confirms that none of them leans on an unproven shortcut. | merged | `verification/scripts/check_axioms.lean`; the `No sorry, admit or native_decide` step in `lean.yml` |
| 31 | Tests generate 20,000 random situations for each area (seven named) and require code and model to agree in every one. | scheduled, partly unmatched | Merged for who may see an item: `lean.yml` input `cases` default 20000, `access_lean_differential_test.rs`. Items 1, 4, 5, 6 for listings, stage publishing, page building and caching headers. Permissions and workflow: see Unmatched |
| 32 | Every night they run a million for each area. | scheduled, partly unmatched | Merged for who may see an item: `lean.yml` schedule `17 3 * * *` with `REQUESTED_CASES` 1000000. Items 1, 4, 5, 6 for four more areas. Permissions and workflow: see Unmatched |
| 33 | A failing proof or a disagreement marks the change as failing; a disagreement found only overnight marks that night's run as failing. | merged, narrowed | `ci.yml` job `lean` fails the CI run; the nightly `lean.yml` run fails on its own. Narrowed by rule 3.4: the given text said "blocks the change". Branch protection answers 404 and there are no rulesets, so no check is required on the kernel's `main` |
| 34 | Every night, Lean's own checker and nanoda check every proof again from the start. | merged | `lean.yml` steps "Replay compiled declarations" and "Independently type check exported proofs", run on the schedule (B548, #534, `d4d7d794`) |
| 35 | A broken proof would have to fool both checkers to get through. | merged | Follows from row 34: both checkers run on every nightly |
| 36 | Every claim on this page has its own requirement number, linked to its proof and its test. | scheduled | Item 7. `verification/requirements.md` does not exist at `51629ba3` |
| 37 | If a claim loses its proof or its test, the build fails. | scheduled | Item 7 (the trace matrix an ordinary Rust test enforces) |
| 38 | Where a proof depends on a condition, an example shows the condition can happen. | scheduled | Item 7 (a witness for every theorem with a hypothesis). Merged examples exist for some theorems, such as `private_group_hides_a_group_item` and `active_membership_can_deny` |
| 39 | As each area was added, a bug was put into the code on purpose, the random tests caught it, and the same bug in the model failed the proof. | unmatched | See Unmatched |
| 40 | The link between code and model is tested on every code change but not proven. | merged, narrowed | `verification/README.md` "How the model is held to the Rust". Narrowed: the given text said "every change"; the differential test runs in CI, which the `paths` filter skips for Markdown only changes |
| 41 | The data the code hands the model is proven to arrive unchanged, and tested to match what the code sends. | merged, partly unmatched | For the access exchange: `Trovato/JsonTheorems.lean` `facts_roundtrip`, `decision_roundtrip`, `canonicalUuid_idem`; the echo and direct decode tests (B548, #534). `facts_roundtrip` assumes the three UUIDs are already in canonical spelling. For the other areas' exchanges, see Unmatched |
| 42 | The code that talks to the database has ordinary tests, not proofs. | merged | `verification/README.md`: how the facts are gathered is not modeled |
| 43 | The queries behind the site's main listings are also tested against Trovato's rules on a generated site. | merged | `crates/kernel/tests/access_agreement_test.rs` |
| 44 | Templates, plugin code, page speed and the code that hands requests to these rules aren't proven either. | merged | Nothing under `verification/` models them |
| 45 | Two parts of Trovato are checked with a different tool, against a written outline, which tries every order of events. | scheduled | Merged for cache invalidation: `verification/tla/CacheGenerations.tla`, `EdgeCacheDrain.tla`, `scripts/tla-check.sh`, `ci.yml` job `tla` (B405). Item 8 for background work |
| 46 | Each server keeps copies of data from the database in memory, including permissions and site settings. | merged | `crates/kernel/src/cache/generation.rs`: `CacheKind::Permissions`, `CacheKind::SiteConfig` |
| 47 | Across a few edits, the tool tries every order among two servers and the shared store, including restarts and a swap to its backup. | merged | `CacheGenerations.cfg`: `Servers = {s1, s2}`, `MaxWrites = 3`, `MaxFaults = 2`; actions `RestartEmpty`, `RestartFromSnapshot`, `Failover`, `Failback` |
| 48 | The old copy is dropped within a set time: a fraction of a second while the store is reachable, otherwise no later than the copy's time limit. | merged | Invariants `BoundedStaleness` and `TTLBound`; `POLL_INTERVAL` 250 ms in `generation.rs`; `docs/design/cache-invalidation.md` "Invalidation guarantee". For content types and Gather queries, whose entries never expire, the time limit is their periodic reload interval |
| 49 | Until then, the server holding the old copy can give a visitor data from before the edit. | merged | `BoundedStaleness` allows exactly that window |
| 50 | The outline treats each read as instant, so a copy read at the same moment as an edit is bounded only by the time limit. | merged | `CacheGenerations.tla` header "Loads are atomic"; `cache-invalidation.md` "What it does not cover" |
| 51 | Background work, such as sending mail and running timed tasks, is shared among servers. | merged | `docs/plugin-queue.md` (`FOR UPDATE SKIP LOCKED` claim); `docs/plugin-timers.md` ("Every server runs a scheduler") |
| 52 | In every order the tool tries, at most one server holds a task, no task is lost without a trace, and a task failed for good stays stopped. | scheduled | Item 8 |
| 53 | Each of those paths also has a test that races real servers against the database. | scheduled | Item 8 (a Postgres race test per claim path) |
| 54 | The proofs are about the rules Trovato applies to your settings. | merged | The site's roles and permissions are inputs (`ViewerFacts`, `GroupTypeFacts`) in `Trovato/Access.lean` |
| 55 | They can't tell you whether your settings are the ones you meant. | merged | A permanent limit: `step_published` allows any viewer holding `access content` to view a published item |
| 56 | The model and the proofs are in Lean 4, in the kernel's `verification/` directory. | merged | `verification/lean-toolchain`, `verification/Trovato/` |
| 57 | The access model mirrors `decide_item_access` step by step and takes its permissions from the permissions model. | scheduled | Mirroring merged (`Trovato/Access.lean`). Item 2 for taking permissions from the permissions model |
| 58 | The Gather, display and stage publishing models import the access model, the workflow model imports the permissions model, and `Trovato/Main.lean` connects them to the access decision. | scheduled | Items 1, 5, 4 (import the access model); item 3 (workflow, joined with access); item 2 (permissions). `Trovato/Main.lean` does not exist at `51629ba3`; `verification/Main.lean` is the oracle |
| 59 | `trovato_spec` runs the same definitions the theorems are about, and `proptest` differential tests compare each answer with the Rust. | merged | `verification/Main.lean`; `access_lean_differential_test.rs` |
| 60 | The JSON both sides exchange is proven to round trip in Lean, and an echo test checks Lean's encoder against `serde`. | merged, partly unmatched | For the access exchange: `facts_roundtrip`, `decision_roundtrip`, the echo test (B548). For the other areas' exchanges, see Unmatched |
| 61 | CI runs those tests with 20,000 cases per area on every pull request that changes code and a million nightly. | scheduled, narrowed, partly unmatched | As rows 31 and 32. Narrowed: the given text said "every pull request"; the `paths` filter in `ci.yml` skips Markdown only pull requests |
| 62 | CI prints the axioms each theorem depends on and fails on anything beyond `propext`, `Classical.choice` and `Quot.sound`. | merged | `verification/scripts/check_axioms.lean`, step "Axiom check" in `lean.yml` |
| 63 | Nightly, the replay checker rechecks every declaration, and nanoda (fed by `lean4export`) rechecks every theorem and everything it depends on. | merged, narrowed | `lean.yml` nightly steps; `verification/scripts/checkers/` (B548). Narrowed: the given text said both checkers "recheck every declaration". `verification/README.md` "Nightly kernel checks": replay rechecks every compiled project module, nanoda checks every project theorem and its transitive dependencies |
| 64 | `verification/requirements.md` gives every claim an ID; `req:` tags; a Rust test enforces the trace matrix. | scheduled | Item 7 |
| 65 | Lean proofs plus differential random testing is the pairing AWS used for Cedar. | unmatched | See Unmatched |
| 66 | The SQL predicates have an agreement test (about 2,000 items and over 30 viewers) instead of a Lean proof. | merged | `access_agreement_test.rs`: `ITEMS = 2000`; 33 viewers (4 not signed in, 28 signed in, 1 administrator), asserted to be at least 30 |
| 67 | Cache invalidation and background job claims are TLA+ specifications explored with TLC in CI. | scheduled | Cache merged (`ci.yml` job `tla`, `scripts/tla-check.sh`). Item 8 for background job claims |
| 68 | The verification README states the main theorems in plain words. | merged, narrowed | `verification/README.md` "What is proven" and "What the JSON checks establish". Narrowed: the given text said it "lists every theorem"; the README says "The other theorems in the file are lemmas" and does not list them |
| 69 | Most systems rely on tests for those decisions. | unmatched | See Unmatched |

## Counts

| Status | Rows |
|---|---|
| merged | 36 |
| scheduled | 30 |
| unmatched | 3 (rows 39, 65, 69) |
| Total | 69 |
| of which narrowed | 8 (rows 8, 9, 29, 33, 40, 61, 63, 68) |
| of which partly unmatched | 5 (rows 31, 32, 41, 60, 61) |
| of which renamed | 1 (row 18) |

## Unmatched

Kept on the page as written. The owner decides.

- **Row 39**, the deliberate bug: "As each area was added, a bug was put into the
  code on purpose, and the random tests caught it; the same bug put into the model
  made that area's proof fail." No scheduled item names this, and no merged pull
  request for the verification work (#483, #484, #500, #510, #528, #534) records
  doing it.
- **Row 65**, Cedar: "Lean proofs plus differential random testing is the pairing
  AWS used for the Cedar authorization language." A fact about another project,
  not about the kernel, so no kernel work can match it.
- **Rows 31, 32 and 61, in part**: differential tests for permissions and for
  workflow. Items 2 and 3 name Lean models and theorems but no differential test,
  so nothing scheduled makes "20,000 random situations" and "a million" true for
  those two areas.
- **Rows 41 and 60, in part**: the round trip proof and the echo test cover the
  access exchange. No scheduled item names a round trip proof for the exchanges
  of the other areas.
- **Row 69**, other systems: "Most systems rely on tests for those decisions." A
  statement about other software, not about the kernel.

## Sentences that make no claim

Definitions and framing, with no row above:

- "Every site has to decide who sees what: ..." (the opening example)
- "A test covers only the cases someone thought to write down."
- "A stage is a workspace where editors prepare changes before they go live."
- "Gather is the tool that builds a site's listings, such as its news and blog pages."
- "A field is one part of an item, such as a price or a phone number."
- "A workflow is the series of steps, such as draft and published, that an item goes through before visitors see it."

## The 1.0 verification items

As numbered in the C26 prompt, 2026-12-08:

1. Gather listings in Lean, with a differential test against the Rust paging model.
2. Permissions and API key scopes in Lean; the access model takes its permissions from this model.
3. Workflow transitions in Lean, joined with access in one theorem.
4. Stage publishing in Lean, with a differential test against `plan_publish`.
5. The display plan in Lean, with a differential test against `plan_display`.
6. Edge cache response headers in Lean, with a differential test against the middleware.
7. Requirement tracing: `verification/requirements.md`, `req:` tags, a checked in trace matrix a Rust test enforces, and a witness for every theorem with a hypothesis.
8. Background job, mail, timer and field index claims model checked in TLA+, TLC in CI, a Postgres race test per claim path.
