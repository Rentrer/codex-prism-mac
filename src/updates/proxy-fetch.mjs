/* Codex Prism (macOS) · GPL-3.0-only · Zero-dependency macOS system proxy & env proxy fetch transport */
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { Readable } from 'node:stream';
import tls from 'node:tls';

const SCUTIL_BIN = '/usr/sbin/scutil';
const MAX_CONNECT_HEADER_BYTES = 16 * 1024;
const DEFAULT_SCUTIL_CACHE_MS = 5000;
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

let cachedScutil = { at: 0, value: null };

export function parseScutilProxyOutput(rawText) {
  const result = {
    httpEnable: false,
    httpHost: '',
    httpPort: 0,
    httpsEnable: false,
    httpsHost: '',
    httpsPort: 0,
    socksEnable: false,
    socksHost: '',
    socksPort: 0,
    exceptions: [],
  };
  const lines = String(rawText || '').split(/\r?\n/);
  let inExceptions = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^ExceptionsList\s*:\s*<array>\s*\{/.test(line)) {
      inExceptions = true;
      continue;
    }
    if (inExceptions) {
      if (line === '}') {
        inExceptions = false;
        continue;
      }
      const itemMatch = line.match(/^\d+\s*:\s*(.+)$/);
      if (itemMatch) {
        const val = itemMatch[1].trim();
        if (val) result.exceptions.push(val);
      }
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.+)$/);
    if (!kv) continue;
    const [, key, rawVal] = kv;
    const val = rawVal.trim();
    if (key === 'HTTPEnable') result.httpEnable = val === '1';
    else if (key === 'HTTPProxy') result.httpHost = val;
    else if (key === 'HTTPPort') result.httpPort = Number(val) || 0;
    else if (key === 'HTTPSEnable') result.httpsEnable = val === '1';
    else if (key === 'HTTPSProxy') result.httpsHost = val;
    else if (key === 'HTTPSPort') result.httpsPort = Number(val) || 0;
    else if (key === 'SOCKSEnable') result.socksEnable = val === '1';
    else if (key === 'SOCKSProxy') result.socksHost = val;
    else if (key === 'SOCKSPort') result.socksPort = Number(val) || 0;
  }
  return result;
}

export function readMacSystemProxy({
  platform = process.platform,
  execFileSyncImpl = execFileSync,
  cacheMs = DEFAULT_SCUTIL_CACHE_MS,
  now = Date.now,
} = {}) {
  if (platform !== 'darwin') return null;
  const current = now();
  if (cacheMs > 0 && cachedScutil.value && current - cachedScutil.at < cacheMs) {
    return cachedScutil.value;
  }
  try {
    const out = execFileSyncImpl(SCUTIL_BIN, ['--proxy'], {
      encoding: 'utf8',
      timeout: 2500,
    });
    const parsed = parseScutilProxyOutput(out);
    if (cacheMs > 0) cachedScutil = { at: current, value: parsed };
    return parsed;
  } catch {
    return null;
  }
}

export function clearSystemProxyCache() {
  cachedScutil = { at: 0, value: null };
}

function normalizeHost(host) {
  return String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function isLoopbackHost(hostname) {
  const h = normalizeHost(hostname);
  return h === 'localhost' || h === '::1' || h === '0:0:0:0:0:0:0:1' || /^127\.\d+\.\d+\.\d+$/.test(h);
}

function ipv4ToInt(ip) {
  const parts = String(ip || '').split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    out = ((out << 8) | n) >>> 0;
  }
  return out;
}

function matchesCidrOrPrefix(hostname, pattern) {
  const ipInt = ipv4ToInt(hostname);
  if (ipInt === null) return false;
  if (pattern.includes('/')) {
    const [base, bitsStr] = pattern.split('/');
    const bits = Number(bitsStr);
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
    const octets = base.split('.');
    while (octets.length < 4) octets.push('0');
    const baseInt = ipv4ToInt(octets.join('.'));
    if (baseInt === null) return false;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
  }
  if (pattern.endsWith('.*')) {
    const prefix = pattern.slice(0, -1);
    return hostname.startsWith(prefix);
  }
  return false;
}

