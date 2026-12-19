import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApi, normalizeUrl, restoreConnection, verifyAccount } from '../src/lib/api.ts';

let server;
let baseUrl;
const calls = [];
before(async () => {
  server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    calls.push({ method: request.method, path: request.url, token: request.headers['x-api-token'], authorization: request.headers.authorization, csrf: request.headers['x-csrf-token'], cookie: request.headers.cookie, body });
    response.setHeader('Content-Type', 'application/json');
    if (request.headers['x-api-token'] !== undefined) {
      response.writeHead(400).end(JSON.stringify({ detail: 'Unauthorized' }));
    } else if (request.url === '/api/auth/login') {
      const input = JSON.parse(body);
      if (input.username !== 'mobile' || input.password !== 'test-password') {
        response.writeHead(401).end(JSON.stringify({ detail: 'Benutzername oder Passwort falsch.' }));
      } else {
        response.setHeader('Set-Cookie', ['smemo_sid=test-session; HttpOnly; Secure; Path=/', 'smemo_csrf=test-csrf; Secure; Path=/']);
        response.end(JSON.stringify({ ok: true, csrf_token: 'test-csrf' }));
      }
    } else if (request.url === '/api/auth/device/start') {
      response.end(JSON.stringify({
        device_code: 'dc-1', user_code: 'ABCD-EFGH',
        verification_uri: 'http://server/device',
        verification_uri_complete: 'http://server/device?code=ABCD-EFGH',
        expires_in: 600, interval: 5,
      }));
    } else if (request.url === '/api/auth/device/token') {
      const input = JSON.parse(body);
      if (input.device_code === 'dc-1') {
        response.end(JSON.stringify({ status: 'approved', token: 'device-session', user: { username: 'mobile' } }));
      } else {
        response.end(JSON.stringify({ status: 'pending', interval: 5 }));
      }
    } else if (request.headers.authorization !== 'Bearer test-session') {
      response.writeHead(401).end(JSON.stringify({ detail: 'Unauthorized' }));
    } else if (request.url === '/api/auth/logout') {
      response.end(JSON.stringify({ ok: true }));
    } else if (request.url === '/api/sessions') {
      response.end(JSON.stringify({ sessions: [{ id: 'meeting-1', title: 'Test' }] }));
    } else if (request.url === '/api/sessions/meeting-1/analyses') {
      response.writeHead(202).end(JSON.stringify({ id: 'analysis-1', status: 'running' }));
    } else if (request.url === '/api/chat/models') {
      response.end(JSON.stringify({ default_provider: 'local', providers: [{ name: 'local', available: true, models: [{ id: 'llama3.2:3b', capabilities: ['text'], provider: 'local' }] }], capability_labels: { text: 'Text', vision: 'Bilder' } }));
    } else if (request.url === '/api/rag/sources') {
      response.end(JSON.stringify({ retrieval: false, mode: 'auto', sources: [{ id: 'meeting-1', title: 'Test', created_at: '', indexed: false }] }));
    } else if (request.url === '/api/folders' && request.method === 'GET') {
      response.end(JSON.stringify({ folders: [{ id: 'f1', name: 'Team', parent_id: null }] }));
    } else if (request.url === '/api/folders' && request.method === 'POST') {
      response.writeHead(201).end(JSON.stringify({ folder: { id: 'f2', ...JSON.parse(body) } }));
    } else if (request.url === '/api/folders/f1' && request.method === 'PATCH') {
      response.end(JSON.stringify({ folder: { id: 'f1', name: JSON.parse(body).name, parent_id: null } }));
    } else if (request.url === '/api/folders/f1' && request.method === 'DELETE') {
      response.writeHead(204).end();
    } else if (request.url === '/api/sessions/move' && request.method === 'POST') {
      const { ids, folder_id } = JSON.parse(body);
      response.end(JSON.stringify({ moved: ids.length, folder_id }));
    } else if (request.url === '/api/tags') {
      response.end(JSON.stringify({ tags: [{ id: 't1', label: 'Wichtig' }] }));
    } else if (request.url === '/api/uploads' && request.method === 'POST') {
      response.writeHead(201).end(JSON.stringify({ upload_id: 'u1', session_id: 'meeting-1' }));
    } else if (request.url === '/api/uploads/u1' && request.method === 'GET') {
      response.end(JSON.stringify({ upload_id: 'u1', received: 0, size: 10, status: 'open' }));
    } else if (request.url === '/api/uploads/u1/finish' && request.method === 'POST') {
      response.end(JSON.stringify({ session: { id: 'meeting-1' }, segments: [], analyses: [] }));
    } else if (['/api/sessions/s1/tags', '/api/chats/c1/tags'].includes(request.url) && request.method === 'PUT') {
      response.end(JSON.stringify({ tags: JSON.parse(body).tags }));
    } else if (request.url.startsWith('/api/sessions?') && request.method === 'GET') {
      response.end(JSON.stringify({ sessions: [] }));
    } else if (request.url === '/api/profiles') {
      response.end(JSON.stringify({ profiles: [{ id: 'p1', name: 'Anna' }] }));
    } else if (request.url === '/api/sessions/s1/speakers/c1' && request.method === 'PATCH') {
      const input = JSON.parse(body);
      response.end(JSON.stringify({ session: { id: 's1' }, clusters: [{ id: 'c1', profile_id: input.remember ? 'new' : input.profile_id ?? null }] }));
    } else if (request.url === '/api/sessions/s1' && request.method === 'PATCH') {
      response.end(JSON.stringify({ session: { id: 's1' }, segments: [], analyses: [] }));
    } else if (request.url === '/api/chats' && request.method === 'POST') {
      response.writeHead(201).end(JSON.stringify({ chat: { id: 'chat-1', title: 'Neuer Chat', skills: [], message_count: 0, preview: '' } }));
    } else if (request.url === '/api/chats/chat-1/messages' && request.method === 'POST') {
      response.end(JSON.stringify({
        chat: { id: 'chat-1', title: 'Hallo', skills: [], message_count: 2, preview: '' },
        user_message: { id: 'm1', role: 'user', content: 'Hi', attachments: [] },
        assistant_message: { id: 'm2', role: 'assistant', content: 'Hallo!', attachments: [] },
      }));
    } else if (request.url === '/api/chats/chat-1' && request.method === 'DELETE') {
      response.writeHead(204).end();
    } else if (request.url === '/api/chats/chat-1') {
      response.end(JSON.stringify({ chat: { id: 'chat-1', title: 'Test', skills: ['concise'] }, messages: [] }));
    } else {
      response.writeHead(404).end(JSON.stringify({ detail: 'Session nicht gefunden.' }));
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(resolve => server.close(resolve)));

test('the connection check uses the account session only', async () => {
  const result = await createApi({ url: baseUrl, sessionToken: 'test-session' }).verify();
  assert.equal(result.sessions[0].id, 'meeting-1');
  const call = calls.at(-1);
  assert.equal(call.path, '/api/sessions');
  assert.equal(call.token, undefined);
  assert.equal(call.authorization, 'Bearer test-session');
  assert.equal(call.method, 'GET');
});

test('invalid credentials reject the connection', async () => {
  await assert.rejects(createApi({ url: baseUrl, sessionToken: 'wrong' }).verify(), /Anmeldung erforderlich/);
});

test('user login returns a bearer session without retaining the password', async () => {
  const connection = await createApi({ url: baseUrl, sessionToken: 'test-session' }).login({ username: 'mobile', password: 'test-password' });
  assert.equal(calls.at(-1).authorization, undefined);
  assert.equal(calls.at(-1).token, undefined);
  assert.equal(connection.username, 'mobile');
  assert.equal(connection.sessionToken, 'test-session');
  assert.equal(connection.csrfToken, 'test-csrf');
  assert.equal('password' in connection, false);
  await createApi(connection).verify();
  assert.equal(calls.at(-1).authorization, 'Bearer test-session');
  assert.equal(calls.at(-1).cookie, undefined);
  await createApi(connection).analyze('meeting-1', 'summary');
  assert.equal(calls.at(-1).csrf, 'test-csrf');
});

test('migration discards the shared key and keeps sessions only for the same account origin', () => {
  const current = { url: baseUrl, username: 'mobile', sessionToken: 'session', csrfToken: 'csrf' };
  const legacy = JSON.stringify({ ...current, token: 'obsolete', password: 'secret', totp: '123456' });
  assert.deepEqual(restoreConnection(legacy, baseUrl), current);
  assert.deepEqual(restoreConnection(JSON.stringify(current), baseUrl), current);
  assert.deepEqual(restoreConnection(JSON.stringify({ url: baseUrl, token: 'old' }), baseUrl), { url: baseUrl });
  const bridge = JSON.stringify({ ...current, url: 'http://smemo.test:8082' });
  assert.deepEqual(restoreConnection(bridge, 'https://smemo.test'), { url: 'https://smemo.test', username: 'mobile' });
});

test('login submits only the account and optional code, verifies the session and supports logout', async () => {
  const input = { username: ' mobile ', password: 'test-password', totp: ' 123456 ' };
  const current = await verifyAccount({ url: baseUrl }, baseUrl + '/', input);
  const login = calls.at(-2);
  assert.equal(login.path, '/api/auth/login');
  assert.equal(login.authorization, undefined);
  assert.deepEqual(JSON.parse(login.body), { username: 'mobile', password: 'test-password', totp: '123456' });
  assert.deepEqual(current, { url: baseUrl, username: 'mobile', sessionToken: 'test-session', csrfToken: 'test-csrf' });
  assert.equal(calls.at(-1).path, '/api/sessions');
  assert.deepEqual(await verifyAccount(current, baseUrl, { username: 'mobile', password: '' }), current);
  await createApi(current).logout();
  assert.equal(calls.at(-1).path, '/api/auth/logout');
  assert.equal(calls.at(-1).authorization, 'Bearer test-session');
});

test('never forward a session when changing server or account', async () => {
  const current = { url: baseUrl, username: 'mobile', sessionToken: 'test-session' };
  const empty = { username: 'mobile', password: '' };
  const count = calls.length;
  await assert.rejects(verifyAccount(current, 'https://another.test', empty), /Passwort/);
  await assert.rejects(verifyAccount(current, baseUrl, { ...empty, username: 'another' }), /Passwort/);
  await assert.rejects(verifyAccount(current, baseUrl, { ...empty, username: ' ' }), /Benutzernamen/);
  await assert.rejects(verifyAccount({ url: baseUrl }, baseUrl, empty), /Passwort/);
  assert.equal(calls.length, count);
});

test('a 2FA challenge keeps the login prompt instead of reporting an expired session', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ detail: '2FA-Code erforderlich.' }), { status: 401 }));
  await assert.rejects(verifyAccount({ url: baseUrl }, baseUrl, { username: 'mobile', password: 'test' }), /2FA-Code erforderlich/);
});

