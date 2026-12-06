// Builds src/shared/changelog.json, the content of the in-app "What's new" tab, from the release notes of README.md
// (the `### x.y.z` sections, in English) and the date of each version's git tag. A version without a tag yet (the
// release being prepared) is dated today.
//   node tools/build-changelog.js          writes the file; runs by itself on `npm version` (package.json → "version")
//   node tools/build-changelog.js --check  fails when README.md has no notes for the package.json version or when
//                                          src/shared/changelog.json is out of date (npm test, release workflow)
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.join(__dirname, '..')
const output = path.join(root, 'src', 'shared', 'changelog.json')

// `### 1.2.3` headings followed by `- ` bullets; the list ends at the first other text ("Earlier notes:").
function parseReleaseNotes(text) {
  const versions = []
  let current = null
  for (const line of String(text).split('\n')) {
    const head = /^### (\d+\.\d+\.\d+)\s*$/.exec(line)
    if (head) { versions.push(current = { version: head[1], notes: [] }); continue }
    if (!current || !line.trim()) continue
    if (!line.startsWith('- ')) break
    current.notes.push(line.slice(2).trim())
  }
  return versions
}

function tagDates() {
  try {
    const out = execFileSync('git', ['for-each-ref', 'refs/tags', '--format=%(refname:short) %(creatordate:short)'], { cwd: root, encoding: 'utf8' })
    return Object.fromEntries(out.split('\n').filter(Boolean).map(line => line.split(' ')).map(([tag, date]) => [tag.replace(/^v/, ''), date]))
  } catch { return {} }
}

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// The newest notes must be those of `version`: a release cannot go out without its notes.
function buildChangelog({ readme, version, dates = {}, today = localDate() }) {
  const entries = parseReleaseNotes(readme)
  if (entries[0]?.version !== version) {
    throw new Error(`README.md has no release notes for ${version}: add a "### ${version}" section with "- " bullets at the top of the release notes`)
  }
  return entries.map(entry => {
    if (!entry.notes.length) throw new Error(`README.md: the release notes of ${entry.version} have no "- " bullet`)
    return { version: entry.version, date: dates[entry.version] || today, notes: entry.notes }
  })
}

const readFile = file => fs.readFileSync(path.join(root, file), 'utf8')
const current = () => {
  let previous = []
  try { previous = JSON.parse(readFile('src/shared/changelog.json')) } catch {}
  return previous
}
const packageVersion = () => JSON.parse(readFile('package.json')).version

if (require.main === module) {
  try {
    const previous = current()
    if (process.argv.includes('--check')) {
      const expected = buildChangelog({ readme: readFile('README.md'), version: packageVersion(), dates: Object.fromEntries(previous.map(e => [e.version, e.date])) })
      if (JSON.stringify(previous) !== JSON.stringify(expected)) throw new Error('src/shared/changelog.json is out of date: run npm run changelog')
      console.log(`changelog: ok (${expected[0].version})`)
    } else {
      // a git tag gives the date; without one (shallow clone, release not tagged yet) the date already written stays
      const dates = { ...Object.fromEntries(previous.map(e => [e.version, e.date])), ...tagDates() }
      const changelog = buildChangelog({ readme: readFile('README.md'), version: packageVersion(), dates })
      fs.writeFileSync(output, JSON.stringify(changelog, null, 2) + '\n')
      console.log(`changelog: ${changelog.length} versions, latest ${changelog[0].version} (${changelog[0].date}) → src/shared/changelog.json`)
    }
  } catch (error) {
    console.error('changelog: ' + error.message)
    process.exit(1)
  }
}

module.exports = { parseReleaseNotes, buildChangelog, localDate }
