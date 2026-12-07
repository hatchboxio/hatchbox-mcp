# Troubleshooting

## Asynchronous tools and log polling

`hatchbox_deploy_app`, `hatchbox_restart_app`, every process write, `hatchbox_provision_server`
and `hatchbox_reboot_server` are asynchronous. They return a **log id**. The call returning is
not the operation succeeding.

Poll `hatchbox_get_log` with that `log_id` until it reaches a terminal value. **The field is
`state`, not `status`** — there is no `status` key on a log, so code that reads one polls forever
against `None` and times out looking like a hung deploy. Terminal values are `completed`,
`failed` and `aborted`. Poll every 5 seconds for the first minute, then every 15.

A deploy log is also **shallow**: the parent record carries a short summary body, and the real
output is in `child_logs`. Fetch the child by its id when diagnosing a failure — the parent will
tell you a deploy failed without telling you why.

`hatchbox_enable_process` and `hatchbox_disable_process` return **no log id on a no-op** (the
process was already in that state). Absence of a log id there is success, not an error.

## A deploy failed

**Never report a bare "the deploy failed."** Fetch the log body and read it. The common causes,
in the order they actually occur:

| Symptom in the log | Cause |
|---|---|
| `Could not find <gem>` / bundler resolution errors | Ruby version mismatch — check `local.ruby_version` against the server |
| `PG::ConnectionBad` during `post_deploy_script` | The attachment's env var name is not what `database.yml` reads |
| `Redis::CannotConnectError` | No `redis` role on any server in the cluster |
| Asset build failures | Node buildpack did work Hatchbox's build script does not — set `build_script` |
| Deploy reports success, app 502s | No health check: the app has no `/up` for Hatchbox to find and `health_check_uri` is blank, so a booting-but-broken app passed |

## The two 402s

Distinguishable only by message, and they mean different things:

- **Subscription required** — no active subscription. The 7-day trial counts. Nothing works.
  The message names the account: `An active subscription is required for <account name>`. If the
  user has more than one account, check you are using the right `account_id` before sending them
  to billing — this 402 is also what an account they merely belong to, but have not subscribed,
  returns.
- **Payment method required** — subscribed, on trial, no card. Gates `domains#create`,
  `domains#update` and `auto_deploys#create` specifically. Everything else works, so this one
  first appears at Phase 7, having let five phases succeed.

Say which one it is and what unblocks it. "402" alone sends the user to the wrong place.

## A 422 on app creation: "Could not validate <repo> on github_app"

The connected Git provider cannot see that repository. The repo path is usually fine — check it
against `git remote -v` before assuming a typo. The real cause is nearly always **access**:

- A **GitHub App grants access per repository.** If the repo was created after the Hatchbox app
  was installed, and the installation is scoped to "only select repositories", the new repo is
  not in the grant. This is the common case for a migration, because people often create the
  repo and connect Hatchbox on the same day.
- The repo is **private** and the connected account is not the owner.
- The repo belongs to an **organisation** whose installation is separate from the personal one.

Fix: at github.com/settings/installations, open the Hatchbox app and add the repository (or
switch it to all repositories). No Hatchbox-side change is needed and nothing must be recreated —
`hatchbox_create_app` simply succeeds on the next attempt.

Confirm the repo really exists and is spelled as Hatchbox expects before sending the user to
GitHub: `gh repo view <path> --json nameWithOwner,isPrivate`.

## Cron jobs that never run

No server in the cluster carries the `cron` role. `.hatchbox/cron.yml` still syncs, so the jobs
appear in Hatchbox and simply never fire; creating one through the API 422s instead. Phase 3 was
supposed to catch this. If a deploy log says it couldn't sync `.hatchbox/cron.yml`, the file is
invalid — the message names the problem, and the previous jobs stay as they were.

## A 422 on env var creation

The name already exists — almost always because a database attachment created it, or it is one
Hatchbox sets on every new app (`PORT`, `LD_PRELOAD`). `hatchbox_list_env_vars` shows what is
there. Do not retry with `update`; work out which attachment owns it first, because overwriting
a live connection string points the app at nothing.