test('a hardware-key challenge explains the WebAuthn requirement', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({ ok: false, next: 'webauthn' }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  ));
  await assert.rejects(
    createApi({ url: baseUrl }).login({ username: 'mobile', password: 'test-password' }),
    /Hardware-Schlüssel/,
  );
});

test('login explains rate limits', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }));
  await assert.rejects(createApi({ url: baseUrl }).login({ username: 'mobile', password: 'test' }), /warte/);
});

test('failed logins retain the useful server message', async () => {
  await assert.rejects(createApi({ url: baseUrl, sessionToken: 'test-session' }).login({ username: 'mobile', password: 'wrong' }), /Benutzername oder Passwort falsch/);
});

test('credentials are omitted from cookies and never follow redirects', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    return new Response(JSON.stringify({ sessions: [] }));
  });
  await createApi({ url: baseUrl, sessionToken: 'test-session' }).verify();
});

test('native connection failures show a useful message without Java transport details', async t => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('fetch failed: java.net.ConnectException: Failed to connect');
  });
  await assert.rejects(createApi({ url: baseUrl, sessionToken: 'test-session' }).verify(), {
    message: 'Server nicht erreichbar. Adresse und Netzwerkverbindung prüfen.',
  });
});

test('proxy outages show a retryable message and preserve JSON not-found details', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('404 page not found', { status: 404 }));
  await assert.rejects(createApi({ url: baseUrl, sessionToken: 'test-session' }).verify(), /vorübergehend nicht verfügbar/);
});