export function shouldBypassProxy(targetUrl, bypassPatterns = [], { bypassLoopback = true } = {}) {
  const u = targetUrl instanceof URL ? targetUrl : new URL(String(targetUrl));
  const hostname = normalizeHost(u.hostname);
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  if (!hostname || (bypassLoopback && isLoopbackHost(hostname))) return true;

  for (const rawPattern of bypassPatterns) {
    const entry = String(rawPattern || '').trim().toLowerCase();
    if (!entry) continue;
    if (entry === '*') return true;
    if (matchesCidrOrPrefix(hostname, entry)) return true;

    let patHost = entry;
    let patPort = '';
    const colonIdx = entry.lastIndexOf(':');
    if (colonIdx > 0 && !entry.includes(']') && /^\d+$/.test(entry.slice(colonIdx + 1))) {
      patHost = entry.slice(0, colonIdx);
      patPort = entry.slice(colonIdx + 1);
    }
    if (patPort && patPort !== port) continue;

    if (patHost.startsWith('*.')) {
      const suffix = patHost.slice(1); // ".example.com"
      if (hostname.endsWith(suffix) || hostname === patHost.slice(2)) return true;
    } else if (patHost.startsWith('.')) {
      if (hostname.endsWith(patHost) || hostname === patHost.slice(1)) return true;
    } else if (hostname === patHost || hostname.endsWith('.' + patHost)) {
      return true;
    }
  }
  return false;
}

export function parseProxyUrl(rawProxy) {
  const trimmed = String(rawProxy || '').trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }
  const protocol = parsed.protocol.toLowerCase();
  if (!['http:', 'https:', 'socks5:', 'socks5h:', 'socks:'].includes(protocol)) {
    return null;
  }
  const host = normalizeHost(parsed.hostname);
  if (!host) return null;
  const defaultPort = protocol === 'https:' ? 443 : (protocol.startsWith('socks') ? 1080 : 8080);
  const port = Number(parsed.port || defaultPort);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  const normalizedProtocol = protocol === 'socks:' || protocol === 'socks5h:' ? 'socks5:' : protocol;
  const username = parsed.username ? decodeURIComponent(parsed.username) : '';
  const password = parsed.password ? decodeURIComponent(parsed.password) : '';
  const authPrefix = (username || password)
    ? `${encodeURIComponent(username)}${password ? ':' + encodeURIComponent(password) : ''}@`
    : '';
  const urlHost = host.includes(':') ? `[${host}]` : host;
  return {
    protocol: normalizedProtocol,
    host,
    port,
    username,
    password,
    url: `${normalizedProtocol}//${authPrefix}${urlHost}:${port}`,
  };
}

export function resolveProxyForUrl(targetUrl, {
  env = process.env,
  platform = process.platform,
  systemProxy = undefined,
  execFileSyncImpl = execFileSync,
  bypassLoopback = true,
} = {}) {
  const u = targetUrl instanceof URL ? targetUrl : new URL(String(targetUrl));
  const noProxyRaw = env?.NO_PROXY || env?.no_proxy || '';
  const envBypass = noProxyRaw ? noProxyRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
  if (shouldBypassProxy(u, envBypass, { bypassLoopback })) return null;

  const isHttps = u.protocol === 'https:';
  const envCandidate = isHttps
    ? (env?.HTTPS_PROXY || env?.https_proxy || env?.ALL_PROXY || env?.all_proxy || '')
    : (env?.HTTP_PROXY || env?.http_proxy || env?.ALL_PROXY || env?.all_proxy || '');

  if (envCandidate) {
    return parseProxyUrl(envCandidate);
  }

  const sys = systemProxy !== undefined
    ? systemProxy
    : readMacSystemProxy({ platform, execFileSyncImpl });
  if (!sys) return null;
  if (shouldBypassProxy(u, sys.exceptions || [], { bypassLoopback })) return null;

  if (isHttps && sys.httpsEnable && sys.httpsHost && sys.httpsPort > 0) {
    return parseProxyUrl(`http://${sys.httpsHost}:${sys.httpsPort}`);
  }
  if (sys.httpEnable && sys.httpHost && sys.httpPort > 0) {
    return parseProxyUrl(`http://${sys.httpHost}:${sys.httpPort}`);
  }
  if (sys.socksEnable && sys.socksHost && sys.socksPort > 0) {
    return parseProxyUrl(`socks5://${sys.socksHost}:${sys.socksPort}`);
  }
  return null;
}

function makeAbortError(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted', 'AbortError');
}

