# Env var classification

Every key in `inventory.json`'s `config` object gets exactly one of four labels — **keep**,
**drop**, **re-point**, **re-signup**. Put the table in MIGRATION.md with **names and labels
only — never values**.

## drop — Heroku injects these; Hatchbox does not need them

- `PORT` — Hatchbox sets it per process via socket activation. Because the platform supplies it
  on **both** sides, a post-migration check that treats a still-present `PORT` as a leftover you
  wrongly recreated will report a false failure. Confirm against your own ledger instead: if you
  never created it, it is the platform's.
- `DYNO`, `DYNO_RAM` (`WEB_CONCURRENCY` is a judgment call — see below, do not blanket-drop it)
- `JEMALLOC_ENABLED`, `JEMALLOC_VERSION` — the jemalloc buildpack's switches. A new Hatchbox app
  already preloads jemalloc through `LD_PRELOAD=libjemalloc.so.2`, which Hatchbox sets alongside
  `PORT`. Do not create `PORT` or `LD_PRELOAD`: both already exist, so either fails with a 422.
- `HEROKU_*` — all of them, including the dyno-metadata labs vars. **Grep the source before you
  drop them**, see below.
- Any add-on var whose add-on is bucketed **drop** in `references/addons.md`.

`DATABASE_URL` is **not** in this list — it is re-point, because the attachment supplies the same
name. Do not carry Heroku's value across, but do not label it drop either; it has exactly one
label and that label is re-point.

### Grep the source before dropping `HEROKU_*`

Dropping them is right. Dropping them *without looking* is not. Anything in the app reading one
gets `nil` and carries on:

```bash
grep -rn 'ENV\["HEROKU_' app lib bin config
```

For each hit, decide what supplies the value now. The common one is `HEROKU_SLUG_COMMIT` for a
deploy/revision marker. Hatchbox does **not** write a `REVISION` file and does not give the
running app a revision variable: `REVISION` (the deployed commit) is an env var only inside the
deploy's own scripts. If the app needs the revision at runtime, have `build_script` write it into
the release — `echo "$REVISION" > REVISION` — and read that file. A blank revision breaks nothing
at deploy time and is invisible until someone needs to know what is running.

Check the Heroku side too before calling it a regression — `HEROKU_SLUG_COMMIT` only exists when
the dyno-metadata labs feature is enabled, so on many apps the value was already blank and the
migration changed nothing.

## re-point — a Hatchbox resource supplies the new value, name unchanged

The skill can fill these in itself; no user input needed.

- `DATABASE_URL` (or whatever `app_attachments[].env_var` reports — read it, do not assume).
- `REDIS_URL` / `REDIS_TLS_URL` — from the Hatchbox `redis` role.

## re-signup — same vendor, new account, name unchanged

Add-ons bucketed **byo** in `references/addons.md`. The Heroku-issued credentials die with the
add-on, so the user signs up with the vendor directly and supplies a new value under the same
variable name. List every one and mark it **needs a value from you** — the skill cannot invent
these, and a migration that silently carries a dead SendGrid key across looks fine until the
first password reset email.

## Judgment calls — pick a label AND state why

These are Heroku idioms that are neither obviously portable nor obviously junk. Silently keeping
or silently dropping one is the failure mode. Each gets a normal label **plus a mandatory Note in
MIGRATION.md** saying what happened to it and why.