test('analysis creation uses the existing backend contract', async () => {
  await createApi({ url: baseUrl, sessionToken: 'test-session' }).analyze('meeting-1', 'summary');
  const call = calls.at(-1);
  assert.equal(call.method, 'POST');
  assert.equal(call.path, '/api/sessions/meeting-1/analyses');
  assert.deepEqual(JSON.parse(call.body), { template_key: 'summary' });
});

test('server errors remain visible and path segments are encoded', async () => {
  await assert.rejects(createApi({ url: baseUrl, sessionToken: 'test-session' }).detail('../wrong'), /Session nicht gefunden/);
  assert.equal(calls.at(-1).path, '/api/sessions/..%2Fwrong');
});

test('connection URLs reject credentials, paths, query tokens and unsupported schemes', () => {
  assert.equal(normalizeUrl('  http://127.0.0.1:8080/ '), 'http://127.0.0.1:8080');
  for (const url of ['file:///tmp/private', 'https://user:password@example.org', 'https://example.org/api', 'https://example.org?token=secret', 'invalid']) {
    assert.throws(() => normalizeUrl(url));
  }
});

test('chat creation and messages use the expected backend contract', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const created = await api.createChat({ provider: 'local', model: 'llama3.2:3b' });
  assert.equal(created.chat.id, 'chat-1');
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/chats');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { provider: 'local', model: 'llama3.2:3b' });

  const sent = await api.sendChatMessage('chat-1', { content: 'Hi', attachments: ['a1'] });
  assert.equal(sent.assistant_message.content, 'Hallo!');
  assert.equal(calls.at(-1).path, '/api/chats/chat-1/messages');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { content: 'Hi', attachments: ['a1'] });
});