function wrapNetworkError(err) {
  if (!err) return new TypeError('fetch failed');
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return err;
  const code = String(err.code || '');
  // TLS certificate errors must NOT be wrapped as transient network errors.
  if (code.startsWith('ERR_TLS_') || /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|HOSTNAME/i.test(code)) {
    err.transient = false;
    return err;
  }
  const wrapped = new TypeError('fetch failed', { cause: err });
  return wrapped;
}

function connectSocket(proxy, { signal, tlsOptions = {} } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(makeAbortError(signal));
      return;
    }
    const socket = proxy.protocol === 'https:'
      ? tls.connect({
          host: proxy.host,
          port: proxy.port,
          servername: net.isIP(proxy.host) ? undefined : proxy.host,
          rejectUnauthorized: true,
          ...tlsOptions,
        })
      : net.connect({ host: proxy.host, port: proxy.port });

    let settled = false;
    const done = (err, sock) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      socket.removeListener('error', onError);
      socket.removeListener('connect', onConnect);
      socket.removeListener('secureConnect', onConnect);
      if (err) {
        socket.destroy();
        reject(err);
      } else {
        resolve(sock);
      }
    };
    const onAbort = () => done(makeAbortError(signal));
    const onError = (err) => done(err);
    const onConnect = () => done(null, socket);

    signal?.addEventListener('abort', onAbort, { once: true });
    socket.once('error', onError);
    socket.once(proxy.protocol === 'https:' ? 'secureConnect' : 'connect', onConnect);
  });
}

function openHttpConnectTunnel(proxy, targetHost, targetPort, { signal, proxyTlsOptions = {} } = {}) {
  return connectSocket(proxy, { signal, tlsOptions: proxyTlsOptions }).then(socket => new Promise((resolve, reject) => {
    if (signal?.aborted) {
      socket.destroy();
      reject(makeAbortError(signal));
      return;
    }
    const authority = targetHost.includes(':') ? `[${targetHost}]:${targetPort}` : `${targetHost}:${targetPort}`;
    const lines = [
      `CONNECT ${authority} HTTP/1.1`,
      `Host: ${authority}`,
      'Proxy-Connection: keep-alive',
    ];
    if (proxy.username || proxy.password) {
      const token = Buffer.from(`${proxy.username}:${proxy.password}`, 'utf8').toString('base64');
      lines.push(`Proxy-Authorization: Basic ${token}`);
    }
    lines.push('', '');

    let settled = false;
    let buf = Buffer.alloc(0);
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('end', onEnd);
      socket.removeListener('close', onClose);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
      reject(err);
    };
    const onAbort = () => fail(makeAbortError(signal));
    const onError = (err) => fail(err);
    const onEnd = () => fail(Object.assign(new Error('Proxy closed connection before CONNECT completed'), { code: 'ECONNRESET' }));
    const onClose = () => fail(Object.assign(new Error('Proxy socket closed during CONNECT'), { code: 'ECONNRESET' }));
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > MAX_CONNECT_HEADER_BYTES) {
        fail(Object.assign(new Error('Proxy CONNECT header exceeded size limit'), { code: 'ECONNRESET' }));
        return;
      }
      const sepIdx = buf.indexOf('\r\n\r\n');
      if (sepIdx < 0) return;
      const head = buf.subarray(0, sepIdx).toString('latin1');
      const statusLine = head.split('\r\n')[0] || '';
      const match = statusLine.match(/^HTTP\/1\.[01]\s+(\d{3})\b/);
      const statusCode = match ? Number(match[1]) : 0;
      if (statusCode !== 200) {
        const err = new Error(`Proxy CONNECT failed with HTTP ${statusCode || 'invalid'}`);
        err.code = statusCode === 407 ? 'EACCES' : 'ECONNREFUSED';
        err.proxyStatus = statusCode;
        fail(err);
        return;
      }
      const leftover = buf.subarray(sepIdx + 4);
      settled = true;
      cleanup();
      socket.pause();
      if (leftover.length > 0) socket.unshift(leftover);
      resolve(socket);
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    socket.on('data', onData);
    socket.once('error', onError);
    socket.once('end', onEnd);
    socket.once('close', onClose);
    socket.write(lines.join('\r\n'));
  }));
}

