# Phase 5 — repo changes

Branch `hatchbox-migration`. Make the edits, run the test suite, show the diff. **Nothing is
pushed or merged without approval.**

Most Rails 8 apps need very little here. Resist inventing work.

## What usually changes

| Change | When | Why |
|---|---|---|
| Remove `rails_12factor` | Only if present in `Gemfile.lock` | Abandoned since Rails 4 |
| Confirm `config/puma.rb` binds `$PORT` | Always check, rarely change | Hatchbox uses socket activation against the standard binding |
| Confirm `config/database.yml` reads the attachment's env var | Always | If it hardcodes `DATABASE_URL` and the attachment landed as `RED_DATABASE_URL`, it connects to nothing |
| Add a health endpoint | Only if the app has none | Hatchbox finds `/up` by itself after a deploy, and recent Rails apps already serve it |

**Do not lead with `rails_12factor`.** It cannot be installed on a modern Rails app, so on
anything recent the advice is unreachable. The modern equivalents are `RAILS_LOG_TO_STDOUT` and
`RAILS_SERVE_STATIC_FILES`, which are env vars, not gems, and were classified in Phase 2.

## `.hatchbox/cron.yml`

The Scheduler jobs become this committed file, so they are versioned with the app and arrive with
its first deploy:

```yaml
prune_exports:
  schedule: "*/10 * * * *"
  command: ruby bin/prune-exports
nightly_billing:
  schedule: "0 4 * * *"
  command: bin/rails billing:run
  environments: production   # or [production, staging]; left out, every environment
```

Each deploy syncs the file into the app's cron jobs by name.

Carry the command **verbatim**. A Scheduler entry is arbitrary shell, and rewriting one into an
assumed `rails <task>` shape breaks it. Translate only the *schedule*: "every 10 minutes" becomes
`*/10 * * * *`, "hourly" `0 * * * *`, "daily at 04:00 UTC" `0 4 * * *`.

**The jobs start running with the Phase 6 rehearsal deploy**, against restored production data
while Heroku is still live — a nightly billing or mail job would run twice. Before that deploy,
ask the user to switch off "Run cron jobs on this app" on the app's Cron Jobs page in the
dashboard (there is no API call for it), and to switch it back on at cutover, after the Heroku
Scheduler jobs are deleted. Say which you did in `MIGRATION.md`.

## Filesystem writers

Heroku's ephemeral disk hides these; a persistent server does not, and the failure inverts. Code
that wrote to `public/system` or `tmp/` and silently lost the files now silently *keeps* them,
filling the disk. Phase 2 flagged any it found as a blocker; if one is being migrated
deliberately, note where the data now accumulates.

## Running the suite

Run the app's own test command, not a guessed one — read it from `bin/ci`, `Rakefile` or the
README. Report failures verbatim. **A red suite stops the phase.** A migration is the worst
possible time to be unsure whether the app worked before you touched it.
