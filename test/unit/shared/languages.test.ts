import { it } from 'vitest'
import assert from 'node:assert'
import { languageFor } from '../../../src/shared/editor/languages'

it('finds the language of a file', () => {
  // languages
  const languages = [
    { id: 'javascript', extensions: ['.js'] },
    { id: 'typescript', extensions: ['.ts', '.d.ts'] },
    { id: 'dockerfile', extensions: ['.dockerfile'], filenames: ['Dockerfile'] },
    { id: 'yaml', extensions: ['.yml', '.yaml'] },
    { id: 'shell', extensions: ['.sh'] },
    { id: 'ini', extensions: ['.ini'] },
  ]
  assert.strictEqual(languageFor('app.js', languages), 'javascript')
  assert.strictEqual(languageFor('types.d.ts', languages), 'typescript')
  assert.strictEqual(languageFor('Dockerfile', languages), 'dockerfile')
  assert.strictEqual(languageFor('docker-compose.YML', languages), 'yaml')
  assert.strictEqual(languageFor('nginx.conf', languages), 'ini')
  assert.strictEqual(languageFor('.env.production', languages), 'ini')
  assert.strictEqual(languageFor('.bashrc', languages), 'shell')
  assert.strictEqual(languageFor('README', languages), 'plaintext')
  console.log('editor files ok')
})