function createSocketReader(socket, { signal } = {}) {
  let buf = Buffer.alloc(0);
  let waitCount = 0;
  let waitResolve = null;
  let waitReject = null;
  let closedErr = null;

  const failPending = (err) => {
    closedErr = closedErr || err;
    if (waitReject) {
      const rej = waitReject;
      waitCount = 0;
      waitResolve = null;
      waitReject = null;
      rej(err);
    }
  };
  const onData = (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    if (waitResolve && buf.length >= waitCount) {
      const res = waitResolve;
      const n = waitCount;
      waitCount = 0;
      waitResolve = null;
      waitReject = null;
      const out = buf.subarray(0, n);
      buf = buf.subarray(n);
      res(out);
    }
  };
  const onError = (err) => failPending(err);
  const onEnd = () => failPending(Object.assign(new Error('SOCKS5 proxy closed unexpectedly'), { code: 'ECONNRESET' }));
  const onClose = () => failPending(Object.assign(new Error('SOCKS5 socket closed'), { code: 'ECONNRESET' }));
  const onAbort = () => failPending(makeAbortError(signal));

  socket.on('data', onData);
  socket.once('error', onError);
  socket.once('end', onEnd);
  socket.once('close', onClose);
  signal?.addEventListener('abort', onAbort, { once: true });

  return {
    read(count) {
      if (signal?.aborted) return Promise.reject(makeAbortError(signal));
      if (buf.length >= count) {
        const out = buf.subarray(0, count);
        buf = buf.subarray(count);
        return Promise.resolve(out);
      }
      if (closedErr) return Promise.reject(closedErr);
      return new Promise((resolve, reject) => {
        waitCount = count;
        waitResolve = resolve;
        waitReject = reject;
      });
    },
    detach() {
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('end', onEnd);
      socket.removeListener('close', onClose);
      signal?.removeEventListener('abort', onAbort);
      socket.pause();
      if (buf.length > 0) {
        const rest = buf;
        buf = Buffer.alloc(0);
        socket.unshift(rest);
      }
    },
  };
}

async function openSocks5Tunnel(proxy, targetHost, targetPort, { signal } = {}) {
  const socket = await connectSocket(proxy, { signal });
  const reader = createSocketReader(socket, { signal });
  try {
    const hasAuth = Boolean(proxy.username || proxy.password);
    socket.write(Buffer.from(hasAuth ? [0x05, 0x02, 0x00, 0x02] : [0x05, 0x01, 0x00]));
    const greet = await reader.read(2);
    if (greet[0] !== 0x05) {
      throw Object.assign(new Error('Invalid SOCKS5 greeting response'), { code: 'ECONNRESET' });
    }
    if (greet[1] === 0x02) {
      if (!hasAuth) throw Object.assign(new Error('SOCKS5 proxy requires authentication'), { code: 'EACCES' });
      const userBuf = Buffer.from(proxy.username, 'utf8');
      const passBuf = Buffer.from(proxy.password, 'utf8');
      if (userBuf.length > 255 || passBuf.length > 255) {
        throw Object.assign(new Error('SOCKS5 credentials exceed 255 bytes'), { code: 'EACCES' });
      }
      socket.write(Buffer.concat([Buffer.from([0x01, userBuf.length]), userBuf, Buffer.from([passBuf.length]), passBuf]));
      const authRep = await reader.read(2);
      if (authRep[1] !== 0x00) {
        throw Object.assign(new Error('SOCKS5 authentication failed'), { code: 'EACCES' });
      }
    } else if (greet[1] !== 0x00) {
      throw Object.assign(new Error(`Unsupported SOCKS5 auth method: ${greet[1]}`), { code: 'ECONNREFUSED' });
    }

    const hostBuf = Buffer.from(targetHost, 'utf8');
    if (hostBuf.length > 255) {
      throw Object.assign(new Error('Target host exceeds SOCKS5 domain length'), { code: 'EINVAL' });
    }
    const req = Buffer.alloc(7 + hostBuf.length);
    req[0] = 0x05; // VER
    req[1] = 0x01; // CMD = CONNECT
    req[2] = 0x00; // RSV
    req[3] = 0x03; // ATYP = DOMAINNAME (remote DNS resolution)
    req[4] = hostBuf.length;
    hostBuf.copy(req, 5);
    req.writeUInt16BE(targetPort, 5 + hostBuf.length);
    socket.write(req);

    const head = await reader.read(4);
    if (head[0] !== 0x05 || head[1] !== 0x00) {
      throw Object.assign(new Error(`SOCKS5 CONNECT failed (code ${head[1]})`), { code: 'ECONNREFUSED' });
    }
    const atyp = head[3];
    if (atyp === 0x01) {
      await reader.read(6);
    } else if (atyp === 0x03) {
      const lenBuf = await reader.read(1);
      await reader.read(lenBuf[0] + 2);
    } else if (atyp === 0x04) {
      await reader.read(18);
    } else {
      throw Object.assign(new Error(`Unexpected SOCKS5 address type: ${atyp}`), { code: 'ECONNRESET' });
    }
    reader.detach();
    return socket;
  } catch (err) {
    reader.detach();
    socket.destroy();
    throw err;
  }
}

