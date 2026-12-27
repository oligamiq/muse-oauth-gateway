import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'
const { outputText } = ts.transpileModule(fs.readFileSync('src/sh-route.ts','utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
})
const { relayShDiagnostic } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))
const resource = 'https://worker.example/mcp/sh'
const env = {
  SH_MCP_PATH: '/mcp/sh', SH_MCP_RESOURCE: resource, SH_MCP_UPSTREAM_URL: 'https://host.example/mcp',
  SH_MCP_UPSTREAM_API_KEY: 'fixture', ALLOWED_GITHUB_LOGIN: 'person',
  OAUTH_PROVIDER: { unwrapToken: async userId => ({ userId, audience: [resource] }) }
}
let status = 200
globalThis.fetch = async (url, opts) => {
  assert.equal(url, env.SH_MCP_UPSTREAM_URL)
  assert.equal(opts.headers.get('x-api-key'), 'fixture')
  assert.equal(opts.headers.has('authorization'), false)
  assert.equal(opts.redirect, 'manual')
  return new Response(null, { status })
}
const post = async (body, user = 'person') => (await relayShDiagnostic(new Request(resource, {
  method: 'POST', headers: { authorization: `Bearer ${user}`, 'content-type': 'application/json' }, body
}), new URL(resource), env)).status
const call = JSON.stringify({jsonrpc:'2.0', method:'tools/call', id:1})
assert.equal(await post(call, 'other'), 403)
assert.equal(await post(call.padEnd(65536)), 200)
assert.equal(await post(call.padEnd(65537)), 400)
assert.equal(await post('[]'), 400)
status = 202
assert.equal(await post('{"jsonrpc":"2.0","method":"notifications/initialized"}'), 202)
status = 302
assert.equal(await post(call), 502)
console.log('relay=pass boundary=pass notifications=pass auth=pass')
