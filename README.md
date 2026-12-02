# hatchbox-mcp

Connect AI assistants to Hatchbox via the hosted Streamable HTTP MCP server at **`https://hatchbox.io/api/mcp`** to inspect and operate your apps, domains, databases, containers, accessories, and servers.

Authenticate in your browser with OAuth 2.1 — no Node.js, no `npx`, and no API token copy-paste. Works with Claude Code, Claude Desktop, Claude.ai, Cursor, Codex, VS Code, Antigravity, and any MCP client that supports Streamable HTTP.

This repository also ships the official Claude Code plugin, which registers `https://hatchbox.io/api/mcp` and bundles the **`migrate-from-heroku`** skill to take a Rails app from Heroku to Hatchbox. See [Migrating from Heroku](#migrating-from-heroku).

## Setup

**Hosted endpoint:** `https://hatchbox.io/api/mcp` (Streamable HTTP with OAuth 2.1 browser sign-in)

### Claude Code (recommended — includes the `migrate-from-heroku` skill)

```
/plugin marketplace add hatchboxio/hatchbox-mcp
/plugin install hatchbox@hatchbox
```

Restart Claude Code, run `/mcp`, select `hatchbox`, and sign in to Hatchbox in your browser.

### Claude Code (MCP server only)

```bash
claude mcp add --transport http hatchbox https://hatchbox.io/api/mcp
```

Then run `/mcp` in Claude Code to complete OAuth sign-in.

### Claude.ai and Claude Desktop

Go to **Settings → Connectors → Add custom connector**, enter `https://hatchbox.io/api/mcp`, and complete the OAuth browser sign-in.

### Cursor

Add to `.cursor/mcp.json` or `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "hatchbox": {
      "url": "https://hatchbox.io/api/mcp"
    }
  }
}
```

### Codex

```bash
codex mcp add hatchbox --url https://hatchbox.io/api/mcp
```

### VS Code

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "hatchbox": {
      "type": "http",
      "url": "https://hatchbox.io/api/mcp"
    }
  }
}
```

### Antigravity and other MCP clients

Add a remote Streamable HTTP MCP server pointing to `https://hatchbox.io/api/mcp` and complete the OAuth 2.1 sign-in prompt in your browser.

### Headless, CI, or non-OAuth clients (Bearer token)

For headless/CI environments or clients that don't support OAuth 2.1 yet, you can authenticate against `https://hatchbox.io/api/mcp` with a Hatchbox API token in the `Authorization` header:

1. Log into Hatchbox, go to https://hatchbox.io/api_tokens → **New API Token**, name it, and copy the revealed token.
2. Pass `Authorization: Bearer <token>` in your client configuration:

   **Claude Code:**
   ```bash
   claude mcp add --transport http hatchbox https://hatchbox.io/api/mcp \
     --header "Authorization: Bearer $HATCHBOX_API_TOKEN"
   ```

   **JSON MCP config:**
   ```json
   {
     "mcpServers": {
       "hatchbox": {
         "type": "http",
         "url": "https://hatchbox.io/api/mcp",
         "headers": {
           "Authorization": "Bearer your-token-here"
         }
       }
     }
   }
   ```

### Migrating from the legacy `npx` package or an older plugin

The `@hatchbox/hatchbox-mcp` npm package is legacy and superseded by the hosted server at `https://hatchbox.io/api/mcp`.

- **Existing Claude Code plugin users:** update to plugin `1.0.0` or newer:
  ```
  /plugin marketplace update hatchbox
  /plugin update hatchbox@hatchbox
  ```
  Restart Claude Code, run `/mcp`, and sign in to Hatchbox in your browser. Once connected, you can remove `HATCHBOX_API_TOKEN` from your shell profile and revoke the old token at https://hatchbox.io/api_tokens if nothing else uses it.