function upgradeTunnelToTls(socket, targetHostname, { signal, tlsOptions = {} } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      socket.destroy();
      reject(makeAbortError(signal));
      return;
    }
    const tlsSocket = tls.connect({
      socket,
      host: targetHostname,
      servername: net.isIP(targetHostname) ? undefined : targetHostname,
      rejectUnauthorized: true,
      ...tlsOptions,
    });
    let settled = false;
    const done = (err, s) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      tlsSocket.removeListener('error', onError);
      tlsSocket.removeListener('secureConnect', onSecure);
      if (err) {
        tlsSocket.destroy();
        reject(err);
      } else {
        resolve(s);
      }
    };
    const onAbort = () => done(makeAbortError(signal));
    const onError = (err) => done(err);
    const onSecure = () => done(null, tlsSocket);

    signal?.addEventListener('abort', onAbort, { once: true });
    tlsSocket.once('error', onError);
    tlsSocket.once('secureConnect', onSecure);
  });
}

function toWebHeaders(nodeHeaders) {
  const headers = new Headers();
  for (const [key, val] of Object.entries(nodeHeaders || {})) {
    if (val === undefined) continue;
    if (Array.isArray(val)) {
      for (const item of val) headers.append(key, String(item));
    } else {
      headers.set(key, String(val));
    }
  }
  return headers;
}

function normalizeRequestHeaders(rawHeaders) {
  const out = {};
  if (!rawHeaders) return out;
  if (rawHeaders instanceof Headers) {
    for (const [k, v] of rawHeaders.entries()) out[k] = v;
    return out;
  }
  if (Array.isArray(rawHeaders)) {
    for (const [k, v] of rawHeaders) out[String(k)] = String(v);
    return out;
  }
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v !== undefined) out[k] = String(v);
  }
  return out;
}