| Var | Label | Reason to state |
|---|---|---|
| `RAILS_LOG_TO_STDOUT` | keep **if** `config/environments/production.rb` reads it, else drop | Hatchbox runs app processes under systemd and collects stdout. Where the app's config still switches on this var, dropping it sends logs to `log/production.log`, where nothing reads them. Where nothing reads it, it is inert — grep before labelling |
| `RAILS_SERVE_STATIC_FILES` | keep **if** `config/environments/production.rb` reads it, else drop | Caddy reverse-proxies to the app rather than serving `public/` itself, so Rails must keep serving assets. Where the config gates that on this var, dropping it breaks assets; where nothing reads it, it is inert |
| `WEB_CONCURRENCY` | re-point | Do not copy the value. It was sized for a dyno's memory; re-derive it from the Hatchbox server's RAM and say what you set and why |
| `RAILS_MAX_THREADS` | keep | Carry the value, but check it against the database pool size — this is the input to pool sizing, and a mismatch shows up as connection timeouts under load, not at boot |
| `RACK_TIMEOUT_SERVICE_TIMEOUT` | keep **if** `rack-timeout` is in `Gemfile.lock`, else drop | The variable is inert without the gem. Check `local.gems` rather than assuming |
| `LANG` | drop **if** the server's locale is UTF-8, else keep | Run `locale` on the server before dropping it. The risk is **not** the Rails app: requiring `rails` forces `Encoding.default_external`/`default_internal` to UTF-8 (`railties/lib/rails.rb`), so anything loading Rails — `bin/rails runner`, rake tasks, the console — is immune. Exposed instead is any process that runs Ruby *without* loading Rails: a release step or cron entry shelling to plain `ruby`, admin scripts. Those get US-ASCII and raise on the first non-ASCII byte. Because Rails masks it, **you cannot detect this by exercising the app** — probe `Encoding.find("locale")`, which still reports the real locale, not `default_external`, which reports UTF-8 either way |
| `MALLOC_ARENA_MAX` | drop, unless the user removes `LD_PRELOAD` | It tunes glibc's malloc, and a new Hatchbox app runs jemalloc instead (`LD_PRELOAD=libjemalloc.so.2`), which ignores it. Keep it only if they deliberately turn jemalloc off by deleting `LD_PRELOAD` — and then re-check the value against the server's core count, since `2` was picked to cap RSS on a small dyno |

If a config var looks like platform tuning but is not in this table, treat it as a judgment call
too: label it, and write the Note.

## Any value that looks like a filesystem path is re-point, never keep

**Check every value for a path shape before labelling it `keep`.** A Heroku app lives at `/app`.
A Hatchbox app lives at `/home/deploy/<app>/current`, with persistent data under
`/home/deploy/<app>/shared`. A path carried across verbatim points at a directory that does not
exist on the new host — or, worse, one that does and is wrong.

Observed on a real migration: `EXPORT_ARCHIVE_ROOT=/app/tmp/exports` was carried over as `keep`.
The pruning script ran against it, reported "4 entries, 1 eligible for pruning", exited zero, and
the deploy went green — while operating on nothing the app owns. Nothing failed. Nothing logged a
warning. It is only visible if you read the value and notice `/app`.

Flag a value as a path if it starts with `/`, or contains `/app/`, `tmp/`, `log/`, `public/` or
`shared/`. For each one decide **where the equivalent lives on the new host**, not whether the
string still parses:

| Heroku | Hatchbox | Note |
|---|---|---|
| `/app/...` | `/home/deploy/<app>/current/...` | Wiped and recreated on every deploy |
| anything that must survive a deploy | `/home/deploy/<app>/shared/...` | Symlinked into each release |
| `/tmp/...` | `/tmp/...` | Survives app restarts, unlike Heroku's. On Ubuntu 26.04 servers with more RAM it is a RAM-backed tmpfs capped at half the memory, so anything large belongs under `shared/` |

The last row is its own trap in reverse. On Heroku a dyno restart emptied the disk, so code that
leaked files was self-cleaning. On a persistent server the same code fills the disk instead.

## keep — carry across verbatim

Everything else: `SECRET_KEY_BASE`, `RAILS_ENV`, `RAILS_MASTER_KEY`, app-specific settings,
third-party keys the user owns directly (Stripe, OpenAI, and so on).

## Setting values means putting them through the conversation

`hatchbox_create_env_vars` takes `value` inline. There is no file input and no reference
indirection, so every secret you set this way — `SECRET_KEY_BASE`, `RAILS_MASTER_KEY`, SMTP
passwords, API tokens — passes through the transcript of whatever agent session is running the
migration, and is stored wherever that transcript is stored.

Say so before doing it, and let the user choose. For a throwaway or staging app it is usually
fine. For production credentials, offer the alternative: **set the sensitive values by hand in the
Hatchbox dashboard**, and use the API only for the non-secret ones. Either way the ledger of
*names* is unaffected, so the Phase 6 verification still works.

## Collisions and readback

`hatchbox_create_env_vars` returns the created records' `id` and `name`, and rejects a name that
already exists with a 422 — it never renames. Only a database attachment renames on collision
(`DATABASE_URL` → `RED_DATABASE_URL`), so record the name the attach response echoes back rather
than the one you asked for.

`hatchbox_list_env_vars` lists the app's env var **names**. Values can never be read back over the
API.

Because values are unverifiable, a stale or truncated secret stays invisible until runtime. The
Phase 6 smoke test must exercise credential-touching paths — send a real email, write to the
storage bucket — not just check that the homepage returns 200.
