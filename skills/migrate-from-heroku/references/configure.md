# Phase 4 — configure

The ordering below is load-bearing for two reasons: process auto-detection must not be
suppressed, and an attachment's env var name is only known once the attach response returns
it.

## 1. Create the app

`hatchbox_create_app` with `cluster_id`, `name`, `repo_path`, `branch`, and
`connected_account_id` from `hatchbox_list_account_git_providers`.

**This call validates the repository, and a 422 here means the connected Git provider cannot see
it** — see `references/troubleshooting.md`. It is a common first failure for a migration, because
the repo is often private and newer than the Hatchbox GitHub App installation. Nothing is created
when it fails, so the fix is granting access and calling again; there is no partial state to
clean up.

Leave `health_check_uri` blank when the app serves Rails' `/up`: Hatchbox finds `/up` itself
after a deploy and uses it from then on. Set it only when the app's health endpoint is somewhere
else — Hatchbox polls it to decide whether a deploy succeeded, and with no health check at all a
booting-but-broken app reports a successful deploy.

### Record the app's Hatchbox hostname now

Every app gets a hostname of the form `<hashid>.hatchboxapp.com`, and Phase 6 and Phase 7 both
smoke test against it. `hatchbox_get_app` returns it as **`hatchbox_domain`**. Do not look for it
in `hatchbox_list_domains`, which returns `[]` until a custom domain exists — the hostname is
derived from the app's hashid rather than stored as a domain record.

Record it in the ledger next to the app id. Do it here, at creation, not at Phase 6.

Two conditions have to hold for that hostname to resolve at all, and both are set at creation
time:

- The cluster must already have a server with a public IP. The DNS record is written by an
  `after_create_commit` hook that is skipped when the cluster has no IP yet, and **nothing
  retries it**. Provision the server before creating the app.
- Hostname DNS is managed by Hatchbox. There is nothing for the user to configure.

## 2. Create and attach databases

`hatchbox_create_database` with `database_cluster_id` and `name`, then `hatchbox_attach_database`
with `app_id` and `database_id`.

`attach_database` takes an optional **`env_var`** naming the variable the connection string lands
in. Pass it explicitly rather than relying on the default, which is auto colour-prefixed on
collision — that is how a second attachment becomes `RED_DATABASE_URL`.

**Read the name back off the response regardless.** Choosing a name is not proof the server used
it. Record every returned name in `.hatchbox/inventory.json` under a `hatchbox` key; that ledger
is what Phase 6 checks against `hatchbox_list_env_vars`.

For an app with a second database (Heroku's `HEROKU_POSTGRESQL_<COLOUR>_URL`), attach it under a
name the app already reads, and confirm from the response that it was not renamed underneath you.

## 3. Create env vars

`hatchbox_create_env_vars` with `app_id` and `env_vars: [{name, value}]`, for the classified set
**minus anything an attachment already provided and minus what Hatchbox sets on a new app**
(`PORT` and `LD_PRELOAD`). Creating a name that already exists fails with a 422 — that is the
signal you tried to set something the attachment or Hatchbox owns. Only an attachment
prefix-renames on collision; an env var create never does.

Include the runtime-only variables from Phase 1's `heroku run env` delta. **`SECRET_KEY_BASE` is
the one that matters**: it is set by the Ruby buildpack rather than being a config var, so it does
not appear in `heroku config`, and an app that boots on a freshly generated key invalidates every
existing session and signed cookie without failing anything.

Record the returned names. `hatchbox_list_env_vars` lists the app's names (never values), so
check the ledger against it before moving on.

Values go inline in the tool call, which means they go through the conversation. See
"Setting values means putting them through the conversation" in `references/env-vars.md`, and
raise it with the user before sending production credentials.

## 4. Set the scripts

`hatchbox_update_app` with `post_deploy_script` ← the Heroku release phase command.

**It is `post_deploy_script`, not `build_script`.** The release phase runs after the slug is
built and before traffic moves, which is what `post_deploy_script` does; the build script runs at
a different point and will not have a database to migrate against.

## 5. Cron jobs — in the repo, not here

The Scheduler jobs become `.hatchbox/cron.yml`, committed on the `hatchbox-migration` branch in
Phase 5, so they are versioned with the app and arrive with its first deploy:

```yaml
prune_exports:
  schedule: "*/10 * * * *"
  command: ruby bin/prune-exports
nightly_billing:
  schedule: "0 4 * * *"
  command: bin/rails billing:run
  environments: production   # or [production, staging]; left out, every environment
```

Each deploy syncs the file into the app's cron jobs by name. Those jobs are locked in the
dashboard and API, and a job already made in Hatchbox with the same name is taken over rather than
duplicated. `environments` matches the app's environment, which lets a pipeline's staging run and
production run share one file.

**The jobs start running with the Phase 6 rehearsal deploy**, against restored production data
while Heroku is still live — a nightly billing or mail job would run twice. Before that deploy,
ask the user to switch off "Run cron jobs on this app" on the app's Cron Jobs page in the
dashboard (there is no API call for it), and to switch it back on at cutover, after the Heroku
Scheduler jobs are deleted. Say which you did in `MIGRATION.md`.

Carry the command **verbatim**. A Scheduler entry is arbitrary shell — `rails db:sweep`,
`ruby bin/prune.rb` and `bin/thing --flag` are all valid — and rewriting one into an assumed
`rails <task>` shape breaks it. Translate only the *schedule*: Scheduler's "every 10 minutes"
becomes `*/10 * * * *`, "hourly" becomes `0 * * * *`, "daily at 04:00 UTC" becomes `0 4 * * *`.

Cron jobs only run on a server with the `cron` role. The file syncs either way, so a cluster
without one accepts the jobs and silently runs none of them. Phase 3 checked the role.

## Auto-deploy is ON by default — decide about it here

`hatchbox_create_app` returns `auto_deploy: true`. That is a hazard for the phases that follow:
Phase 5 makes repo changes, and a push or merge to the app's branch will trigger a deploy before
the data is restored and possibly before the env vars are complete.

**Before disabling it, know the trap.** `hatchbox_disable_app_auto_deploy` is ungated, but
`auto_deploys#create` — re-enabling — sits behind `require_payment_method!`. On a trial without a
card you can turn it off and then be unable to turn it back on.

**No API call reports whether a card is on file.** `hatchbox_get_account` does not include it and
there is no billing tool, so "check first" means asking the user to look in the dashboard. If you
are not going to ask, take the other branch: **leave auto-deploy on** and make sure nothing pushes
to the app's branch until Phase 6 is done. Phase 5 works on a `hatchbox-migration` branch and
pushes nothing, so the realistic risk is a teammate or another agent session pushing to the
deploy branch while the app has no data.

Say which one you chose in `MIGRATION.md`. Silently disabling a feature the user cannot restore
is worse than the hazard it avoids.

## What is NOT done here

- **Processes.** See `references/processes.md` — creating one before the first deploy suppresses
  auto-detection.
- **Cron jobs.** `.hatchbox/cron.yml` in Phase 5.
- **Domains.** Deferred to Phase 7: the only DNS-visible step, and gated behind
  `require_payment_method!`.
