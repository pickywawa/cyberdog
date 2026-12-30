# Cyberdog: instructions for AI agents

## Releasing a version on GitHub

When asked to release or publish a version, every release ships its release notes: they are shown in the app's
**What's new** tab after the update, and the release workflow fails without them.

1. Choose the version (semver: fixes only → patch, new features → minor) unless one is given.
2. Write the release notes **in English only**, at the top of the `## Release notes` section of `README.md`:
   a `### x.y.z` heading followed by `- ` bullets, one line each. Cover every user-visible change since the previous
   tag (`git log vPREVIOUS..HEAD`): what changed for the user and why it matters, not how it was coded. Feature names
   in **bold**, fixes as `Fixed: …`, issues as `[#n](https://github.com/pickywawa/cyberdog/issues/n)`. Mention when
   something is not in the Mac App Store edition. Nothing goes in `README.fr.md`.
3. `npm version x.y.z --no-git-tag-version`: its `version` script (`tools/build-changelog.js`) regenerates
   `src/shared/changelog.json`, stops with an error when the notes of x.y.z are missing, and writes the version and its
   date in the website (`tools/build-compare-pages.py`).
4. `npm test` (it includes `node tools/build-changelog.js --check`).
5. Commit `release: x.y.z` with `package.json`, `package-lock.json`, `README.md`, `src/shared/changelog.json` and `site/`, then
   `git tag -a vx.y.z -m "Cyberdog x.y.z"` and push `main`, then the tag. `.github/workflows/release.yml` checks the
   notes, builds all platforms (macOS signed and notarized) and publishes the GitHub release.
6. Never upload to the Mac App Store unless explicitly asked.

## Mac App Store edition

`npm run build:mas` bundles the edition without what the App Sandbox does not allow (self-update, release notes,
local terminal, tunnels, accounts, vaults, SMB, cloud drives and opening a server in the Finder), code and texts alike, as `build/mas/edition.js`
lists it: main-process modules are replaced by `build/mas/stubs`, the interface registers those features under
`if (!__MAS__)` (a build constant, so their code is left out), `// <mas-omit>` blocks are dropped and the texts of
removed keys pruned (`build-tools/mas-edition.ts`). A new GitHub-only feature is registered under `!__MAS__` and its
keys added to `REMOVED_KEYS`; `build/mas-check.js` fails when the bundles would still name the App Store, keep a
removed text or module, or a vault logo. `npm run dist:mas` builds, checks and packages it.

## Running the app from the sources without touching the user's data

The main process (`src/main/index.ts`, bundled by electron-vite into `out/main/index.js`) forces `userData` to
`<appData>/Cyberdog` (`initializeUserData`), so setting `userData` alone still writes the real profile. Set
`app.setPath('appData', <temporary folder>)` before requiring `out/main/index.js` (see `test/e2e/launcher.cjs`), and
check `app.getPath('userData')` before the app is ready.

## Project layout and checks

- `src/main/` main process: `index.ts` the lifecycle, `app.ts` assembles the services (`core/`: settings,
  configuration, connections, SSH, window) and registers each feature (`features/<feature>/ipc.ts`, one folder per
  feature, receiving the `AppContext`). IPC handlers use `handle()` / `listen()` of `core/ipc.ts`, typed by
  `src/shared/ipc/contract.ts`: a new channel goes in the contract, `channels.ts` and its feature.
- `src/renderer/` the interface: Vue 3 (`<script setup>`), Pinia and TypeScript, one folder per feature in
  `src/renderer/src/features/<feature>/` registered by its `index.ts` (tabs, server views, settings pages, sidebar
  tools, hooks of the server list); `ui/` the shared components and dialogs, `layout/` the window.
- Styles: each feature keeps its stylesheet next to its components (`features/<feature>/<feature>.css`, `ui/…`,
  `layout/…`); the shared ones (theme, base, panel controls) are in `src/renderer/src/styles/`, and
  `styles/index.css` imports them all in cascade order (shared first). A new stylesheet is added there.
- `src/preload/` the `window.api` bridge, `src/shared/` pure logic used by both sides.
- `npm run dev` starts the app with electron-vite; `npm run build` bundles it into `out/`.
- `npm run check` runs Prettier, ESLint, the type checks and the unit tests; `npm run test:e2e` builds the app and
  runs the Playwright scenarios of `test/e2e/` against a local OpenSSH server; `npm run test:integration` runs the
  labs of `test/integration/` (real `sshd` daemons, a local TLS sandbox for the vault protocols).
- `test/e2e/tour.spec.ts` visits every panel on the Linux lab (`test/db-lab/lab.sh up`: a production-like web server
  with Docker, databases, certificates and a fake `kubectl`); it is skipped when the lab is down. With
  `CYBERDOG_SHOTS=<folder>` it saves the screenshots of the site's tour: convert them with
  `cwebp -q 86 -m 6 <name>.png -o site/assets/tour/<name>.webp` (the steps are listed in `site/app.js`).
- Everything is TypeScript, tests included: Vitest files in `test/unit/{main,renderer,shared}`, one named case per
  behaviour (`describe` for a scenario whose cases follow each other). The main-process specs may use `any` for
  loose data; `test/unit/main/ipc-harness.ts` drives the IPC handlers against stub commands and
  `storage-harness.ts` the storage facades against fake servers.
- A Mac App Store stub (`build/mas/stubs`) is loaded in place of the module it replaces: it exports the same names,
  and its relative imports resolve from the replaced module's folder.