test('chat models expose capabilities and chat paths are encoded', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const catalog = await api.chatModels();
  assert.equal(catalog.providers[0].models[0].capabilities[0], 'text');
  assert.equal(calls.at(-1).path, '/api/chat/models');

  await api.chat('../wrong').catch(() => {});
  assert.equal(calls.at(-1).path, '/api/chats/..%2Fwrong');
});

test('rag sources and chat context use the expected contract', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const sources = await api.ragSources();
  assert.equal(sources.sources[0].id, 'meeting-1');
  assert.equal(calls.at(-1).path, '/api/rag/sources');
  assert.equal(calls.at(-1).token, undefined);
  assert.equal(calls.at(-1).authorization, 'Bearer test-session');

  await api.updateChat('chat-1', { context_session_ids: ['meeting-1'] });
  assert.equal(calls.at(-1).method, 'PATCH');
  assert.equal(calls.at(-1).path, '/api/chats/chat-1');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { context_session_ids: ['meeting-1'] });

  await api.createChat({ context_session_ids: ['meeting-1'] });
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/chats');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { context_session_ids: ['meeting-1'] });
});

test('tags and favorites use the expected contract', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const tags = await api.tags();
  assert.equal(tags.tags[0].id, 't1');
  assert.equal(calls.at(-1).path, '/api/tags');

  await api.setSessionTags('s1', tags.tags);
  assert.equal(calls.at(-1).method, 'PUT');
  assert.equal(calls.at(-1).path, '/api/sessions/s1/tags');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { tags: [{ label: 'Wichtig' }] });

  await api.setChatTags('c1', tags.tags);
  assert.equal(calls.at(-1).method, 'PUT');
  assert.equal(calls.at(-1).path, '/api/chats/c1/tags');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { tags: [{ label: 'Wichtig' }] });

  await api.sessions({ tag: 't1', favorite: true });
  assert.equal(calls.at(-1).path, '/api/sessions?tag=t1&favorite=1');

  await api.updateSession('s1', { favorite: true });
  assert.equal(calls.at(-1).method, 'PATCH');
  assert.equal(calls.at(-1).path, '/api/sessions/s1');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { favorite: true });
});

test('resumable upload uses the expected contract', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const created = await api.uploadStart({ filename: 'a.wav', size: 10 });
  assert.equal(created.upload_id, 'u1');
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/uploads');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { filename: 'a.wav', size: 10 });

  const status = await api.uploadStatus('u1');
  assert.equal(status.status, 'open');
  assert.equal(calls.at(-1).path, '/api/uploads/u1');

  await api.uploadFinish('u1');
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/uploads/u1/finish');
});

