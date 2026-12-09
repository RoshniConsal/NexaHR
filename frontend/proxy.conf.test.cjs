const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { loadProxyConfiguration } = require('./node_modules/@angular/build/src/utils/load-proxy-config.js');

const ENV_KEY = 'NEXAHR_API_PROXY_TARGET';
const FETCH_PATH_KEY = 'FORCE_FETCH_PATH';
const PROXY_FILE = require.resolve('./proxy.conf.cjs');

// Tests in this file run serially. Restore the process environment and module
// cache after each case, including cases where the proxy rejects the override.
function setEnv(key, value) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

async function withOverride(value, run, fetchPath) {
  const previousTarget = process.env[ENV_KEY];
  const previousFetchPath = process.env[FETCH_PATH_KEY];
  try {
    setEnv(ENV_KEY, value);
    setEnv(FETCH_PATH_KEY, fetchPath);
    delete require.cache[PROXY_FILE];
    await run();
  } finally {
    setEnv(ENV_KEY, previousTarget);
    setEnv(FETCH_PATH_KEY, previousFetchPath);
    delete require.cache[PROXY_FILE];
  }
}

const target = () => require(PROXY_FILE)['/api/**'].target;

for (const [label, override, expected] of [
  ['default', undefined, 'http://127.0.0.1:5293'],
  ['loopback IPv4', 'http://127.0.0.1:8090', 'http://127.0.0.1:8090'],
  ['loopback hostname and root slash', 'http://LOCALHOST:8090/', 'http://localhost:8090'],
  ['loopback IPv6', 'http://[::1]:5293', 'http://[::1]:5293'],
  ['explicit HTTP default port', 'http://localhost:80', 'http://localhost:80'],
  ['explicit HTTPS default port', 'https://api.example.test:443', 'https://api.example.test:443'],
  ['HTTPS override', 'https://api.example.test:7120', 'https://api.example.test:7120'],
  ['HTTPS IPv6 override', 'https://[2001:db8::1]:7120', 'https://[2001:db8::1]:7120'],
  ['uppercase scheme', 'HTTPS://api.example.test:7120', 'https://api.example.test:7120'],
  ['HTTPS IPv4-mapped IPv6', 'https://[::ffff:127.0.0.1]:7120', 'https://[::ffff:7f00:1]:7120']
]) {
  test(`resolves the ${label} target`, () => withOverride(override, () => {
    assert.equal(target(), expected);
  }));
}

