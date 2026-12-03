# CLI reference (`almagist`)

The `almagist` command runs and manages Almagist servers, background services, remote access, threads, workflows, and diagnostics. Run `almagist --help` or `almagist <command> --help` for full flags.

See [Install Almagist](./install.md#command-line) for installation (`npx almagist@latest` or the install scripts).

## Running and connecting

| Command                              | Description                                                                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `almagist [path]` / `almagist start` | Start a foreground server and open the web app (optionally in a project directory).                                                 |
| `almagist serve`                     | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                        |
| `almagist app [path]`                | Open a directory as a project/thread in the running desktop app.                                                                    |
| `almagist up`                        | Interactive setup for remote access (Remote access and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `almagist connect`                   | Manage Remote access (`almagist connect`, `status`, `login`, `logout`, `link`, `unlink`).                                           |
| `almagist status`                    | Show how other devices can reach this host (`--json`).                                                                              |
| `almagist pair`                      | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                       |

## Background service and updates

| Command                                   | Description                                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `almagist service`                        | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `almagist update [version]`               | Update `almagist` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                              |
| `almagist install` / `almagist uninstall` | Install or remove the `almagist` launcher and background service (keeps `~/.almagist/userdata`).                                                    |

## Threads, projects, and workflows

| Command             | Description                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `almagist thread`   | Script threads on the host (`start`, `send`, `show`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t3-thread). |
| `almagist project`  | Manage projects on the host (e.g. `almagist project add <path> --track <folder>`).                                                                                                                            |
| `almagist workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                        |

## Environments, auth, themes, and policy

| Command                | Description                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `almagist environment` | Link or manage peer environments (`almagist environment link <addr> --pairing-code <code> --access <mode>`, `--from <file>`).                             |
| `almagist auth`        | Manage pairing codes, sessions, and Remote access device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`). |
| `almagist theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                       |
| `almagist policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                 |

## Diagnostics and maintenance

| Command                  | Description                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `almagist doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`).                                     |
| `almagist browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser. |
| `almagist trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                           |
