---
name: migrate-from-heroku
description: Use when migrating a Rails application from Heroku to Hatchbox — inventorying a Heroku app's config, add-ons, dynos and database, producing a reviewed migration plan, and carrying out the move. Triggers on "migrate from Heroku", "move off Heroku", "Heroku to Hatchbox", or a Heroku app that needs a new home.
---

# Migrate from Heroku to Hatchbox

Takes one Rails app from Heroku to Hatchbox: inventory, a reviewed plan, then a rehearsed
cutover with a rollback path.

## Before anything else

**Rails only.** If the app is not Rails, stop and say so — the value here is the
framework-specific mapping, and guessing at another stack does the user a disservice.

**One app per run.** If the user has a pipeline, pick the staging app first. Its `MIGRATION.md`
is what the production run reads to avoid re-deciding everything.

## Phase 0 — Preflight

Run these checks before touching anything. Report all failures at once rather than one per turn.

1. `heroku auth:whoami` — the Heroku CLI must be installed and logged in.
2. `jq --version` — required by the inventory script. Install with `brew install jq`.
3. `git status --porcelain` — the working tree must be clean.
4. Confirm a Rails app: `config/application.rb` and `Gemfile.lock` exist.
5. Call `hatchbox_get_me`. This is the canary.

### Reading the `hatchbox_get_me` result

A **402** here means the Hatchbox account cannot use the API yet, and no later phase will work.
There are two distinct 402s and they are only distinguishable by message:

- *Subscription required* — the account has no active subscription. The 7-day free trial counts.
  Send the user to https://hatchbox.io to sign up and subscribe.
- *Payment method required* — subscribed, on trial, no card on file. Domains are gated behind
  this, and a migration needs a domain, so it must be resolved before Phase 7 regardless.

A **401** means `HATCHBOX_API_TOKEN` is missing or wrong — tokens are created at
https://hatchbox.io/api_tokens.

Do not proceed past Phase 0 until `hatchbox_get_me` returns a user.

## Phase 1 — Inventory (read-only)

