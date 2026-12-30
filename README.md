<div align="center">

<img src="docs/logo.png" alt="Cyberdog" width="128" height="128">

# Cyberdog

**Your SSH servers, one window: files, terminal and server tools side by side.**

<a href="https://pickywawa.github.io/cyberdog/assets/demo-mobile.mp4">
  <picture>
    <source media="(max-width: 900px)" srcset="docs/demo-mobile.gif">
    <img src="docs/demo.gif" alt="Cyberdog in Nebula with split terminals, file explorers and a comparison across servers." width="100%">
  </picture>
</a>

[Watch the full demo (1 min 16 s, 957 KB)](https://pickywawa.github.io/cyberdog/assets/demo-mobile.mp4) · [Full resolution](https://pickywawa.github.io/cyberdog/assets/demo.mp4)

[![CI](https://github.com/pickywawa/cyberdog/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pickywawa/cyberdog/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/pickywawa/cyberdog)](https://github.com/pickywawa/cyberdog/releases/latest)
![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-5b6cff)
[![License](https://img.shields.io/badge/license-MIT-2fbf71)](LICENSE)

[**Download**](https://github.com/pickywawa/cyberdog/releases/latest) · [Website](https://pickywawa.github.io/cyberdog/) · [Cyberduck alternative](https://pickywawa.github.io/cyberdog/cyberduck-alternative.html) · [FileZilla alternative](https://pickywawa.github.io/cyberdog/filezilla-alternative.html) · [WinSCP alternative](https://pickywawa.github.io/cyberdog/winscp-alternative.html) · [Termius alternative](https://pickywawa.github.io/cyberdog/termius-alternative.html)

**English** · [Français](README.fr.md)

</div>

Cyberdog is a free, open-source desktop client for macOS, Windows and Linux, an alternative to Cyberduck, WinSCP and Termius. It puts an SFTP explorer, a terminal, a server-health dashboard and one-click scripts in the same window, and also speaks FTP, S3, Azure, WebDAV and cloud drives.

[Protocols](#supported-protocols) · [Import](#coming-from-cyberduck-winscp-filezilla-or-termius) · [Explorer](#file-explorer) · [Servers](#your-servers) · [Editor](#built-in-editor) · [Terminal](#terminal-right-where-you-work) · [Quick actions](#quick-actions) · [Server tools](#server-tools) · [Settings](#settings) · [Teams](#teams-sharing-and-secret-vaults) · [Bastions](#bastions-jump-hosts) · [Install](#install) · [Security](#security--privacy) · [How it is built](#how-cyberdog-is-built) · [Release notes](#release-notes)

## Why Cyberdog?

- **A real file explorer.** Browse any server like a local folder: sortable columns, clickable path, drag & drop, copy / cut / paste between servers, a transfer queue that asks what to do with existing files, instant remote search, name filter, split view, properties, archives created and extracted on the server, and keyboard shortcuts for everything.
- **Built-in editor.** Double-click a file to edit it in the editor of VS Code, with syntax colours, tabs and split view. Encodings and line endings are kept as they are.
- **Terminal included.** One click opens an SSH terminal under the explorer, already in the folder you are browsing, or let it open on its own when the server opens.
- **Server health at a glance.** Online/offline, CPU, RAM, load, disks with alerts, uptime and SSH latency.
- **Folder synchronization.** Keep a local folder in sync with the server: compare with a preview of added, modified and deleted files, or let every save go up on its own.
- **Services, logs, Docker, Kubernetes and databases.** Start/stop/restart `systemctl` services, read and run cron jobs and systemd timers, follow `journalctl` / Nginx / app logs live, manage Docker containers, browse Kubernetes with the server's `kubectl`, and open the server's databases (PostgreSQL, MySQL / MariaDB, Redis). Test and reload nginx, Apache or sshd configs right from the editor.
- **Quick actions.** Save bash scripts once, run them on one server or on all open servers. Actions can ask questions (lists, text, buttons), download files and drive Cyberdog, and run on their own when a server or a terminal opens.
- **Many protocols.** SFTP, FTP/FTPS, S3 and compatibles (AWS, Google Cloud Storage, Backblaze B2, Wasabi…), Azure Blob and Files, WebDAV, SMB, Dropbox, OneDrive and Google Drive, all in the same explorer.
- **Bastions.** Reach private servers through a reusable bastion, with a route test and fingerprint checks.
- **Free teams.** Share servers, scripts and paths with roles, invitation links and history. The account is optional.
- **Secret vaults.** 1Password, Bitwarden, HashiCorp Vault, AWS Secrets Manager, Azure Key Vault and five more: credentials are read at connection time.
- **Share your setup.** Export groups, servers, actions and paths to ZIP. Import from Cyberduck, FileZilla, WinSCP, Transmit, WebSSH, MobaXterm, SecureCRT, PuTTY, Tabby, rclone and your SSH config, passwords included when the client allows it.
- **11 themes and 14 languages**, and tabs for as many servers as you like.

## Supported protocols

Every protocol opens in the same explorer, with the same tabs, split view, search, drag & drop and transfer manager. Terminal, health, services, logs and Docker are for SSH servers.

| Protocol | What you get |
|---|---|
| **SFTP / SSH** | Explorer, terminal, health dashboard, services, logs, Docker, processes, SSL certificates and SSH keys. Password, key or SSH agent, and jump hosts through a bastion (see below). |
| **FTP / FTPS** | Explicit or implicit TLS, option to accept self-signed certificates, streamed uploads, Unix permissions (`SITE CHMOD`), up to three parallel control connections. |
| **S3 and compatible** | AWS (profiles from `~/.aws`, IAM Identity Center, role assumption), Google Cloud Storage, Backblaze B2, Wasabi, DigitalOcean Spaces, Scaleway or any custom endpoint. Session tokens, multipart uploads above 64 MB, virtual-hosted addressing and **shared links** (presigned URLs, up to 7 days). |
| **Azure Blob Storage** | Account key, SAS token or Microsoft Entra ID (service principal, device code, Azure CLI), plus read-only SAS **shared links**. |
| **Azure Files** | File shares of an Azure storage account. |
| **WebDAV** | Basic, Digest and Bearer-token authentication, automatic scheme detection, option to accept untrusted certificates. |
| **SMB / Windows shares** | Through the system's own SMB client (`mount_smbfs` on macOS, UNC paths on Windows). |
| **Dropbox, OneDrive, Google Drive** | OAuth sign-in in your browser. Enter the client ID of your own application, or use the one bundled by the maintainers. |

FTP, S3, Azure, WebDAV and the cloud drives can go through an **HTTP (CONNECT) or SOCKS5 proxy**, with optional credentials. Interrupted transfers can be **resumed**, files can be copied **from one server to another** without staging them on disk, and an optional **local pane** opens this computer's files beside the server.

<img src="docs/screenshots/protocols.png" alt="Adding an S3 server: provider, endpoint, region, bucket and credentials" width="100%">
<img src="docs/screenshots/protocols-list.png" alt="Server list mixing SSH, S3, WebDAV, FTPS, Azure and Google Drive" width="100%">

## Coming from Cyberduck, WinSCP, FileZilla or Termius?

Bring your servers along in a few clicks, and find your habits under another name:

| You used | In Cyberdog |
|---|---|
| Cyberduck bookmarks, *Edit with* | The server list with groups and favorites, the [built-in editor](#built-in-editor), or *Edit with…* that uploads every save |
| WinSCP's two panels, *Keep remote directory up to date* | Split view and the local pane, [folder synchronization](#folder-synchronization) |
| FileZilla's site manager and transfer queue | Groups, and a [transfer queue](#transfer-manager-and-remote-navigation) that asks what to do with existing files and resumes |
| Termius hosts, snippets and jump hosts | Servers, [quick actions](#quick-actions) on one or all open servers, [bastions](#bastions-jump-hosts) |

The comparisons say where the others are better too: [Cyberdog vs Cyberduck](https://pickywawa.github.io/cyberdog/cyberduck-alternative.html) · [Cyberdog vs FileZilla](https://pickywawa.github.io/cyberdog/filezilla-alternative.html) · [Cyberdog vs WinSCP](https://pickywawa.github.io/cyberdog/winscp-alternative.html) · [Cyberdog vs Termius](https://pickywawa.github.io/cyberdog/termius-alternative.html).

### Import from other clients

Cyberdog looks for the clients installed on this computer: **Cyberduck**, **FileZilla**, **WinSCP**, **Transmit**, **WebSSH**, **MobaXterm**, **SecureCRT**, **PuTTY**, **Tabby**, **rclone** and your **SSH config** (the one VS Code Remote-SSH reads). The home page shows a card for each one with the number of servers still to import (highlighted until they are all in), and the import menu lists them too. Any of them can also be read from a file (*Import → From a file*), for example a WinSCP INI from [Tools → Export/Backup configuration](https://winscp.net/eng/docs/config).

<img src="docs/screenshots/home.png" alt="Home page: import cards for Cyberduck, FileZilla, rclone and the SSH config, with the number of servers waiting" width="100%">

Before anything is written, a **summary** lists the new servers (ticked) and the ones already imported (unticked: tick them to update them instead of creating a copy). Groups and folders follow, and SFTP, FTP/FTPS, S3, WebDAV, Azure and cloud drives are recognized.

<img src="docs/screenshots/import.png" alt="FileZilla import summary: five servers ticked, with their group and recovered passwords" width="100%">

| Client | Auto import | Passwords |
|---|---|---|
| Cyberduck | Yes | No: they are in the macOS keychain |
| FileZilla | Yes | Yes, except with a master password |
| WebSSH | Yes | Yes |
| VS Code / `~/.ssh/config` | Yes | This file has none |
| Transmit | Yes | No: they are in the keychain |
| WinSCP | Yes (Windows) | Yes, except with a master password |
| rclone | Yes | Yes, even from an encrypted config (its password is asked) |
| SecureCRT | Yes | Yes (passphrase asked if needed) |
| MobaXterm | Yes (Windows) | Yes, with its master password |
| PuTTY | Yes, and `.reg` files | PuTTY does not save any |
| Tabby | Yes | No: they are in its own vault |
| Termius, Commander One | No | Termius encrypts its hosts with no export; Commander One's storage is unknown |

Imported passwords are encrypted with the system keychain, like the ones you type. The summary says why a server comes without its password.

## File explorer

Folders first, colored icons by file type, resizable columns, multi-selection (⌘/Ctrl-click, Shift-click), and a right-click menu with *Download as…, Copy, Cut, Paste, Duplicate, Move to…, Copy name, Copy full path, Copy URL, Edit with…, Compress, Extract, Rename, Delete, Properties, New folder, New file*.

<img src="docs/screenshots/explorer.png" alt="File explorer" width="100%">

**Clickable path**: click a folder of the path to go there; click the current folder (or ⌘/Ctrl-L) to type a path. **Rename** by clicking the name of the selected file again (the name is selected without its extension), with F2 or from the right-click menu.

**Copy, cut and paste** (⌘C / ⌘X / ⌘V, Ctrl on Windows and Linux) between folders, panes and servers; ⌘D duplicates, *Move to…* asks for a destination. Drag onto a folder to move, or from one pane to another to copy directly between two servers.

**Name filter**: a discreet filter (`*.log, node_modules`) hides what you don't need, hidden files included. **Properties** (⌘I) gives the size of a folder.

**Saved paths**: the 🔖 button inside the path bar drops down your favorite folders (per server or for all servers) — click one to jump there. Manage them from the 🔖 button of the right-hand toolbar.

**Search the server** (🔍 or ⌘/Ctrl-F): type a few letters, get live suggestions — in the current folder or on the whole server — and jump straight to the file's parent folder with the file selected.

<img src="docs/screenshots/search.png" alt="Remote search with autocomplete" width="100%">

**Extract archives in place**: right-click a `.zip`, `.tar.gz`, `.tgz`, `.tar.bz2`, `.tar.xz`, `.7z`, `.rar`, `.gz`… and choose *Extract here* or *Extract to "name/"* — it runs on the server, nothing is downloaded. **Create archives** the same way: select one or more items, then *Compress → .tar.gz* or *.zip* (SSH servers). The archive is created next to the selection and never overwrites an existing file.

**Split view**: the ⧉ button in the explorer toolbar splits it into **two independent explorers** (own path, history, selection, sort and search) to compare folders or work in two places at once. Drag files from one side to the other to copy them, even across folders. Click ⧉ again to merge.

<img src="docs/screenshots/split.png" alt="Split view with two explorers" width="100%">

**Drag & drop** files from your desktop to upload them (folders included), or drag files from Cyberdog to your desktop to download them.

**Open in Finder / File Explorer**: when this computer's file manager can mount the server itself, a right-click on the server or on a folder hands it over, and every application can then open its files. It covers SMB and WebDAV on macOS and Windows, and also SFTP and FTP on Linux (GNOME, KDE). The system asks for the password and can keep it in its keychain. Servers reached through a bastion or a proxy, or using a bearer token or an untrusted certificate, are not offered. Windows' WebDAV client limits files to 50 MB unless its `FileSizeLimitInBytes` setting is raised. Not in the Mac App Store edition.

**Everything is resizable**: drag the edge of the server list, of the right-hand panel, of the terminal or between the two explorers. Sizes are remembered.

### Transfer manager and remote navigation

The explorer footer shows the current upload or download. Click it to open the **transfer queue**: up to 10 transfers at the same time (*Settings → General*), pause and resume, priorities, reorder, retry failed transfers, and *Queue / Failed / Done* tabs with progress, speed, remaining time, start and end times and duration. Downloads can be added to the queue without starting. Folder transfers include nested files, and interrupted transfers can be **resumed**.

When a file **already exists** at the destination, Cyberdog asks: overwrite, overwrite if newer, overwrite if the size differs, resume, keep both or skip, with *do the same for the next files*.

Finished downloads, in the queue and in the *Downloaded* notification, have a **Show in Finder / Explorer** button that reveals the file on your computer.

The path field supports `~` and `~/…` for the connected user’s home directory. Entering a file path opens its parent folder and selects that file. Saved paths are available immediately after startup, including in the path dropdown.

### Folder synchronization

Pair a folder on your computer with a folder on the server, the way WinSCP's *Keep remote directory up to date* does. Right-click in the explorer (the background or a folder) > **Synchronize with a local folder…**, choose the local folder, then:

- **Compare and synchronize**: Cyberdog lists both sides and shows what would change — **added**, **modified**, **deleted** and **conflicts** (a file changed on the server since the last sync, or newer there) — with a checkbox per file and per group. Only what you tick is sent.
- **Keep the server up to date**: after that first review, every file you save, create or delete locally is sent on its own, a few hundred milliseconds later, through the transfer queue (pause, resume, retry). Watching starts again when you open the server, and after the computer wakes up.

Deleting on the server is off by default. A file only on the server that was never synchronized is never deleted unless you tick it, deletions found after a restart wait for your review, and a large batch of deletions (an emptied or unmounted folder) is never applied on its own. `.git`, `node_modules`, `.DS_Store`, `*.swp`… are excluded by default; the list is yours to edit. On SFTP the local date is kept on the server, so the next comparison sees untouched files as identical.

The **Sync** button of the right bar lists the synchronized folders of the server with their state (watching, sending, last sync, deletions waiting) and Compare, Watch / Pause, Edit and Delete. A badge in the path bar shows that the folder you browse is synchronized. With the **local pane** open next to the server, a button compares the two folders shown.

Synchronization goes from your computer to the server; it works with every protocol (SFTP, FTP, S3, Azure, WebDAV…).

### Permissions and ownership

Right-click a file or folder and choose **Permissions…** to see the current owner and select another account from the server. The octal mode (`0644`, `0755`…) stays synchronized with **Read / Write / Execute** checkboxes for owner, group and others. Special `setuid`, `setgid` and `sticky` bits are available too.

The file group is preserved. Changes use your SSH account’s permissions; denied ownership changes and partially applied changes are reported.

### Keyboard shortcuts

| | macOS | Windows / Linux |
|---|---|---|
| Refresh | ⌘R or F5 | Ctrl+R or F5 |
| Move / extend the selection | ↑ ↓, ⇧↑ ⇧↓ | ↑ ↓, Shift+↑ Shift+↓ |
| Open, parent folder, back | Enter, ⌘↑, ⌘[ | Enter, Ctrl+↑, Ctrl+[ |
| Select all, rename, delete | ⌘A, F2, ⌘⌫ | Ctrl+A, F2, Delete |
| Copy, cut, paste, duplicate | ⌘C, ⌘X, ⌘V, ⌘D | Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D |
| New folder, new file | ⇧⌘N, ⌥⌘N | Ctrl+Shift+N, Ctrl+Alt+N |
| Edit the path, copy the path, properties | ⌘L, ⇧⌘C, ⌘I | Ctrl+L, Ctrl+Shift+C, Ctrl+I |
| Search the server | ⌘F | Ctrl+F |
| Tabs | ⌘1…9, Ctrl+Tab, ⌘W | Ctrl+1…9, Ctrl+Tab, Ctrl+W |
| Toggle the terminal | Ctrl+` | Ctrl+` |
| Copy, paste in the terminal | ⌘C, ⌘V | Ctrl+Shift+C, Ctrl+Shift+V |
| All shortcuts | ⌘/ | Ctrl+/ |

Tab moves from one pane to the other, and typing the start of a name selects it. Inside the terminal, Ctrl keys stay with the shell.

## Your servers

Click a server (or press Enter on a focused server) to open it. An animated Cyberdog and opening status appear in the central workspace while connecting.

Add servers with a name, host, login and password (or rely on your SSH agent / key). Drag them to reorder, sort A→Z, and **import your servers from the clients you already use** in one click. The welcome page walks you through the options.

The server editor has one page per topic: **Connection** (type, host, login, password or key), **Behavior**, **Bastion** and **Options**. A summary on the right sums up the server, and **Test the connection** checks it before you save, with each step shown.

<img src="docs/screenshots/server-editor.png" alt="Server editor, Behavior page: open the terminal automatically and run Disk report at connection, with the summary and the Test the connection button" width="100%">

Keep a long list tidy: **groups** (collapsible, remembered between launches), **favorites** (★ on a server or a whole group: they float to the top under a *Favorites* separator), a **live search** box (🔍) that filters servers and groups as you type, and **Duplicate** in the right-click menu to create a new server pre-filled from an existing one. Drag a server onto a group to move it.

<img src="docs/screenshots/groups.png" alt="Server list organized into groups and favorites" width="100%">

Right-click a server and choose **Duplicate** to open a prefilled form without creating a connection or copying its identity.

<img src="docs/screenshots/server-menu.png" alt="Server context menu with the Duplicate action" width="100%">

## Built-in editor

Double-click a file (or press Enter) to open it in an editor inside Cyberdog, the one of VS Code (Monaco): syntax colours for about 80 languages, search and replace, multiple cursors and VS Code shortcuts. Several files open in tabs, side by side if you like, with minimap and line-wrap buttons. ⌘S / Ctrl+S saves to the server, ⌘W / Ctrl+W closes.

<img src="docs/screenshots/editor.png" alt="Built-in editor: server.js open next to the file explorer, with tabs for docker-compose.yml and nginx.conf" width="100%">

<img src="docs/screenshots/editor-split.png" alt="Built-in editor split side by side: server.js and nginx.conf" width="100%">

Files keep their encoding (UTF-8 with or without BOM, UTF-16, Windows-1252) and their line endings. A file changed on the server in the meantime is never overwritten without asking. Binary files and files over 10 MB open in your usual application instead.

**Test and reload, from the editor**: for a configuration file Cyberdog knows — nginx, Apache, `sshd_config`, HAProxy, Caddy, systemd units, Docker Compose and sudoers — a bar under the tabs shows the service and its state, with **Test** (`nginx -t`, `apachectl configtest`, `sshd -t`, `haproxy -c`, `caddy validate`, `systemd-analyze verify`, `docker compose config`, `visudo -c`), **Reload**, **Restart** and **Save and apply**: save, test, then reload only if the test passes. Errors are underlined on their line, a click jumps there, and **Restore previous version** puts back what was on the server before your last save. `sudo` is used as for services; `sshd` is only reloaded, never restarted, so open sessions stay up.

**Edit with…** downloads the file, opens it in VS Code, Cursor, Sublime Text, Notepad++, TextEdit… (whatever is installed) and **uploads it back every time you save**.

<img src="docs/screenshots/menu.png" alt="Context menu with Edit with submenu" width="100%">

## Terminal, right where you work

The terminal opens under the explorer, starts in the current folder and stays open while you switch panels. Drag the splitter to resize it.

**Copy and paste** with the keys or the right-click menu. In *Settings › Terminal*, a right-click can instead copy the selection, or paste when nothing is selected, right away. In a program that follows the mouse (tmux, vim…), hold Shift while right-clicking.

**When a server opens**, Cyberdog can do the routine for you: **open the terminal automatically**, run a quick action **at connection** (its result appears in the Quick actions view) and type an action's script **into each new terminal**, e.g. to `cd` into a folder or load an environment. Set it for every server in *Settings → Servers*, or for one server in the **Behavior** page of its editor.

## Quick actions

Save your everyday bash snippets (restart a stack, clean logs, disk report…) next to your servers. Run one on the current server, or on **every open server at once**, and read each output right in the panel. Export your actions to a zip and share them with your team.

<img src="docs/screenshots/actions.png" alt="Quick actions" width="100%">

**Cyberdog commands.** A line printed by an action drives the app once the script has run: `cyberdog:download /path` downloads a file to this computer, `cyberdog:open /path` opens a file in the editor or a folder in the explorer, `cyberdog:terminal [/path]` opens the terminal, `cyberdog:refresh` refreshes the explorer, `cyberdog:notify text` shows a message, `cyberdog:url https://…` opens a link.

**Actions that ask.** Print a form and stop; Cyberdog shows it, then runs the script again with each answer in its variable:

```bash
if [ -z "$FILE" ]; then
  echo "cyberdog:title Download a log"
  echo "cyberdog:select FILE|Application"
  echo "cyberdog:option FILE|/app/log/wildfly-ideophm/debug.log|ideophm"
  echo "cyberdog:option FILE|/app/log/wildfly-ideolink/debug.log|ideolink"
  exit 0
fi
echo "cyberdog:download $FILE"
```

`cyberdog:input VAR|Label|default` asks for text and `cyberdog:buttons VAR|Question|Yes=yes|No=no` shows buttons. Actions can be made for a single server, and a right-click on a server lists its actions to run them directly. An action can also run on its own when a server or a terminal opens (see [Terminal](#terminal-right-where-you-work)).

## Server tools

Everything below lives in the right-hand bar of an SSH server, beside the explorer, and works through a bastion too.

### Server health dashboard

Click the 📈 button in the right-hand toolbar (the terminal, health, services, logs, Docker and quick-action buttons all live there). Every 10 seconds you get:

- **Online / offline** status and the time of the last check
- **CPU, memory, swap and system load**
- **Disk space per volume** with warnings at 80 % and critical alerts at 90 %
- **Uptime, SSH latency and connection time**, plus a history of recent checks

<img src="docs/screenshots/dashboard.png" alt="Server health dashboard" width="100%">

### Process Explorer

The right-hand **Process Explorer** shows Linux processes over SSH without an agent. It refreshes every 5 seconds, with search and grouping by program, parent tree, user, systemd service or container. CPU/memory trends use observed samples for up to 5 minutes, flagging CPU spikes, memory growth, zombies and uninterruptible I/O waits.

On-demand details show listening ports, working directory and command. Local rules provide a guided diagnosis. The context menu opens logs or an SSH terminal and offers **SIGTERM / SIGKILL**, with confirmation. Available details depend on permissions; Linux `/proc` and `procps` are required, `ss` supplies ports and the systemd journal supplies logs.

Right-hand panels resize down to a minimum of **290 px**, with their width remembered between launches.

### Services

The ⚙️ button lists your `systemctl` services with their state, a search box and filters (running / failed / stopped). Start a stopped service, restart or stop a running one — `sudo` is handled for you when you are not root — or jump to its logs in one click.

<img src="docs/screenshots/services.png" alt="systemd services" width="100%">

### Scheduled tasks

The 🕒 button gathers your **crontab**, the system crontabs (`/etc/crontab`, `/etc/cron.d`, `/etc/cron.daily`…) and the **systemd timers**, sorted by next run, failed timers first. Each schedule is written in plain words (*Monday to Friday at 09:00*) with its next runs in the server's time. Add, edit, disable or delete tasks of your crontab with a live preview of the schedule and presets; **Run now** any task (as cron would: from your home folder, with the crontab's variables) and see its output; start, enable or disable a timer and follow its service's journal. System crontabs are read-only.

### Live logs

The 📜 button follows your logs in real time: the **system journal** (`journalctl -f`), a **single unit**, **Nginx** error/access logs, `syslog`, `auth.log` or **any file**. Filter by text and by level, see errors and warnings **highlighted** (with counters), pause by scrolling, and keep **favorite searches** one click away.

<img src="docs/screenshots/logs.png" alt="Live system logs with highlighted errors" width="100%">

### Docker and Kubernetes

The 📦 button lists your containers with live **CPU / RAM usage**, lets you **start, stop and restart** them, **tail their logs live** and **inspect** containers and images (ports, mounts, env, layers…). Ideal when your servers host containerized apps.

<img src="docs/screenshots/docker.png" alt="Docker containers" width="100%">
<img src="docs/screenshots/docker-logs.png" alt="Live container logs" width="100%">

**Kubernetes**, in its own panel (right below Docker in the bar): browse the cluster with the server's own `kubectl` (or `k3s kubectl`, `microk8s kubectl`), over SSH, nothing to install. Pick the context and namespace, then **pods** (status as in `kubectl get`: *CrashLoopBackOff*, *Init:1/2*, restarts and the last termination reason, CPU/RAM when metrics-server is there), **workloads** (deployments, statefulsets, daemonsets with their ready replicas), **services**, **ingresses**, **nodes** and **events**. Click a pod for its live logs (container by container), open a **shell** in it in the terminal below, **describe** or read the **YAML** of any object, delete a pod so that it is recreated, **restart** (rolling) or **scale** a workload. A kubeconfig only root can read (k3s, microk8s) switches to `sudo` by itself, as for Docker.

### Databases

The database button of the right bar: PostgreSQL, MySQL / MariaDB and Redis are found on their own, installed as services or running in Docker containers, and opened with the server's own clients (`psql`, `mysql`, `redis-cli`) over SSH: no port to open, nothing to install. Most of the time no password is needed: `sudo -u postgres` (peer authentication), MariaDB's root through its socket, the user and password a container was started with. A login can also be typed per database (kept encrypted). Each database shows an **overview** (version, uptime, connections, size, cache hits), a **read-only data browser** (databases, tables with their size and rows, 100 rows per page, structure and indexes; Redis keys with their type, TTL and value), an **SQL editor** (read only by default, enforced by the server too; writing is asked for and confirmed), the **sessions** with their running query (cancel it, end the session), **users and rights**, the server's **log**, and **backups** (`pg_dump`, `mysqldump`, Redis RDB, gzipped into `~/cyberdog-backups` on the server, then downloaded in one click).

### SSL certificates and SSH keys

The far-right navigation can be **expanded or collapsed** to show view titles; its state is remembered.

**SSL certificates** scans PEM/DER certificates over SSH in the Let’s Encrypt, nginx, Apache and `/etc/pki/tls/certs` directories, or an absolute directory you choose. The server needs OpenSSL. The view shows domains, issuer, file locations, SHA-256 fingerprint and validity dates. Duplicate certificates are grouped by fingerprint. A limited scan is flagged so you can select a more specific directory.

Expiry alerts can be set to **7, 14, 30, 60 or 90 days**, with separate states for expired and not-yet-valid certificates. Scans repeat every minute while the view is open; the latest scan’s alerts also appear in the health dashboard. No monitoring runs when the app is closed. **Use sudo** accesses protected directories according to the connected account’s privileges.

**Renew with Certbot** is available for certificates managed under `/etc/letsencrypt/live` when Certbot is installed. It reuses existing configuration and hooks, without forcing early renewal. Command output is shown and certificate dates are refreshed afterwards. See the [Certbot documentation](https://eff-certbot.readthedocs.io/en/stable/using.html#renewing-certificates).

**SSH key manager** generates local **Ed25519** or **RSA 4096** keys, with an optional passphrase, in `~/.ssh/cyberdog`. Import an existing `.pub` file, display or copy the public key and SHA-256 fingerprint, or reveal the local file. Private keys are never sent to the server.

**Install on this server** appends the public key to the connected account’s `~/.ssh/authorized_keys`, preserving existing keys and avoiding duplicates. **Use for this server** selects the local private key for future connections without interrupting the current connection. Required passphrases are requested and kept only in memory until the app closes.

The SSH key manager also lists public keys authorized on the current server from `~/.ssh/authorized_keys`, with their SHA-256 fingerprints. These are shown separately from locally managed keys. Reading requires permission on the remote file; private keys are never read from the server.

### A right bar of your own

The ⚙️ button at the bottom of the right bar switches it to **configuration mode**: drag the views to put them in your order (the others slide out of the way), click one to hide or show it, **Reset** to go back to the default order. The layout is the same for every server and is kept between launches.

## Settings

The **Settings** button beside the language selector — or **Cyberdog → Settings…** on macOS — groups language, theme, default editor and update preferences, one page per topic (General, Servers, Quick actions, Explorer, Transfers, Editor…). You can also select an external configuration folder to share servers, groups, quick actions, saved paths and favorite searches while keeping personal preferences local to each computer.

Window size, position and maximized state are restored at the next launch. If a monitor is disconnected, the window returns to an available screen.

An optional **Reopen connections at startup** checkbox restores the server tabs and terminals left open when quitting. It is disabled by default. It stores only server references and whether a terminal was open; terminal commands are never replayed.

Double-clicking a file opens it in the built-in editor. Binary files and files over 10 MB open in the external editor chosen in *Settings → Editor*, which uploads every saved change back to the server. *Settings → General* also sets how many transfers run at the same time (up to 10).

### Themes & languages

System, Light, Lavender, Sand, Mint, Dark, Nebula, Midnight, Dracula, Forest and Sunset — the terminal and the editor follow. The interface is available in **14 languages**: English, Français, Deutsch, Italiano, Español, Português, 中文, العربية (right-to-left), हिन्दी, Русский, 日本語, 한국어, Türkçe and Bahasa Indonesia.

<table>
  <tr>
    <td><img src="docs/screenshots/theme-dracula.png" alt="Dracula theme"></td>
    <td><img src="docs/screenshots/theme-forest.png" alt="Forest theme"></td>
    <td><img src="docs/screenshots/theme-sunset.png" alt="Sunset theme"></td>
  </tr>
</table>

### Export and import configuration

**Export configuration** opens a category selector: groups (when present), servers, quick actions and saved paths. All categories start checked and collapsed. Expand them to select individual items, or use each category checkbox to select or clear all of its items.

The ZIP contains a `manifest.json` and `groups/`, `servers/`, `actions/` and `paths/` folders, with one JSON file per selected item. Server passwords, host fingerprints and private key files are excluded. Action scripts are exported as written.

**Import → Configuration ZIP** restores these categories together and also accepts legacy server or action ZIPs. Imports merge without overwriting existing connection credentials. Saved paths are mapped to matching servers even when their internal IDs differ. A server-specific path exported without its server requires that server to already exist at the destination; unmatched paths are skipped and counted in the result.

Saved paths live in the version-independent user data directory. Writes are atomic, with a `paths.json.bak` copy for recovery if the primary file becomes unreadable. An unavailable external configuration directory retains its saved location and shows a message instead of silently switching directories.

## Teams, sharing and secret vaults

Cyberdog works without an account. A free, optional account adds teams:

- **Sign in** from *Settings → Sign in* with your e-mail address; a code sent by e-mail verifies it. You can delete your account from the same page.
- **Personal space and teams**, with roles (owner, administrator, member) and read-only or edit rights per member on the shared configuration.
- **Invitation links**, valid 7 days, for one or several uses, revocable.
- **Shared servers, groups, quick actions and saved paths**, in *Local*, *My workspace* or a team you can edit.
- **Server history:** who changed what and when, and restore a previous version.
- SSH passwords and keys stay on your computer unless you choose to sync them for a shared server, in which case they are encrypted server-side.

<img src="docs/screenshots/teams.png" alt="Settings: team members with roles and permissions on the shared configuration" width="100%">

### Shared assets and server history

Groups, quick actions and saved paths support **Local**, **My workspace** and writable **team** locations. Groups stay within their workspace; personal paths/actions can be used on your servers, while team paths/actions apply to that team's servers. Shared scripts require full preview and are revalidated before execution. Do not embed credentials in shared scripts.

Member read/write permissions cover shared configuration and server restoration. Catalogs load at startup and after your own changes; other members' changes are available on the next launch.

Open server history from a shared server's context menu or the personal/team panel in Settings → Sign in, including deleted servers. Revisions record the signed-in account, email, time and configuration. Restoring creates another revision and requires write permission. Snapshots include only name, host, port, SSH username and group, never SSH credentials. Local configurations have no cloud history. Attribution identifies the account that made the change.

### Secret vault integrations

<img src="docs/screenshots/vaults.png" alt="Choosing a secret vault: 1Password, Bitwarden, HashiCorp Vault, AWS, Azure, TeamPass and more" width="100%">

**Settings → Secret vaults** adds **1Password**, **Bitwarden/Vaultwarden**, **HashiCorp Vault KV v2**, **AWS Secrets Manager**, **Azure Key Vault**, **TeamPass 3.2**, **Keeper Secrets Manager/PAM**, **ManageEngine Password Manager Pro Enterprise**, **Devolutions Server** and **Windows Remote Desktop Manager** entries to dedicated sections in the server list. Connectors and shortcuts stay local, excluded from exports and Supabase. Passwords and SSH keys are read on connection; locking a vault closes its connections.

See the [setup guide and provider comparison](./docs/secret-vaults.md) for CLI prerequisites, sessions, Vault policies and custom field mapping.

## Bastions (jump hosts)
Reach servers that are only visible from a bastion, without opening a terminal on the bastion first. In the **Bastion** section of a server's editor, pick the bastion among your servers in **Network access** (it stays *Direct* otherwise).

<img src="docs/screenshots/bastion.png" alt="Server form with Via a bastion selected: this device, bastion, target" width="100%">

- **How it works:** Cyberdog connects to the bastion over SSH, opens a channel to the target's SSH port, then starts a **second SSH session from your computer** through that channel. The final session stays end-to-end encrypted: the bastion sees where you connect, not what you do, and never receives the target's private key. Nothing to install on the bastion, whose SSH server must allow TCP forwarding.
- **Reusable:** a bastion is an ordinary server entry, with its own credentials, used by as many servers as you like. A bastion can itself go through another bastion, up to 4 hops. The bastion and the target must live in the same space (local, personal or the same team).
- **Test the route before saving:** configuration, SSH connection to the bastion, channel to the target, target authentication and an SFTP check. The test saves nothing and closes its temporary connections.
- **Fingerprints:** the bastion and target host keys are shown for verification the first time, a changed fingerprint blocks the connection, and trust can be reset from the server's form.
- **Interactive authentication:** passphrases and keyboard-interactive or MFA prompts appear when connecting.
- **Same route everywhere:** files, terminal, health dashboard, services, logs and Docker all use it.

<img src="docs/screenshots/bastion-test.png" alt="Route test: bastion connection, channel to the target, target authentication and SFTP verified" width="100%">

## Install

Download the latest installer from the **[Releases page](https://github.com/pickywawa/cyberdog/releases/latest)**.

Cyberdog shows its version beside the logo and highlights new versions with an animated **New** badge: click it to install the update and restart the app. With **Install updates automatically** (Settings › Updates), Cyberdog downloads new versions in the background and installs them the next time you quit it. This works with the Windows installer, the macOS app (in a folder you can write to, such as Applications) and the AppImage. The .deb package installs on click, after asking for the administrator password. The other copies (portable Windows build, a macOS app you cannot replace, other Linux packages) download the release package instead: on macOS, Cyberdog offers to open the DMG and quit so you can drag the update into Applications.

Update checks and downloads use Electron’s native networking to honor the system proxy, including enterprise PAC/WPAD configurations.

### macOS (Apple Silicon & Intel)

With [Homebrew](https://github.com/pickywawa/homebrew-cyberdog): `brew install --cask pickywawa/cyberdog/cyberdog`

Or by hand:

1. Download `Cyberdog-<version>-mac-arm64.dmg` (Apple Silicon: M1/M2/M3/M4) or `Cyberdog-<version>-mac-x64.dmg` (Intel).
2. Open the `.dmg` and drag **Cyberdog** to **Applications**.
3. Since 1.10.1 the app is signed with an Apple Developer ID certificate and **notarized**: it opens like any other Mac app. Versions before 1.10.1 are not notarized, so macOS may block them: **right-click → Open → Open**, or run once:
   ```sh
   xattr -dr com.apple.quarantine /Applications/Cyberdog.app
   ```

### Windows (10 / 11, 64-bit)

- **Installer**: `Cyberdog-Setup-<version>-x64.exe` — choose the install folder, get Start-menu and desktop shortcuts.
- **Portable**: `Cyberdog-<version>-portable-x64.exe` — no installation, run it from anywhere (USB stick, shared folder…).

> On first launch Windows SmartScreen may warn about an unrecognized publisher (the app is not code-signed yet): click **More info → Run anyway**.

Each release also ships a `SHA256SUMS.txt`, computed by the release workflow, to verify your download:

```sh
shasum -a 256 -c SHA256SUMS.txt --ignore-missing   # macOS
sha256sum -c SHA256SUMS.txt --ignore-missing       # Linux
```

### Linux (x64)

- **AppImage:** `Cyberdog-<version>-linux-x86_64.AppImage`. Make it executable (`chmod +x`) and run it.
- **Debian / Ubuntu:** `Cyberdog-<version>-linux-amd64.deb`, installed with `sudo apt install ./Cyberdog-<version>-linux-amd64.deb`.

## Security & privacy

Cyberdog is open source (MIT): every line that touches your servers and passwords is in this repository.

**Passwords and keys**
- Saved passwords are **encrypted with your OS keychain** (macOS Keychain, Windows DPAPI, Linux secret service). If the keychain is unavailable, Cyberdog refuses to save the password rather than storing it in clear.
- A password is decrypted in memory only when you connect, handed to the SSH library ([ssh2](https://github.com/mscdex/ssh2)), and the authentication fields are cleared once the connection is set up.
- Exports never contain passwords or host fingerprints.
- `sudo` passwords are sent over the encrypted SSH channel on stdin, never on a command line.

**Connections**
- The app connects **directly** from your computer to your servers. Nothing goes through a Cyberdog relay.
- **Host keys** are pinned on first connection (trust on first use, like OpenSSH's `known_hosts`); a changed key blocks the connection until you accept it.

**No telemetry.** No analytics, no crash reporting, no tracking. The app only contacts:

| Destination | When |
|---|---|
| GitHub (`api.github.com`) | Update checks and downloads |
| Your servers | When you connect |
| The services you add (S3, Azure, Google Drive, Dropbox, OneDrive, secret vaults…) | When you use them |
| Supabase (Cyberdog account) | Only if you sign in |

**Optional account and team sharing.** With a free account you can share servers, groups, actions and paths with a team. Shared servers carry name, host, port, user and group. The password or key is shared only if *Keep the credential synchronized* stays ticked (it is by default, untick it to keep it on your computer); it is then encrypted with AES-GCM server-side and available to authorized team members. Local servers and secrets read from vaults are never sent.

**Compared with other clients (default settings)**

| | Saved passwords |
|---|---|
| **Cyberdog** | Encrypted with the OS keychain, always |
| FileZilla | Plain text (base64) in `sitemanager.xml` unless you set a master password |
| WinSCP | Obfuscated unless you set a master password |
| MobaXterm | Obfuscated unless you set a master password |

**Check it yourself.** Don't take our word for it: read the code, or watch the app's traffic with [Little Snitch](https://www.obdev.at/products/littlesnitch/) (macOS) or Wireshark.

Configuration lives in `~/Library/Application Support/Cyberdog/` on macOS, `%APPDATA%\Cyberdog\` on Windows and `~/.config/Cyberdog/` on Linux (`servers/` and `actions/` hold one JSON file per item, `settings.json` holds language and theme).

**Found a vulnerability?** Please report it privately, see [SECURITY.md](SECURITY.md).

## How Cyberdog is built

Cyberdog is built with Claude (Anthropic's AI), and designed, reviewed and maintained by me, [@pickywawa](https://github.com/pickywawa).

- Every push runs [CI](.github/workflows/ci.yml): formatting, lint and strict type checks, the unit tests on Linux, macOS and Windows, and end-to-end scenarios that drive the real app against an OpenSSH server.
- Releases are built by GitHub Actions from a tag, not on a laptop. macOS builds are signed with a Developer ID certificate and notarized by Apple, and every release ships a `SHA256SUMS.txt`.
- Security reports are handled as described in [SECURITY.md](SECURITY.md).

## Build from source

Requirements: [Node.js](https://nodejs.org) 22+.

```sh
git clone https://github.com/pickywawa/cyberdog.git
cd cyberdog
npm install

npm run dev        # run the app with hot reload
npm run check      # Prettier, ESLint, type checks and unit tests
npm run test:e2e   # end-to-end scenarios (Playwright) against a local OpenSSH server
npm run dist:mac   # macOS .dmg (arm64 + x64)   — run on a Mac
npm run dist:win   # Windows installer + portable — run on Windows
npm run dist:linux # Linux AppImage + .deb       — run on Linux
```

Installers are written to `dist/`. Icons are generated from `src/assets/icon.svg` with `npm run icons` (macOS).

### Releases (CI/CD)

[`ci.yml`](.github/workflows/ci.yml) runs on every push and pull request: Prettier, ESLint, type checks and build, the unit tests on Linux, macOS and Windows, and the end-to-end scenarios on macOS.

[`release.yml`](.github/workflows/release.yml) runs on a `v*` tag (or by hand): it checks the release notes, runs the tests, builds the macOS, Windows and Linux installers and publishes the GitHub release with `SHA256SUMS.txt`. macOS builds are signed with a Developer ID certificate and notarized when the Apple secrets are set; forks without them get unsigned builds.

To publish a new version:

```sh
npm version patch        # or minor / major: bumps package.json and creates the v* tag
git push --follow-tags   # tests, builds, signs (macOS) and publishes the GitHub release
```

The signing certificate, the notarization key and the GitHub secrets are described in [docs/release-signing.md](docs/release-signing.md).

## Tech

Electron · [electron-vite](https://electron-vite.org) · Vue 3 + Pinia · TypeScript (strict) · [ssh2](https://github.com/mscdex/ssh2) (SFTP, shell, exec) · [xterm.js](https://xtermjs.org) · Monaco · ESLint + Prettier · Vitest + Playwright.

```
src/main/            main process
  index.ts           lifecycle; app.ts assembles the services and registers each feature
  core/              settings, configuration, connections, SSH, window, typed IPC
  features/<name>/   one folder per feature (files, transfers, sync, tunnels, kube, databases, workspace…)
src/preload/         the window.api bridge
src/renderer/src/    the interface (Vue 3)
  features/<name>/   one folder per feature, registered by its index.ts (tabs, views, settings pages)
  ui/  layout/       shared components and dialogs, the window's layout
src/shared/          pure logic used by both sides (IPC contract, parsers, translations)
test/unit/           Vitest (main, renderer, shared) · test/integration/ real OpenSSH and TLS labs
test/e2e/            Playwright scenarios driving the built app
```

## Website

The bilingual showcase is hosted at [pickywawa.github.io/cyberdog](https://pickywawa.github.io/cyberdog/). Its static files live in [site/](site/), deployed by GitHub Actions when those files change on main. Preview locally with `python3 -m http.server 8765 --directory site`. The home pages (English at the root, French under `fr/`), the comparison pages (Cyberduck, FileZilla, Termius, WinSCP) and the sitemap are generated by `python3 tools/build-compare-pages.py` from [tools/home.html](tools/home.html) and [tools/compare_data.py](tools/compare_data.py), with the version of `package.json`: edit the texts there, then run the script.

## Release notes

Every version is on the [GitHub releases](https://github.com/pickywawa/cyberdog/releases) page. Cyberdog also shows these notes in its **What's new** tab, which opens after each update (click the version number beside the logo to open it again).

### 2.4.0

- **Copy and paste in the terminal**: a right-click opens a menu to copy, paste, select all or search, and Ctrl+Shift+C copies the selected text on Windows and Linux (⌘C on macOS). In a program that follows the mouse (tmux, vim…), hold Shift while right-clicking ([#9](https://github.com/pickywawa/cyberdog/issues/9)).
- **Right-click to copy and paste directly**: a new option in Settings › Terminal. A right-click then copies the selected text, or pastes when nothing is selected, without opening the menu ([#9](https://github.com/pickywawa/cyberdog/issues/9)).
- Fixed: opening a folder of thousands of files no longer freezes the window, and selecting or sorting files in it is immediate ([#10](https://github.com/pickywawa/cyberdog/issues/10)).

### 2.3.0

- **Open in Finder / File Explorer**: a right-click on a server or a folder hands it to this computer's file manager, which mounts it itself (SMB and WebDAV on macOS and Windows, also SFTP and FTP on Linux), so every application can open its files. Not in the Mac App Store edition.
- Fixed: files uploaded over SFTP are no longer writable by everyone: a new file is rw-r--r--, an overwritten one keeps its permissions ([#8](https://github.com/pickywawa/cyberdog/issues/8)).
- Fixed: a malicious server can no longer write outside the chosen folder by listing names such as `../../.zshrc` during a download, a synchronization, a drag to the Finder or "Edit with…".
- Fixed: files waiting to be sent to S3, Azure, WebDAV or a cloud drive are readable by you alone, even on a Linux computer shared with other users.
- Fixed: dragging a server folder that holds a symbolic link back to one of its parents stops with an error instead of copying endlessly.

### 2.2.2

- Maintenance release: the automated tests now pass on Windows and in narrow windows. Nothing changes in the app since 2.2.1.

### 2.2.1

- Fixed: on a Windows server, the terminal opens in the folder of the explorer again: the `cd` was typed at the prompt but never run ([#5](https://github.com/pickywawa/cyberdog/issues/5)).
- Fixed: copying text selected in the system, container and pod logs (⌘C, Ctrl+C on Windows and Linux) copies that text, not the files selected in the explorer.

### 2.2.0

- **Search in the terminal**: ⌘F (Ctrl+Shift+F on Windows and Linux) searches what a terminal displayed, every match highlighted as you type. The number of lines each terminal keeps is set in Settings › Terminal.
- **Terminal logs**: everything an SSH terminal displays can be written as plain text to a file on this computer, for every server or for the servers you choose. The log button of the terminal opens the log in the editor, which follows the terminal as it writes.
- **Command palette**: ⌘K (Ctrl+Shift+K on Windows and Linux) in a terminal lists the quick actions of the server and the commands already run on it, to type or run again. Passwords and commands typed with a space first are never kept.
- **Compare files**: compare two files of a server, a file with the one selected in the other pane or with the same file on another open server, or a file with its unsaved changes or its last save, side by side in the editor.
- **System updates** in the health panel: how many package updates are waiting and how many fix security issues (apt, dnf, yum and apk), whether a reboot is needed, and a button that installs them.
- **Notifications**: when a transfer, a quick action, a synchronization or a terminal command of 10 seconds or more ends while Cyberdog is in the background, a system notification says so. It can be turned off in Settings › General.
- **SSH agent forwarding**: a server can use the keys of this computer's SSH agent (git, ssh to another server) without copying them, from its Behaviour page. Not in the Mac App Store edition.
- The terminal settings have their own tab in the settings.
- Fixed: Ctrl+S and Ctrl+W now act on the focused editor.
- Fixed: a failed reading of the Kubernetes context or of the vaults is now shown instead of being ignored.

### 2.1.0

- **Post-quantum SSH** ([#7](https://github.com/pickywawa/cyberdog/issues/7)): Cyberdog now prefers the hybrid `mlkem768x25519-sha256` key exchange of OpenSSH 10, so it connects to servers that only accept post-quantum key exchanges and protects your sessions against "record now, decrypt later" attacks.
- **Post-quantum SSH keys**: `ssh-mldsa44-ed25519` keys (ML-DSA-44 + Ed25519, made by `ssh-keygen -t mldsa44-ed25519` from OpenSSH 10.6) can sign you in, with or without a passphrase, and servers can use them as host keys. The key generator can also create them.
- Fixed: a private key of a type Cyberdog does not support was reported as a wrong passphrase; it now says the key type is not supported.
- The account button now reads "My account" once you are signed in.

### 2.0.0

- **Cyberdog has been completely rewritten**: the interface is now built with Vue 3 and TypeScript, and the code is organized by feature and checked by a linter, unit tests and end-to-end tests that drive the real app. Your servers, settings, account and data are kept as they are, and the features are the same.
- Because so much code changed, **regressions are possible**. If something no longer works as it did, please report it on [GitHub](https://github.com/pickywawa/cyberdog/issues).
- SSH keys picked from this computer are now shown from your home folder (`~/.ssh/…`) instead of their full path.
- Fixed: inside a container, the server health view showed `/etc/hosts` as a disk.
- Fixed: "1 certificate alerts" now reads "1 certificate alert".

### 1.21.2

- **What's new**: after each update, Cyberdog opens a tab with the release notes of every version, the installed one highlighted with the day it was installed. Click the version number beside the logo to open it again (not in the Mac App Store edition).
- With **Install updates automatically**, the badge and download progress beside the version no longer show: the update downloads and installs silently when you quit Cyberdog.

### 1.20.1

- Fixed: on macOS, Cyberdog no longer asks to "access data from other apps" every time it opens. The home page reads the bookmarks of WebSSH, Transmit (App Store edition) and Cyberduck only once you open their import.

### 1.20.0

- **Automatic updates**: the Windows installer, the macOS app and the AppImage install updates by themselves. With **Install updates automatically** (Settings › Updates, the former "Download updates automatically" option, which keeps its value), a new version downloads in the background and is installed the next time you quit Cyberdog. The **New** badge installs it right away and restarts the app. The .deb package installs on click, after asking for the administrator password. This update itself still installs the usual way: automatic installation applies from the next version on.

### 1.19.0

- **When a server opens**: open the terminal automatically, run a quick action at connection (its result shows in the Quick actions view) and type an action's script into each new terminal, e.g. to change folder or load an environment. Set them for every server in Settings › Servers, or per server in its Behavior section ([#6](https://github.com/pickywawa/cyberdog/issues/6)).
- **New server editor**: Connection, Behavior, Bastion and Options pages, server type cards, a live summary and a **Test the connection** button, now for direct SSH servers too. Network access stays direct unless you pick a bastion.
- **Redesigned settings**, in the same style as the server editor.
- **New themes**: Lavender, Sand and Mint (light) and Nebula (dark).
- Fixed: no more black frame around the terminal.

### 1.18.0

- **Local terminal**: open a shell of your own computer in a tab, or split the terminal to keep it next to the SSH session (not in the Mac App Store edition).
- **SSH tunnels**: local (`-L`), remote (`-R`) and dynamic SOCKS5 (`-D`) port forwarding, saved per server and started or stopped from the Tunnels panel.
- **Bastion chains**: a bastion can itself go through another bastion (up to 4 hops); `ProxyJump` and `ProxyCommand ssh -W` from `~/.ssh/config` are imported as such.
- Fixed: the terminal now opens in the home folder on Windows servers ([#5](https://github.com/pickywawa/cyberdog/issues/5)).

### 1.17.0

- **Import from other clients**: Cyberdog finds Cyberduck, FileZilla, WinSCP, Transmit, WebSSH, MobaXterm, SecureCRT, PuTTY, Tabby, rclone and your SSH config (VS Code Remote-SSH) on its own. The home page shows a card per client with the servers still to import; a summary lets you untick servers, and update the ones already imported instead of duplicating them.
- **Passwords** are imported when the client keeps them readable (FileZilla, WinSCP, WebSSH, rclone, SecureCRT and MobaXterm with their master password), encrypted with the system keychain; the summary explains why the others are not.
- S3, WebDAV, Azure and cloud drives are imported too, not only SFTP and FTP.

### 1.16.0

- **Databases**: a new view finds PostgreSQL, MySQL / MariaDB and Redis on the server, as services or in Docker containers, and opens them with the server's own clients over SSH, usually without a password (`sudo -u postgres`, MariaDB's root socket, the container's own settings) or with a login saved per database. Overview, read-only data browser (tables, 100 rows per page, structure and indexes; Redis keys and values), SQL / command editor (read only by default, enforced by the server too), sessions with cancel / end, users and rights, the server's log, and backups (`pg_dump`, `mysqldump`, Redis RDB) downloaded in one click.
- **Kubernetes** gets its own view, right below Docker in the bar.
- **Customizable right bar**: a configuration mode to reorder the views by drag and drop and hide the ones you never use.
- *SSH key manager* is now simply **SSH keys**.

### 1.15.0

- **Folder synchronization**: pair a local folder with a folder on the server. **Compare and synchronize** shows the added, modified and deleted files and the conflicts, each one can be unticked; **Keep the server up to date** then sends every local change on its own, through the transfer queue. Deletions on the server are off by default and never applied in bulk without you. Right-click > *Synchronize with a local folder…*, the new **Sync** view of the right bar, a badge on synchronized folders, and a button that compares the local pane with the server pane.
- **Test and reload from the editor**: for nginx, Apache, `sshd_config`, HAProxy, Caddy, systemd units, Docker Compose and sudoers, a bar shows the service with **Test**, **Reload**, **Restart** and **Save and apply** (reloaded only if the test passes). Errors are underlined on their line; **Restore previous version** puts back what was there before your last save.
- **Scheduled tasks**: a new view gathers your crontab, the system crontabs and the systemd timers, written in plain words with their next runs. Add, edit, disable, delete and **run now** your cron tasks; start, enable or disable timers and follow their journal.
- **Kubernetes**, in the Docker view: contexts and namespaces, pods, workloads, services, ingresses, nodes and events with the server's own `kubectl` (or k3s / microk8s). Live pod logs, shell in a pod, describe, YAML, delete a pod, restart or scale a workload.
- **Container actions in the log view**: restart, pause, stop / start, recreate (`docker compose up -d --force-recreate`) and a shell in the terminal below.
- **AZERTY-safe shortcuts**: ⌘Z on an AZERTY keyboard no longer closes the tab, and shortcuts no longer fire while typing in the editor.

### 1.14.0

- **Click to rename**: click the name of the selected file again to rename it (the name is selected without its extension, as in the Finder). F2 and right-click > Rename still work.
- **Show in Finder / Explorer**: the "Downloaded" notification and the finished downloads of the transfer list have a button that shows the file on your computer, as browsers do. The transfer list also gives the start and end times and how long each transfer took.
- **Actions for one server**: an action can be made for a single server ("Available for" in its form). It is shown only on that server and exported with it.
- **Right-click a server > Actions**: run any of its actions directly (the server opens on its Actions view), or create one.
- **Cyberdog commands in actions**: a line printed by a script can download a file (`cyberdog:download`), open a file or a folder (`cyberdog:open`), open the terminal (`cyberdog:terminal`), refresh the explorer, show a message or open a web link.
- **Actions that ask**: `cyberdog:select`, `cyberdog:input` and `cyberdog:buttons` show a form (list, text, buttons); the script then runs again with the answers in its variables. Example: pick a log in a list, then download it. Everything is explained with the ⓘ button of the Actions view.
- **Bigger action editor**, with a button that enlarges it to the whole window.

### 1.13.1

- **One tab per double-click**: double-clicking a server in the list opens it once, not twice.
- **Back where you were**: a server you open again comes back at the last folder you were in (home if that folder is gone).

### 1.13.0

- **Built-in editor**: double-click (or Enter) opens a file in an editor inside Cyberdog, the one of VS Code (Monaco): syntax colours for about 80 languages, search and replace, multiple cursors, VS Code shortcuts. Several files at once in tabs (when they do not fit, a list at the end of the bar gives them all), split in two, minimap and line-wrap buttons, ⌘S / Ctrl+S to save, ⌘W / Ctrl+W to close. Files keep their encoding (UTF-8 with or without BOM, UTF-16, Windows-1252) and their line endings; a file changed on the server meanwhile is never overwritten without asking. Binary files and files over 10 MB open in your usual application, which you can still choose in Settings > Editor.
- **Transfer queue**: up to 10 transfers at the same time (Settings > General), pause and resume, priorities, reorder, retry failed transfers, Queue / Failed / Done tabs. Downloads can be added to the queue without starting.
- **File already there**: overwrite, overwrite if newer, if the size differs, resume, keep both or skip, with "do the same for the next files".
- **Copy, cut and paste files** (⌘C / ⌘X / ⌘V, Ctrl on Windows and Linux) between folders, panes and servers; duplicate (⌘D); Move to…; drag onto a folder to move, from one pane to another to copy directly between servers.
- **Explorer**: clickable path (click a folder to go there, click the current one or ⌘L to type a path), Upload button, discreet name filter (`*.log, node_modules`, hidden files), Properties (⌘I) with the size of a folder, Copy URL, symbolic links (SSH), permissions applied to a whole folder (files only or folders only), open a folder in a new tab, Tab to go from pane to pane, type the start of a name to select it.
- **Reopen connections at startup** now brings each tab back at its folders, split view included.

### 1.12.0

- **Create archives** ([#2](https://github.com/pickywawa/cyberdog/issues/2)): right-click > Compress > `.tar.gz` or `.zip` on one or more items (SSH servers). The archive is created on the server, next to the selection; an existing file is never overwritten.
- **Refresh after editing** ([#3](https://github.com/pickywawa/cyberdog/issues/3)): when a file opened from Cyberdog is saved and sent back, the list showing its folder refreshes, so size and date are current right away.
- **Faster folder changes** ([#4](https://github.com/pickywawa/cyberdog/issues/4)): opening a folder already listed (double-click, `..`, back, refresh) takes one round trip to the server instead of four.

### 1.11.0

- **Keyboard shortcuts** ([#1](https://github.com/pickywawa/cyberdog/issues/1)): ⌘R / Ctrl+R or F5 refreshes the list; arrows and Shift+arrows move and extend the selection, Enter opens, ⌘↑ goes to the parent folder, ⌘[ goes back, ⌘A selects all, F2 renames, ⌘⌫ / Delete deletes, ⇧⌘N and ⌥⌘N create a folder or a file, ⌘L edits the path, ⇧⌘C copies the path. Tabs: ⌘1…9, Ctrl+Tab, ⌘W; Ctrl+` toggles the terminal. ⌘/ (or the keyboard button in the sidebar) lists them all. On Windows and Linux, ⌘ is Ctrl; inside the terminal, Ctrl keys stay with the shell.

### 1.10.1

- **Signed macOS releases:** the macOS apps are signed with an Apple Developer ID certificate and notarized, so they open without a Gatekeeper warning. They are also available with Homebrew: `brew install --cask pickywawa/cyberdog/cyberdog`.
- **Bastions:** the route test works again. Since 1.8.0 it stopped at the first step.

### 1.10.0

- **14 interface languages:** ten more (Spanish, Portuguese, Chinese, Arabic with right-to-left layout, Hindi, Russian, Japanese, Korean, Turkish and Indonesian), with their plural rules.
- **Resizable explorer columns.**
- **Accounts:** e-mail verification at sign-up and a code at each sign-in. You can now **delete your account** from *Settings → Sign in*.

### 1.9.0

- **Linux:** AppImage and `.deb` releases.

Earlier notes:

<details>
<summary>Versions 1.6 to 1.8</summary>

#### New in 1.8.0: everything free, with accounts and teams

Every feature is free. Sign in is optional and only needed for teams: create an account with your e-mail address in **Settings → Sign in**, create a team, then invite colleagues with an **invitation link** (valid 7 days, one or several uses, revocable). Permissions are verified server-side from your Supabase session for every operation. SSH passwords and keys stay local unless you choose to sync them for a shared server. Secret vaults and SSH bastions work without an account. The former Premium preview and its licensing have been removed.

#### New in 1.7.0

- **New server types:** SMB / Windows shares (through the system's own SMB client: `mount_smbfs` on macOS, UNC paths on Windows), Azure Files, Dropbox, OneDrive and Google Drive (OAuth sign-in in your browser; enter the client ID of your own application, or use the one bundled by the maintainers).
- **WebDAV:** Digest and Bearer-token authentication, automatic scheme detection, same-origin redirects, and an option to accept untrusted certificates.
- **Proxy:** FTP, S3, Azure, WebDAV and the cloud drives can go through an HTTP (CONNECT) or SOCKS5 proxy, with optional credentials (Options tab).
- **Local pane:** a button next to the split button opens this computer's files beside the server. Hidden by default: enable it in Settings → General. Dragging files between the panes uploads and downloads; deleting in the local pane sends files to the Trash.
- **Resume interrupted transfers:** a failed or cancelled transfer keeps its plan; **Resume** skips finished files and continues the partial one where both ends allow it (SFTP, FTP, local, SMB and ranged downloads from every protocol; object-storage uploads restart that file). Unfinished transfers survive a restart.
- **Server-to-server copy** from the context menu (**Copy to another server…**), connection to connection without staging files on disk.

#### Also in 1.7.0: protocols and teams preview

- **FTP:** streamed uploads (progress follows the network), Unix permissions (owner, group, mode columns and **Permissions…** through `SITE CHMOD`), and import of FTP/FTPS sites from FileZilla, WinSCP and Cyberduck.
- **S3:** AWS profiles from `~/.aws` (static keys, `credential_process`, IAM Identity Center after `aws sso login`, role assumption) or environment variables, automatic bucket-region detection, and **Copy shared link** (presigned URL, up to 7 days).
- **Azure:** Microsoft Entra ID sign-in (service principal secret, device code for your app registration, or Azure CLI `az login`) and **Copy shared link** (read-only SAS) for account-key servers.
- FTP and Azure now have automated tests (an in-process FTP/FTPS server and the Azurite emulator).

#### New in 1.7.0-beta.3

- **FTP / FTPS:** new server type with explicit or implicit TLS, an option to accept self-signed certificates, and up to three parallel control connections so browsing continues during transfers.
- **S3 providers:** presets for Google Cloud Storage, Backblaze B2, Wasabi, DigitalOcean Spaces and Scaleway.
- **S3 improvements:** optional session token (temporary credentials, stored encrypted), multipart upload for files above 64 MB, and virtual-hosted addressing (`bucket.host`).
- **Azure Blob Storage:** new server type using an account key (SharedKey) or a SAS token; large files are sent as block lists.

#### New in 1.7.0-beta.2

- Teams modules: personal space, team servers, shared groups/actions/paths, permissions and server revision restoration.
- Ten local vault connectors, including TeamPass, Keeper Secrets Manager, Password Manager Pro, Devolutions Server and Windows RDM. See [requirements and limits](docs/secret-vaults.md).
- Settings with left navigation, theme-matched backgrounds, branded vault picker and save icon.

#### New in 1.6.3

The right panel can be narrowed to 290 px (about 60% of its previous minimum width). Drag its left edge to resize it; your chosen width is remembered.

#### New in 1.6.2

- **Optional session restoration:** enable **Reopen connections at startup** in Settings → General to reopen server tabs and terminals left open when quitting. Disabled by default; terminal commands are never replayed. Only references to configured servers and terminal visibility are stored. Deleted servers are skipped, and disabling the option removes the saved session.
- **Shared saved paths:** the saved-path dialog includes **Available on all servers**, unchecked by default when saving from the explorer. Check it to share the path across servers; leave it unchecked to keep it on the current server. You can also change this scope when editing an existing saved path.
- **New website:** discover Cyberdog, browse screenshots and download the latest macOS or Windows build at [pickywawa.github.io/cyberdog](https://pickywawa.github.io/cyberdog/). The site supports French and English, mobile layouts, an interactive gallery and reduced-motion preferences.

</details>

## License

[MIT](LICENSE) © pickywawa
