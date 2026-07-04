const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const ENTRIES_FILE = path.join(__dirname, 'data', 'entries.json');

// In-memory session store: sessionId -> userId
const sessions = {};

// ---------- JSON "database" helpers ----------
function readJSON(file) {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    return raw.trim() ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// ---------- Password hashing (scrypt, built into Node) ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const check = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(check, 'hex'));
}

// ---------- Cookie helpers ----------
function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
  });
  return out;
}
function getSessionUserId(req) {
  const cookies = parseCookies(req);
  const sid = cookies.sid;
  return sid && sessions[sid] ? sessions[sid] : null;
}

// ---------- Static file serving ----------
const MIME = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript',
  '.json': 'application/json'
};
function serveStatic(req, res, pathname) {
  let filePath = path.join(__dirname, 'public', pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(path.join(__dirname, 'public'))) {
    res.writeHead(403); res.end('Forbidden'); return true;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(__dirname, 'public', 'index.html');
  }
  const ext = path.extname(filePath);
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(content);
  return true;
}

// ---------- JSON body parsing ----------
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => data += chunk);
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}
function sendJSON(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

// ---------- Route handlers ----------
async function handleRegister(req, res) {
  const { username, password } = await readBody(req);
  if (!username || !password) return sendJSON(res, 400, { error: 'Username and password are required' });
  if (username.trim().length < 3) return sendJSON(res, 400, { error: 'Username must be at least 3 characters' });
  if (password.length < 4) return sendJSON(res, 400, { error: 'Password must be at least 4 characters' });

  const users = readJSON(USERS_FILE);
  if (users.find(u => u.username.toLowerCase() === username.trim().toLowerCase())) {
    return sendJSON(res, 409, { error: 'Username already taken' });
  }

  const newUser = {
    id: Date.now().toString(),
    username: username.trim(),
    password: hashPassword(password),
    createdAt: new Date().toISOString()
  };
  users.push(newUser);
  writeJSON(USERS_FILE, users);
  sendJSON(res, 200, { message: 'Registration successful. Please log in.' });
}

async function handleLogin(req, res) {
  const { username, password } = await readBody(req);
  if (!username || !password) return sendJSON(res, 400, { error: 'Username and password are required' });

  const users = readJSON(USERS_FILE);
  const user = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.password)) {
    return sendJSON(res, 401, { error: 'Invalid username or password' });
  }

  const sid = crypto.randomBytes(24).toString('hex');
  sessions[sid] = user.id;
  res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; Path=/; Max-Age=86400`);
  sendJSON(res, 200, { message: 'Login successful', username: user.username });
}

function handleLogout(req, res) {
  const cookies = parseCookies(req);
  if (cookies.sid) delete sessions[cookies.sid];
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0');
  sendJSON(res, 200, { message: 'Logged out' });
}

function handleMe(req, res) {
  const userId = getSessionUserId(req);
  if (!userId) return sendJSON(res, 200, { loggedIn: false });
  const users = readJSON(USERS_FILE);
  const user = users.find(u => u.id === userId);
  if (!user) return sendJSON(res, 200, { loggedIn: false });
  sendJSON(res, 200, { loggedIn: true, username: user.username });
}

function handleGetEntries(req, res, userId) {
  const entries = readJSON(ENTRIES_FILE)
    .filter(e => e.userId === userId)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  sendJSON(res, 200, entries);
}

async function handleCreateEntry(req, res, userId) {
  const { title, content } = await readBody(req);
  if (!title || !title.trim() || !content || !content.trim()) {
    return sendJSON(res, 400, { error: 'Title and content are required' });
  }
  const entries = readJSON(ENTRIES_FILE);
  const now = new Date().toISOString();
  const newEntry = { id: Date.now().toString(), userId, title: title.trim(), content: content.trim(), createdAt: now, updatedAt: now };
  entries.push(newEntry);
  writeJSON(ENTRIES_FILE, entries);
  sendJSON(res, 201, newEntry);
}

async function handleUpdateEntry(req, res, userId, id) {
  const { title, content } = await readBody(req);
  const entries = readJSON(ENTRIES_FILE);
  const entry = entries.find(e => e.id === id && e.userId === userId);
  if (!entry) return sendJSON(res, 404, { error: 'Entry not found' });
  if (!title || !title.trim() || !content || !content.trim()) {
    return sendJSON(res, 400, { error: 'Title and content are required' });
  }
  entry.title = title.trim();
  entry.content = content.trim();
  entry.updatedAt = new Date().toISOString();
  writeJSON(ENTRIES_FILE, entries);
  sendJSON(res, 200, entry);
}

function handleDeleteEntry(req, res, userId, id) {
  const entries = readJSON(ENTRIES_FILE);
  const index = entries.findIndex(e => e.id === id && e.userId === userId);
  if (index === -1) return sendJSON(res, 404, { error: 'Entry not found' });
  entries.splice(index, 1);
  writeJSON(ENTRIES_FILE, entries);
  sendJSON(res, 200, { message: 'Entry deleted' });
}

// ---------- Main server ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = url.pathname;

    if (pathname === '/api/register' && req.method === 'POST') return await handleRegister(req, res);
    if (pathname === '/api/login' && req.method === 'POST') return await handleLogin(req, res);
    if (pathname === '/api/logout' && req.method === 'POST') return handleLogout(req, res);
    if (pathname === '/api/me' && req.method === 'GET') return handleMe(req, res);

    if (pathname === '/api/entries' && req.method === 'GET') {
      const userId = getSessionUserId(req);
      if (!userId) return sendJSON(res, 401, { error: 'Not logged in' });
      return handleGetEntries(req, res, userId);
    }
    if (pathname === '/api/entries' && req.method === 'POST') {
      const userId = getSessionUserId(req);
      if (!userId) return sendJSON(res, 401, { error: 'Not logged in' });
      return await handleCreateEntry(req, res, userId);
    }
    const entryMatch = pathname.match(/^\/api\/entries\/([^/]+)$/);
    if (entryMatch && req.method === 'PUT') {
      const userId = getSessionUserId(req);
      if (!userId) return sendJSON(res, 401, { error: 'Not logged in' });
      return await handleUpdateEntry(req, res, userId, entryMatch[1]);
    }
    if (entryMatch && req.method === 'DELETE') {
      const userId = getSessionUserId(req);
      if (!userId) return sendJSON(res, 401, { error: 'Not logged in' });
      return handleDeleteEntry(req, res, userId, entryMatch[1]);
    }

    if (req.method === 'GET') return serveStatic(req, res, pathname);

    sendJSON(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJSON(res, 500, { error: 'Server error: ' + err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Personal Diary app running at http://localhost:${PORT}`);
});