Read `references/heroku-inventory.md`, then run `scripts/heroku_inventory.sh` from this skill's
directory (not the app's), with the app's repo as the working directory:

```bash
<this skill's directory>/scripts/heroku_inventory.sh <heroku-app-name>
```

It writes `.hatchbox/inventory.json`. **Append `.hatchbox/inventory.json` to `.gitignore` before
running it** — the file contains every config var in plaintext. Ignore that file, not the whole
`.hatchbox/` directory: Hatchbox reads `.hatchbox/cron.yml` and its deploy hooks from the repo, so
they must stay committable.

## Phase 2 — Plan (the review gate)

Read `references/addons.md` and `references/env-vars.md`, then write `MIGRATION.md` following
`references/migration-template.md`.

**Names and classifications only — never secret values in `MIGRATION.md`.**

### Completeness gate — run before showing the file

Silent emptiness is this phase's failure mode. A table left empty because nothing was *collected*
reads identically to one empty because there was nothing to collect, and the migration then looks
clean right up until the thing you dropped was needed. Check each invariant below. Where you
genuinely could not fill something in, **write why in the file** — never leave it blank.

- [ ] `scheduler` appears in `addons` → the Scheduled jobs table has rows, or states that the job
      list was not collected from the dashboard and why
- [ ] `local.procfile` contains a `release:` line → the Release phase section quotes that command
      rather than saying "None"
- [ ] `addons` is non-empty → every entry has a row in the Add-ons table, including any bucketed
      as a blocker
- [ ] every judgment-call var present in `config` → carries a non-empty Note saying what was
      decided and why
- [ ] every var whose **value** looks like a filesystem path is labelled re-point, not keep —
      `/app` does not exist on the new host, and a carried-over path fails silently
- [ ] `domains` contains a `kind: "custom"` entry → that hostname appears in the Cutover section
- [ ] `local.gems.rack_timeout` was checked before labelling `RACK_TIMEOUT_SERVICE_TIMEOUT`
- [ ] the `heroku run env` delta against `config` was either run, or its omission stated — and it
      is **not optional** if `local.profile_d_writers` is non-empty
- [ ] `grep -rn 'ENV\["HEROKU_' app lib bin config` was run before dropping the `HEROKU_*` vars,
      and every hit has a stated replacement — dropping them is right, dropping them unexamined
      leaves the reader getting `nil`

Stop here and have the user approve the file. Nothing is written to Hatchbox until they do.

## Phase 3 — Provisioning (the handoff)

Read `references/provisioning.md`. Print the filled-in checklist, then poll
`hatchbox_list_account_clusters` and `hatchbox_list_servers` until the server is ready. Verify
the roles match what the app needs before continuing.

## Phase 4 — Configure

Read `references/configure.md`. Order is load-bearing: create app → create and attach databases
(reading injected env var names off the responses) → create env vars → set `post_deploy_script`.
**Do not create processes here.** Cron jobs go in the repo in Phase 5. Domains wait for Phase 7.

Also record the app's `<hashid>.hatchboxapp.com` hostname here — `hatchbox_get_app` returns it as
`hatchbox_domain` — because Phases 6 and 7 both smoke test against it.

## Phase 5 — Repo branch

Read `references/rails-changes.md`. Branch `hatchbox-migration`, make the edits — including
`.hatchbox/cron.yml` for the Scheduler jobs — run the app's own test suite, present the diff.
Push nothing without approval; a failing suite stops the phase.

## Phase 6 — Deploy and rehearse

**This runs days before cutover. It is what makes the real cutover boring.**

1. `hatchbox_deploy_app`, then poll `hatchbox_get_log` to a terminal state. On failure read the
   log body and diagnose against `references/troubleshooting.md` — never report a bare failure.
2. Reconcile processes — `references/processes.md`.
3. Rehearse the data transfer — `references/database-transfer.md`.
4. **Re-run the release phase after the restore.** This phase deploys before it restores, so the
   restore reverts anything `post_deploy_script` wrote to the source platform's values. Redeploy
   before smoke testing. (Phase 7 restores before deploying and does not need this.)
5. Smoke test against the Hatchbox hostname recorded in Phase 4, exercising credential paths.

### Reconciliation gate — run before leaving Phase 6

- [ ] every Procfile entry is accounted for as dropped, updated, created, or already correct
- [ ] the `web:` entry was dropped, not translated
- [ ] every entry with no detected counterpart was **created** — state the count, and state zero
      explicitly if it is zero
- [ ] every process write was polled to a terminal state
- [ ] `hatchbox_list_env_vars` lists exactly the intended names from `MIGRATION.md`, plus the
      ones Hatchbox sets itself (`PORT`, `LD_PRELOAD`)

## Phase 7 — Cutover

Read `references/cutover.md`. Everything here was rehearsed in Phase 6.

Pick the window with the cluster's maintenance window in view: new clusters may reboot weekly
(Sunday, opening between 1 and 4am local, by default, for three hours), and
`hatchbox_get_cluster` returns `next_maintenance_window_at`. Neither the rehearsal nor the
cutover may overlap it.

TTL down 24h ahead → maintenance on → scale **every** dyno type to 0 → **delete the Heroku
Scheduler jobs** → final capture → Hatchbox maintenance on → restore → deploy → maintenance off →
smoke test on the Hatchbox hostname → create the domain and flip DNS → verify HTTPS.

### Cutover gate — run before flipping DNS

- [ ] Phase 6 was rehearsed end to end, including a real restore
- [ ] the cutover window does not overlap the cluster's maintenance window
- [ ] a card is on file — `hatchbox_create_domain` 402s without one, at the very last step
- [ ] every Procfile dyno type is scaled to 0, not just `web` and `worker`
- [ ] the Heroku Scheduler jobs are deleted — scaling to 0 does **not** stop them, they run on
      one-off dynos — and "Run cron jobs on this app" is back on in Hatchbox
- [ ] the smoke test exercised mail, storage, a named queue, and an existing signed cookie
- [ ] HTTPS on the custom domain was verified with a real request, not inferred from the domain
      record existing — and any wildcard domain has `dns_provider`/`dns_access_token` set
- [ ] the Heroku app, its add-ons and its data are all still intact for rollback
- [ ] the rollback order is understood: DNS back first, then `heroku maintenance:off`
