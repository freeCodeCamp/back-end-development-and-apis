import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { awaitExecution } from '../tooling/helpers.js'

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, () => {
      const { port } = server.address()
      server.close(error => (error ? reject(error) : resolve(port)))
    })
  })
}

test('waits for a delayed server before requesting it', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fcc-await-execution-'))
  t.after(() => rm(directory, { recursive: true, force: true }))

  const port = await freePort()
  const serverPath = join(directory, 'server.js')
  await writeFile(
    serverPath,
    `const http = require("node:http");
const server = http.createServer((request, response) => {
  console.log("REQUEST-SEEN");
  response.end("ok");
});
setTimeout(() => server.listen(${port}), 300);
`,
  )

  const { stdout } = await awaitExecution(
    ['node', serverPath],
    `http://localhost:${port}`,
    { expectedData: 'REQUEST-SEEN', fetchTimeout: 5_000, dataTimeout: 5_000 },
  )

  assert.match(stdout, /REQUEST-SEEN/)
})
