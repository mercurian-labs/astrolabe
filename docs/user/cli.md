# CLI reference (`astrolabe`)

The `astrolabe` command runs and manages Astrolabe servers, background services, remote access, threads, workflows, and diagnostics. Run `astrolabe --help` or `astrolabe <command> --help` for full flags.

See [Install Astrolabe](./install.md#command-line) for installation (`npx @mercurian/astrolabe@latest` or the install scripts).

## Running and connecting

| Command                                | Description                                                                                                                         |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `astrolabe [path]` / `astrolabe start` | Start a foreground server and open the web app (optionally in a project directory).                                                 |
| `astrolabe serve`                      | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                        |
| `astrolabe app [path]`                 | Open a directory as a project/thread in the running desktop app.                                                                    |
| `astrolabe up`                         | Interactive setup for remote access (Remote access and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `astrolabe connect`                    | Manage Remote access (`astrolabe connect`, `status`, `login`, `logout`, `link`, `unlink`).                                          |
| `astrolabe status`                     | Show how other devices can reach this host (`--json`).                                                                              |
| `astrolabe pair`                       | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                       |

## Background service and updates

| Command                                     | Description                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `astrolabe service`                         | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `astrolabe update [version]`                | Update `astrolabe` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                             |
| `astrolabe install` / `astrolabe uninstall` | Install or remove the `astrolabe` launcher and background service (keeps `~/.astrolabe/userdata`).                                                  |

## Threads, projects, and workflows

| Command              | Description                                                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `astrolabe thread`   | Script threads on the host (`start`, `send`, `show`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t3-thread). |
| `astrolabe project`  | Manage projects on the host (e.g. `astrolabe project add <path> --track <folder>`).                                                                                                                           |
| `astrolabe workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                        |

## Environments, auth, themes, and policy

| Command                 | Description                                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `astrolabe environment` | Link or manage peer environments (`astrolabe environment link <addr> --pairing-code <code> --access <mode>`, `--from <file>`).                            |
| `astrolabe auth`        | Manage pairing codes, sessions, and Remote access device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`). |
| `astrolabe theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                       |
| `astrolabe policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                 |

## Diagnostics and maintenance

| Command                   | Description                                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `astrolabe doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`).                                     |
| `astrolabe browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser. |
| `astrolabe trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                           |