- **Existing `npx @hatchbox/hatchbox-mcp` users:** remove your old stdio server entry (for example `claude mcp remove hatchbox` in Claude Code, or delete the `command: "npx"` block from your client's MCP config) and configure `https://hatchbox.io/api/mcp` using the client instructions above. Once connected via OAuth, you can remove `HATCHBOX_API_TOKEN` from your config or shell profile and revoke the unused token at https://hatchbox.io/api_tokens.

## Migrating from Heroku

The `migrate-from-heroku` skill moves one Rails app from Heroku to Hatchbox in Claude Code. It
plans before it changes anything and waits for your approval, then creates your app, databases,
env vars and cron jobs on Hatchbox, rehearses the deploy and data transfer, and finally cuts over.
Your Heroku app is left intact throughout, so you can always roll back.

### Install and run

1. Install or update Claude Code to the latest version
2. Make sure your Hatchbox account has an active subscription
3. Install the Heroku CLI, run `heroku login`, and confirm with `heroku auth:whoami`
4. Install `jq` (`brew install jq`)
5. In the Hatchbox dashboard, connect GitHub and grant it access to the repo of the Rails app you're migrating
6. In the Hatchbox dashboard, add your SSH public key so you can `ssh deploy@<server-ip>` — the database restore runs from a shell on the server
7. In the Hatchbox dashboard, create a cluster in the region closest to your Heroku app's region
8. In that cluster, create a server with the `web` and `postgresql` roles, plus `redis` if you use Sidekiq or Redis, `worker` for any non-web Procfile entries, and `cron` if you use Heroku Scheduler — wait until it shows active
9. Start Claude Code and run `/plugin marketplace add hatchboxio/hatchbox-mcp`
10. Run `/plugin install hatchbox@hatchbox`
11. Quit and restart Claude Code
12. Run `/mcp`, select `hatchbox`, and complete the browser sign-in to Hatchbox until it shows as connected
13. Ask Claude to call `hatchbox_get_me` and confirm it returns your user
14. `cd` into the Rails app's repo and make sure `git status` is clean
15. Ask Claude to run the `migrate-from-heroku` skill on your Heroku app, giving it the Heroku app name
16. Answer what it stops to ask for: your Heroku Scheduler jobs, approval of the generated `MIGRATION.md`, your app's `<hashid>.hatchboxapp.com` hostname from the dashboard, fresh credentials for any add-ons you're re-signing up for, and the output of the database restore commands you run on the server
17. Stop after Phase 6 unless you have a custom domain you control and are prepared for a real cutover — Phase 7 has not been tested yet
18. Report anything that was wrong, confusing, or needed a workaround at https://github.com/hatchboxio/hatchbox-mcp/issues, noting which phase it happened in

### Updating

1. Run `/plugin marketplace update hatchbox`
2. Run `/plugin update hatchbox@hatchbox`
3. Restart Claude Code

Using a different MCP client? Configure the hosted server directly as described in [Setup](#setup) — the
skill itself is Claude Code only.

## Tools

One tool per operation, each with a `readOnlyHint` or `destructiveHint` annotation, grouped by resource:

| Resource | Read | Write |
|---|---|---|
| Accounts | `hatchbox_list_accounts`, `hatchbox_get_account`, `hatchbox_list_account_apps`, `hatchbox_list_account_clusters`, `hatchbox_list_account_database_clusters`, `hatchbox_list_account_git_providers` | — |
| User | `hatchbox_get_me` | — |
| Apps | `hatchbox_get_app` | `hatchbox_create_app`, `hatchbox_update_app`, `hatchbox_rename_app`, `hatchbox_enable_app_maintenance`, `hatchbox_disable_app_maintenance`, `hatchbox_restart_app`, `hatchbox_deploy_app`, `hatchbox_enable_app_auto_deploy`, `hatchbox_disable_app_auto_deploy` |
| Domains | `hatchbox_list_domains`, `hatchbox_get_domain` | `hatchbox_create_domain`, `hatchbox_update_domain`, `hatchbox_delete_domain` |
| Env vars | — | `hatchbox_create_env_vars`, `hatchbox_update_env_vars`, `hatchbox_delete_env_vars` |
| Processes | `hatchbox_list_processes`, `hatchbox_get_process` | `hatchbox_create_process`, `hatchbox_update_process`, `hatchbox_delete_process`, `hatchbox_enable_process`, `hatchbox_disable_process`, `hatchbox_restart_process` |
| Cron jobs | `hatchbox_list_cron_jobs`, `hatchbox_get_cron_job` | `hatchbox_create_cron_job`, `hatchbox_update_cron_job`, `hatchbox_delete_cron_job` |
| Databases | `hatchbox_list_app_databases`, `hatchbox_get_app_database`, `hatchbox_list_cluster_databases`, `hatchbox_get_cluster_database` | `hatchbox_create_database`, `hatchbox_update_database`, `hatchbox_attach_database`, `hatchbox_detach_database` |
| Clusters | `hatchbox_get_cluster` (embeds servers) | `hatchbox_update_cluster` (maintenance window) |
| Servers | `hatchbox_list_servers`, `hatchbox_get_server` | `hatchbox_provision_server`, `hatchbox_reboot_server` |
| Firewall rules | `hatchbox_list_firewall_rules`, `hatchbox_get_firewall_rule` | `hatchbox_create_firewall_rule`, `hatchbox_delete_firewall_rule` |
| App containers (Dockerfile clusters) | `hatchbox_get_app_container` | `hatchbox_update_app_container` |
| Accessories (Dockerfile clusters) | `hatchbox_list_accessories`, `hatchbox_get_accessory` | `hatchbox_create_accessory`, `hatchbox_update_accessory`, `hatchbox_delete_accessory`, `hatchbox_restart_accessory`, `hatchbox_attach_accessory`, `hatchbox_detach_accessory` |
| Backups | `hatchbox_get_latest_backup`, `hatchbox_get_backup_configuration` | `hatchbox_create_backup`, `hatchbox_test_backup_connection`, `hatchbox_update_backup_configuration`, `hatchbox_disable_backups` |
| Logs | `hatchbox_list_app_logs`, `hatchbox_get_log` | — |

`hatchbox_restart_app`, `hatchbox_deploy_app`, `hatchbox_rename_app`, `hatchbox_create_backup`, `hatchbox_test_backup_connection`, `hatchbox_update_backup_configuration`, `hatchbox_disable_backups`, `hatchbox_provision_server`, `hatchbox_reboot_server`, `hatchbox_create_process`, `hatchbox_update_process`, `hatchbox_delete_process`, `hatchbox_enable_process`, `hatchbox_disable_process`, `hatchbox_create_firewall_rule`, `hatchbox_delete_firewall_rule`, `hatchbox_create_accessory`, `hatchbox_update_accessory`, `hatchbox_delete_accessory`, and `hatchbox_restart_accessory` are asynchronous: they return a log id (as `log_id`, except `hatchbox_delete_process`, `hatchbox_delete_firewall_rule`, and `hatchbox_rename_app`, which return it as `id`) you follow up on with `hatchbox_get_log` until `state` is `completed`/`failed`/`aborted`. `hatchbox_enable_process`/`hatchbox_disable_process` return no log id when the process was already in that state (a no-op).

`hatchbox_enable_app_maintenance`/`hatchbox_disable_app_maintenance` are *not* async in this sense: they return the updated app record immediately (`maintenance: true`/`false`). The Caddy config reload that actually flips the served page happens on the app's servers in the background, with no log id to poll.

`hatchbox_list_app_logs` and `hatchbox_list_firewall_rules` are paginated: they return `{ logs, pagination }` / `{ firewall_rules, pagination }` respectively, where `pagination` carries `current_page`/`total_pages`/`total_count`/`page_limit`. `limit` defaults to and is capped at 100 server-side.

`hatchbox_delete_firewall_rule` fails with a 422 if the rule is one Hatchbox manages itself (SSH, and 80/443 on web servers) — check the `removable` field from `hatchbox_list_firewall_rules`/`hatchbox_get_firewall_rule` before attempting to delete a rule.

On a Dockerfile cluster (the cluster's `deploy_strategy` is `docker`), each process is a container: `hatchbox_create_process`/`hatchbox_update_process` also take `stop_timeout`, `memory_mb` and `cpus`. The API merges them into the process's current settings, so an update can pass just one; `null` removes a memory or CPU limit. The process record shows them under `container`. `hatchbox_update_app_container` changes only the settings it's given, and they apply on the next deploy. The container and accessory tools fail with a 422 on a native cluster.

`hatchbox_update_app` rejects the `name` field entirely (422) — renaming moves the app's directory and rewrites server config, so it's handled separately by `hatchbox_rename_app`, which also 422s if the new name is unchanged, blank, contains characters other than letters/numbers/hyphens/underscores, or is already taken by another app in the same cluster.

`hatchbox_deploy_app` takes `rebuild: true` for an app on a Dockerfile cluster (the cluster's `deploy_strategy` is `docker`): instead of reusing the image already built for the commit, it builds it again with `docker build --no-cache`, so changed build secrets, Dockerfile path or subdirectory, or the generated Dockerfile take effect without a new commit. It takes as long as a first build, and an app on a native cluster gets a 422.

`hatchbox_update_cluster` changes only the cluster's weekly maintenance window: `maintenance_wday` (0 = Sunday), `maintenance_hour` (0-23) and `maintenance_time_zone` (an IANA name such as `America/Chicago` or `Etc/UTC`). A window needs all three, and passing `null` for all three removes it. The cluster's `next_maintenance_window_at` is in UTC; each server's `nightly_upgrade_time` is in the window's zone.

## Legacy npm package & development

The Node.js stdio server in `src/` (`@hatchbox/hatchbox-mcp` on npm) is legacy and superseded by the hosted Streamable HTTP server at `https://hatchbox.io/api/mcp`. It remains in this repository for reference and test coverage of the plugin and skills.

To run tests or work on this repository locally:

```bash
git clone git@github.com:hatchboxio/hatchbox-mcp.git
cd hatchbox-mcp
npm install
npm run dev    # run the legacy stdio server directly from src/ via tsx
npm run build  # compile to build/
npm start      # run the compiled build/index.js
npm test       # run the test suite (plugin manifest, skill checks, and legacy server tests)
```

For local development against `bin/dev`, `HATCHBOX_BASE_URL` is typically `http://app.lvh.me:3000/api/v1`.

## Notes

- Both OAuth 2.1 sessions and API tokens grant full access as the authenticating user, gated by that user's account and subscription status. Treat API tokens like passwords, and revoke OAuth grants or tokens you no longer need in your Hatchbox account settings.
- Every endpoint is subscription-gated (402) except account discovery — a lapsed/never-paid account can't use the API.
