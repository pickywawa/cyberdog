# Cyberdog: instructions for AI agents

## Releasing a version on GitHub

When asked to release or publish a version, every release ships its release notes: they are shown in the app's
**What's new** tab after the update, and the release workflow fails without them.

1. Choose the version (semver: fixes only → patch, new features → minor) unless one is given.
2. Write the release notes **in English only**, at the top of the `## 📰 Release notes` section of `README.md`:
   a `### x.y.z` heading followed by `- ` bullets, one line each. Cover every user-visible change since the previous
   tag (`git log vPREVIOUS..HEAD`): what changed for the user and why it matters, not how it was coded. Feature names
   in **bold**, fixes as `Fixed: …`, issues as `[#n](https://github.com/pickywawa/cyberdog/issues/n)`. Mention when
   something is not in the Mac App Store edition. Nothing goes in `README.fr.md`.
3. `npm version x.y.z --no-git-tag-version`: its `version` script (`tools/build-changelog.js`) regenerates
   `src/changelog.json` and stops with an error when the notes of x.y.z are missing.
4. `npm test` (it includes `node tools/build-changelog.js --check`).
5. Commit `release: x.y.z` with `package.json`, `package-lock.json`, `README.md` and `src/changelog.json`, then
   `git tag -a vx.y.z -m "Cyberdog x.y.z"` and push `main`, then the tag. `.github/workflows/release.yml` checks the
   notes, builds all platforms (macOS signed and notarized) and publishes the GitHub release.
6. Never upload to the Mac App Store unless explicitly asked.

## Mac App Store edition

`build/mas/removed.js` and `build/mas-prepare.js` strip from that package what the App Sandbox does not allow
(self-update, release notes, local terminal, tunnels, accounts…) together with their interface texts. A new text for a
GitHub-only feature must be pruned there too; `node build/mas-prepare.js` fails when the package would still name
the App Store or keep a removed key.

## Running the app from the sources without touching the user's data

`src/main.js` forces `userData` to `<appData>/Cyberdog` (`initializeUserData`), so setting `userData` alone still
writes the real profile. Set `app.setPath('appData', <temporary folder>)` before requiring `src/main.js`, and check
`app.getPath('userData')` before the app is ready.
