import assert from 'node:assert/strict'
import test from 'node:test'

import { getGitUrlValidationError, isAllowedGitUrl } from './git-url.js'

test('accepts common cloneable git URL formats', () => {
  const validUrls = [
    'https://github.com/kings0x/brimble_task.git',
    'http://github.com/kings0x/brimble_task',
    'git://github.com/kings0x/brimble_task.git',
    'ssh://git@github.com/kings0x/brimble_task.git',
    'git@github.com:kings0x/brimble_task.git',
    'file:///sample-repos/sample-app.git',
  ]

  for (const url of validUrls) {
    assert.equal(isAllowedGitUrl(url), true, `expected valid: ${url}`)
    assert.equal(getGitUrlValidationError(url), null)
  }
})

test('rejects unsafe or non-cloneable git URLs', () => {
  const invalidUrls = [
    '',
    '   ',
    'not-a-url',
    'github.com/kings0x/brimble_task',
    'javascript:alert(1)',
    'data:text/plain,hello',
    'ftp://github.com/kings0x/brimble_task.git',
    'file://',
    'https://',
  ]

  for (const url of invalidUrls) {
    assert.equal(isAllowedGitUrl(url), false, `expected invalid: ${url}`)
    assert.match(getGitUrlValidationError(url) ?? '', /cloneable repository URL/)
  }
})
