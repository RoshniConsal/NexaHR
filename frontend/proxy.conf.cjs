const DEFAULT_TARGET = 'http://127.0.0.1:5293';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function invalidTarget() {
  return new Error(
    'Invalid NEXAHR_API_PROXY_TARGET. Set an HTTP(S) origin with an explicit port, ' +
    'no credentials, path, query, or fragment. HTTP is allowed only for loopback.'
  );
}

function resolveTarget(override) {
  if (override === undefined) return DEFAULT_TARGET;

  // Check the literal authority before URL parsing can normalize an IPv4 alias
  // or remove an explicitly supplied default port.
  const match = /^(https?):\/\/(\[[a-f\d:.]+\]|[a-z\d.-]+):([1-9]\d{0,4})\/?$/i.exec(override);
  if (!match || match[0] !== override || Number(match[3]) > 65535) {
    throw invalidTarget();
  }

  let target;
  try {
    target = new URL(override);
  } catch {
    throw invalidTarget();
  }

  const host = match[2].toLowerCase();
  if (!host.startsWith('[') && (
    target.hostname !== host ||
    host.length > 253 ||
    host.split('.').some(label => !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label))
  )) {
    throw invalidTarget();
  }

  if (target.protocol === 'http:' && !LOOPBACK_HOSTS.has(host)) {
    throw invalidTarget();
  }

  return `${target.protocol}//${target.hostname}:${match[3]}`;
}

// The installed Vite proxy's Fetch transport bypasses these TLS and redirect options.
if (process.env.FORCE_FETCH_PATH === 'true') {
  throw new Error('Unsupported development proxy transport. Remove FORCE_FETCH_PATH before starting Angular.');
}

module.exports = {
  '/api/**': {
    target: resolveTarget(process.env.NEXAHR_API_PROXY_TARGET),
    changeOrigin: true,
    secure: true,
    followRedirects: false
  }
};