test('folders support nested creation, batch moves and returning to root', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  assert.deepEqual(await api.folders(), { folders: [{ id: 'f1', name: 'Team', parent_id: null }] });
  for (const parent of ['f1', null]) {
    const { folder } = await api.createFolder({ name: ' Projekt ', parent_id: parent });
    assert.deepEqual(folder, { id: 'f2', name: 'Projekt', parent_id: parent });
    const ids = ['s1', 's2'];
    assert.deepEqual(await api.moveSessions(ids, parent), { moved: 2, folder_id: parent });
    assert.deepEqual(JSON.parse(calls.at(-1).body), { ids, folder_id: parent });
  }
});

test('speaker edits require explicit enrollment and never train on a selected profile', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const { profiles } = await api.profiles();
  const update = async options => api.updateSpeaker('s1', 'c1', { label: 'Anna', ...options });
  await update({});
  assert.deepEqual(JSON.parse(calls.at(-1).body), { label: 'Anna', remember: false });
  const enrolled = await update({ remember: true });
  assert.equal(enrolled.clusters[0].profile_id, 'new');
  const linked = await update({ profile_id: profiles[0].id, remember: true });
  assert.equal(linked.clusters[0].profile_id, 'p1');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { label: 'Anna', profile_id: 'p1', remember: false });
});

test('folders and moving sessions use the expected contract', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const folders = await api.folders();
  assert.equal(folders.folders[0].name, 'Team');
  assert.equal(calls.at(-1).path, '/api/folders');

  await api.sessions({ folder: 'root' });
  assert.equal(calls.at(-1).path, '/api/sessions?folder=root');

  const created = await api.createFolder({ name: 'Privat' });
  assert.equal(created.folder.name, 'Privat');
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/folders');

  const renamed = await api.updateFolder('f1', { name: 'Neu' });
  assert.equal(renamed.folder.name, 'Neu');
  assert.equal(calls.at(-1).method, 'PATCH');
  assert.equal(calls.at(-1).path, '/api/folders/f1');

  await api.deleteFolder('f1');
  assert.equal(calls.at(-1).method, 'DELETE');
  assert.equal(calls.at(-1).path, '/api/folders/f1');

  const moved = await api.moveSessions(['s1', 's2'], 'f1');
  assert.equal(moved.moved, 2);
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/sessions/move');
  assert.deepEqual(JSON.parse(calls.at(-1).body), { ids: ['s1', 's2'], folder_id: 'f1' });
});

test('device login uses the RFC 8628 contract without a session', async () => {
  const api = createApi({ url: baseUrl, sessionToken: 'test-session' });
  const started = await api.deviceStart('Smemo mobil');
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/api/auth/device/start');
  assert.equal(calls.at(-1).authorization, undefined);
  assert.deepEqual(JSON.parse(calls.at(-1).body), { client_name: 'Smemo mobil' });
  assert.equal(started.user_code, 'ABCD-EFGH');
  assert.equal(started.verification_uri_complete, 'http://server/device?code=ABCD-EFGH');

  const pending = await api.devicePoll('other');
  assert.equal(calls.at(-1).path, '/api/auth/device/token');
  assert.equal(calls.at(-1).authorization, undefined);
  assert.equal(pending.status, 'pending');

  const approved = await api.devicePoll(started.device_code);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.token, 'device-session');
  assert.equal(approved.user.username, 'mobile');
});

test('certificate transport errors show a precise hint instead of the generic message', async t => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.');
  });
  await assert.rejects(
    createApi({ url: baseUrl, sessionToken: 'test-session' }).verify(),
    /TLS-Zertifikat des Servers wird nicht akzeptiert/,
  );
});

test('hostname mismatches are also reported as a certificate problem', async t => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Hostname smemo.lan not verified against the certificate');
  });
  await assert.rejects(
    createApi({ url: baseUrl, sessionToken: 'test-session' }).verify(),
    /TLS-Zertifikat des Servers wird nicht akzeptiert/,
  );
});