async function fetchViaProxy(targetUrl, init, proxy, { tlsOptions = {}, proxyTlsOptions = {} } = {}) {
  const u = targetUrl instanceof URL ? targetUrl : new URL(String(targetUrl));
  const method = String(init?.method || 'GET').toUpperCase();
  const signal = init?.signal;
  const reqHeaders = normalizeRequestHeaders(init?.headers);
  const targetHost = normalizeHost(u.hostname);
  const isHttps = u.protocol === 'https:';
  const targetPort = Number(u.port || (isHttps ? 443 : 80));

  let tunnelSocket = null;
  let isTunneled = false;
  try {
    if (proxy.protocol === 'socks5:') {
      const rawSock = await openSocks5Tunnel(proxy, targetHost, targetPort, { signal });
      tunnelSocket = isHttps
        ? await upgradeTunnelToTls(rawSock, targetHost, { signal, tlsOptions })
        : rawSock;
      isTunneled = true;
    } else if (isHttps) {
      const rawSock = await openHttpConnectTunnel(proxy, targetHost, targetPort, { signal, proxyTlsOptions });
      tunnelSocket = await upgradeTunnelToTls(rawSock, targetHost, { signal, tlsOptions });
      isTunneled = true;
    } else if (proxy.protocol === 'https:') {
      // Connect TLS directly to proxy.host so certificate identity verifies the proxy, not the target Host header.
      tunnelSocket = await connectSocket(proxy, { signal, tlsOptions: proxyTlsOptions });
    }

    return await new Promise((resolve, reject) => {
      if (signal?.aborted) {
        tunnelSocket?.destroy();
        reject(makeAbortError(signal));
        return;
      }

      const hostHeader = u.port ? `${u.hostname}:${u.port}` : u.hostname;
      const headers = {
        Host: hostHeader,
        Connection: 'close',
        ...reqHeaders,
      };
      if (!isTunneled && (proxy.username || proxy.password)) {
        const token = Buffer.from(`${proxy.username}:${proxy.password}`, 'utf8').toString('base64');
        headers['Proxy-Authorization'] = `Basic ${token}`;
      }

      const reqOpts = isTunneled
        ? {
            protocol: 'http:',
            host: u.hostname,
            port: targetPort,
            method,
            path: u.pathname + u.search,
            headers,
            createConnection: () => tunnelSocket,
          }
        : {
            protocol: 'http:',
            host: proxy.host,
            port: proxy.port,
            method,
            path: u.toString(),
            headers,
            ...(tunnelSocket ? { createConnection: () => tunnelSocket } : { agent: false }),
          };

      const req = http.request(reqOpts);
      let settled = false;
      const onAbort = () => {
        const err = makeAbortError(signal);
        req.destroy(err);
        tunnelSocket?.destroy(err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      req.once('error', (err) => {
        signal?.removeEventListener('abort', onAbort);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      req.once('response', (res) => {
        signal?.removeEventListener('abort', onAbort);
        if (signal?.aborted) {
          const err = makeAbortError(signal);
          res.destroy(err);
          req.destroy(err);
          tunnelSocket?.destroy(err);
          if (!settled) {
            settled = true;
            reject(err);
          }
          return;
        }
        settled = true;
        const status = res.statusCode || 502;
        const statusText = res.statusMessage || '';
        const webHeaders = toWebHeaders(res.headers);
        const onBodyAbort = () => {
          const err = makeAbortError(signal);
          res.destroy(err);
          req.destroy(err);
          tunnelSocket?.destroy(err);
        };
        if (signal) {
          signal.addEventListener('abort', onBodyAbort, { once: true });
          const detach = () => signal.removeEventListener('abort', onBodyAbort);
          res.once('end', detach);
          res.once('close', detach);
          res.once('error', detach);
        }

        const isNullBody = method === 'HEAD' || NULL_BODY_STATUSES.has(status);
        const body = isNullBody ? null : Readable.toWeb(res);
        if (isNullBody) res.resume();
        resolve(new Response(body, { status, statusText, headers: webHeaders }));
      });

      if (init?.body !== undefined && init?.body !== null) {
        req.write(init.body);
      }
      req.end();
    });
  } catch (err) {
    tunnelSocket?.destroy();
    throw wrapNetworkError(err);
  }
}

export function createProxyAwareFetch({
  baseFetch = fetch,
  env = process.env,
  platform = process.platform,
  systemProxy = undefined,
  execFileSyncImpl = execFileSync,
  bypassLoopback = true,
  tlsOptions = {},
  proxyTlsOptions = {},
} = {}) {
  return async function proxyAwareFetch(url, init = {}) {
    const proxy = resolveProxyForUrl(url, {
      env,
      platform,
      systemProxy,
      execFileSyncImpl,
      bypassLoopback,
    });
    if (!proxy) {
      return baseFetch(url, init);
    }
    return fetchViaProxy(url, init, proxy, { tlsOptions, proxyTlsOptions });
  };
}

export function buildProxyChildEnv(baseEnv = process.env, {
  targetUrl = 'https://github.com',
  platform = process.platform,
  systemProxy = undefined,
  execFileSyncImpl = execFileSync,
} = {}) {
  if (
    baseEnv?.HTTPS_PROXY ||
    baseEnv?.https_proxy ||
    baseEnv?.ALL_PROXY ||
    baseEnv?.all_proxy
  ) {
    return null;
  }
  const sys = systemProxy !== undefined
    ? systemProxy
    : readMacSystemProxy({ platform, execFileSyncImpl });
  const proxy = resolveProxyForUrl(targetUrl, {
    env: baseEnv,
    platform,
    systemProxy: sys,
    execFileSyncImpl,
  });
  if (!proxy) return null;

  const proxyUrl = proxy.url;
  const exceptions = new Set(['localhost', '127.0.0.1', '::1']);
  for (const item of String(baseEnv?.NO_PROXY || baseEnv?.no_proxy || '').split(',')) {
    const clean = item.trim();
    if (clean) exceptions.add(clean);
  }
  for (const item of (sys?.exceptions || [])) {
    const clean = String(item || '').trim();
    if (clean) exceptions.add(clean);
  }
  const noProxy = [...exceptions].join(',');

  return {
    ...baseEnv,
    HTTPS_PROXY: proxyUrl,
    https_proxy: proxyUrl,
    HTTP_PROXY: proxyUrl,
    http_proxy: proxyUrl,
    ALL_PROXY: proxyUrl,
    all_proxy: proxyUrl,
    NO_PROXY: noProxy,
    no_proxy: noProxy,
  };
}

export const proxyFetch = createProxyAwareFetch();