for (const [label, override] of [
  ['unsupported protocol', 'ftp://localhost:5293'],
  ['missing host', 'http://:5293'],
  ['missing port', 'http://localhost'],
  ['empty port', 'https://localhost:'],
  ['non-numeric port', 'https://localhost:port'],
  ['port zero', 'http://127.0.0.1:0'],
  ['port above range', 'https://localhost:65536'],
  ['negative port', 'https://localhost:-1'],
  ['port with a leading zero', 'http://localhost:05293'],
  ['embedded credentials', 'https://synthetic-user:synthetic-password@localhost:7120'],
  ['empty user information', 'https://@localhost:7120'],
  ['non-root path', 'https://localhost:7120/api'],
  ['encoded path', 'https://localhost:7120/%2f'],
  ['normalizable path', 'https://localhost:7120/folder/..'],
  ['query', 'http://localhost:5293?key=value'],
  ['empty query', 'http://localhost:5293?'],
  ['fragment', 'http://localhost:5293/#here'],
  ['empty fragment', 'http://localhost:5293#'],
  ['empty override', ''],
  ['whitespace-only override', '  '],
  ['trailing newline', 'http://localhost:5293\n'],
  ['embedded control character', 'http://local\thost:5293'],
  ['embedded carriage return', 'http://local\rhost:5293'],
  ['Unicode whitespace', 'http://localhost:5293\u00a0'],
  ['non-loopback HTTP', 'http://api.example.test:5293'],
  ['wildcard HTTP binding', 'http://0.0.0.0:5293'],
  ['short IPv4', 'http://127.1:5293'],
  ['integer IPv4', 'http://2130706433:5293'],
  ['octal IPv4', 'http://0177.0.0.1:5293'],
  ['hexadecimal IPv4', 'http://0x7f000001:5293'],
  ['percent-encoded hostname', 'http://%6cocalhost:5293'],
  ['backslash authority', 'http:/\\localhost:5293'],
  ['extra authority separator', 'http:///localhost:5293'],
  ['unbracketed IPv6', 'http://::1:5293'],
  ['IPv6 zone identifier', 'https://[fe80::1%25eth0]:7120'],
  ['HTTP IPv4-mapped IPv6', 'http://[::ffff:127.0.0.1]:5293'],
  ['invalid IPv6 address', 'https://[:::1]:7120'],
  ['invalid DNS label', 'https://-api.example.test:7120']
]) {
  test(`rejects ${label} with a sanitized configuration error`, () => withOverride(override, () => {
    assert.throws(target, error => {
      assert.match(error.message, /^Invalid NEXAHR_API_PROXY_TARGET\./);
      assert.doesNotMatch(error.message, /synthetic-user|synthetic-password|https?:\/\//);
      if (override.trim()) assert.ok(!error.message.includes(override));
      assert.equal(error.cause, undefined);
      return true;
    });
  }));
}

test('Angular loads the CommonJS proxy and matches only API routes', () =>
  withOverride('https://api.example.test:7120', async () => {
    const workspace = JSON.parse(fs.readFileSync(path.join(__dirname, 'angular.json'), 'utf8'));
    const serve = workspace.projects.hr360.architect.serve;
    assert.equal(serve.builder, '@angular/build:dev-server');
    assert.equal(serve.options.proxyConfig, 'proxy.conf.cjs');
    assert.ok(!fs.existsSync(path.join(__dirname, 'proxy.conf.json')));
    assert.equal(workspace.projects.hr360.architect.build.options.proxyConfig, undefined);

    const config = await loadProxyConfiguration(__dirname, serve.options.proxyConfig);
    const keys = Object.keys(config);
    assert.equal(keys.length, 1);
    assert.ok(keys[0].startsWith('^'), 'Angular should normalize the API glob to a Vite regexp');
    const matches = new RegExp(keys[0]);
    for (const route of [
      '/api',
      '/api/v1/auth/login',
      '/api/v1/cv-documents/example%2Fid/content?disposition=inline',
      '/api/v1/reports/hiring/export?stage=offer'
    ]) {
      assert.ok(matches.test(route), route);
    }
    for (const route of ['/api-docs', '/openapi/v1.json', '/assets/api/file']) {
      assert.ok(!matches.test(route), route);
    }

    assert.deepEqual(config[keys[0]], {
      target: 'https://api.example.test:7120',
      changeOrigin: true,
      secure: true,
      followRedirects: false
    });
  })
);

test('an invalid explicit target rejects Angular proxy startup', () =>
  withOverride('https://synthetic-user:synthetic-password@localhost:7120', async () => {
    await assert.rejects(
      loadProxyConfiguration(__dirname, 'proxy.conf.cjs'),
      error => {
        assert.match(error.message, /^Invalid NEXAHR_API_PROXY_TARGET\./);
        assert.doesNotMatch(error.stack, /synthetic-user|synthetic-password/);
        return true;
      }
    );
  })
);


test('rejects a literal NUL before URL normalization', () => {
  // OS environment variables cannot carry a literal NUL. Exercise the same
  // module with a synthetic process environment instead of truncating it.
  assert.throws(() => runInNewContext(fs.readFileSync(PROXY_FILE, 'utf8'), {
    URL,
    module: { exports: {} },
    process: { env: { [ENV_KEY]: 'http://local\0host:5293' } }
  }), { message: /^Invalid NEXAHR_API_PROXY_TARGET\./ });
});

const transportError = {
  message: 'Unsupported development proxy transport. Remove FORCE_FETCH_PATH before starting Angular.'
};

test('rejects the active Fetch switch even with the default target', () =>
  withOverride(undefined, () => assert.throws(target, transportError), 'true')
);

for (const value of ['', 'false', 'True', 'TRUE', ' true', 'true ']) {
  test(`allows the normal transport for inactive switch ${JSON.stringify(value)}`, () =>
    withOverride('https://api.example.test:7120', () => {
      assert.equal(target(), 'https://api.example.test:7120');
    }, value)
  );
}

test('Angular propagates a sanitized Fetch transport rejection and isolation survives both outcomes', () =>
  withOverride('https://fixture:synthetic-secret@localhost:7120', async () => {
    const settings = () => [process.env[ENV_KEY], process.env[FETCH_PATH_KEY]];
    const inherited = settings();

    await withOverride('https://api.example.test:7120', async () => {
      const config = await loadProxyConfiguration(__dirname, 'proxy.conf.cjs');
      assert.equal(Object.values(config)[0].target, 'https://api.example.test:7120');
    }, 'false');
    assert.deepEqual(settings(), inherited);

    // The successful load above must not allow the next load to use a cached config.
    await assert.rejects(withOverride('https://api.example.test:7120', async () => {
      try {
        await loadProxyConfiguration(__dirname, 'proxy.conf.cjs');
      } finally {
        assert.equal(process.env[FETCH_PATH_KEY], 'true');
      }
    }, 'true'), transportError);
    assert.deepEqual(settings(), inherited);

    await withOverride(undefined, () => {
      assert.equal(target(), 'http://127.0.0.1:5293');
    });
  }, 'inherited-fixture-switch')
);
