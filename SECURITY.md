# Security policy

Cyberdog holds SSH credentials and opens sessions on production servers, so security reports are handled first.

## Supported versions

Only the latest release gets security fixes. The app offers updates on its own; please check that you are on the
[latest release](https://github.com/pickywawa/cyberdog/releases/latest) before reporting.

## Reporting a vulnerability

Please do not open a public issue for a vulnerability. Report it privately through GitHub instead:
[**Report a vulnerability**](https://github.com/pickywawa/cyberdog/security/advisories/new).

Include what you can of:

- the version and operating system,
- what an attacker can do and under which conditions (malicious server, local access, crafted import file…),
- steps or a proof of concept to reproduce it.

You will get an answer within a week. Once the issue is confirmed, the fix ships in a new release, credited to you
unless you prefer otherwise, and the advisory is published after the release is out.

## Scope

In scope: the desktop app (main process, interface, preload bridge), the way it stores credentials, verifies host
keys and runs commands on servers, the import of other clients' configurations, the update mechanism and the release
artifacts.

Out of scope: vulnerabilities in the servers you connect to, and issues that need an attacker who already controls
your user account on this computer.

## Verifying a release

Releases are built by [GitHub Actions](.github/workflows/release.yml) from a tag. macOS builds are signed with an
Apple Developer ID certificate and notarized; every release ships a `SHA256SUMS.txt` of its files:

```sh
shasum -a 256 -c SHA256SUMS.txt --ignore-missing   # macOS
sha256sum -c SHA256SUMS.txt --ignore-missing       # Linux
codesign --verify --deep --strict --verbose=2 /Applications/Cyberdog.app   # macOS signature
spctl --assess --type execute --verbose /Applications/Cyberdog.app        # macOS notarization
```
