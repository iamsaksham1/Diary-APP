const authScreen = document.getElementById('auth-screen');
const diaryScreen = document.getElementById('diary-screen');

// ---------- Tab switching ----------
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab + '-form').classList.add('active');
  });
});

// ---------- Helpers ----------
async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function showScreen(screen) {
  [authScreen, diaryScreen].forEach(s => s.classList.remove('active'));
  screen.classList.add('active');
}

function setMsg(el, text, type) {
  el.textContent = text;
  el.className = 'form-msg' + (type ? ' ' + type : '');
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

// ---------- Auth ----------
document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('register-username').value;
  const password = document.getElementById('register-password').value;
  const msg = document.getElementById('register-msg');
  try {
    const data = await api('/api/register', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    setMsg(msg, data.message, 'success');
    e.target.reset();
    setTimeout(() => document.querySelector('.tab-btn[data-tab="login"]').click(), 800);
  } catch (err) {
    setMsg(msg, err.message, 'error');
  }
});

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('login-username').value;
  const password = document.getElementById('login-password').value;
  const msg = document.getElementById('login-msg');
  try {
    const data = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    setMsg(msg, '', '');
    e.target.reset();
    enterDiary(data.username);
  } catch (err) {
    setMsg(msg, err.message, 'error');
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' });
  showScreen(authScreen);
});

// ---------- Diary ----------
let editingId = null;

async function enterDiary(username) {
  document.getElementById('welcome-text').textContent = 'Welcome, ' + username;
  showScreen(diaryScreen);
  await loadEntries();
}

async function loadEntries() {
  const entries = await api('/api/entries');
  const list = document.getElementById('entries-list');
  const empty = document.getElementById('empty-state');
  list.innerHTML = '';

  if (entries.length === 0) {
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  entries.forEach(entry => {
    const card = document.createElement('div');
    card.className = 'entry-card';
    card.innerHTML = `
      <div class="entry-card-header">
        <h3 class="entry-title"></h3>
        <span class="entry-date"></span>
      </div>
      <p class="entry-content"></p>
      <div class="entry-actions">
        <button class="edit-btn">Edit</button>
        <button class="delete-btn">Delete</button>
      </div>
    `;
    card.querySelector('.entry-title').textContent = entry.title;
    card.querySelector('.entry-date').textContent = formatDate(entry.updatedAt);
    card.querySelector('.entry-content').textContent = entry.content;

    card.querySelector('.edit-btn').addEventListener('click', () => startEdit(entry));
    card.querySelector('.delete-btn').addEventListener('click', () => deleteEntry(entry.id));

    list.appendChild(card);
  });
}

function startEdit(entry) {
  editingId = entry.id;
  document.getElementById('entry-id').value = entry.id;
  document.getElementById('entry-title').value = entry.title;
  document.getElementById('entry-content').value = entry.content;
  document.getElementById('entry-submit-btn').textContent = 'Update entry';
  document.getElementById('cancel-edit-btn').style.display = 'inline-block';
  document.getElementById('entry-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetForm() {
  editingId = null;
  document.getElementById('entry-form').reset();
  document.getElementById('entry-id').value = '';
  document.getElementById('entry-submit-btn').textContent = 'Save entry';
  document.getElementById('cancel-edit-btn').style.display = 'none';
}

document.getElementById('cancel-edit-btn').addEventListener('click', resetForm);

document.getElementById('entry-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('entry-title').value;
  const content = document.getElementById('entry-content').value;
  const msg = document.getElementById('entry-msg');

  try {
    if (editingId) {
      await api('/api/entries/' + editingId, {
        method: 'PUT',
        body: JSON.stringify({ title, content })
      });
    } else {
      await api('/api/entries', {
        method: 'POST',
        body: JSON.stringify({ title, content })
      });
    }
    setMsg(msg, '', '');
    resetForm();
    await loadEntries();
  } catch (err) {
    setMsg(msg, err.message, 'error');
  }
});

async function deleteEntry(id) {
  if (!confirm('Delete this entry? This cannot be undone.')) return;
  await api('/api/entries/' + id, { method: 'DELETE' });
  if (editingId === id) resetForm();
  await loadEntries();
}

// ---------- Initial load: check session ----------
(async function init() {
  try {
    const data = await api('/api/me');
    if (data.loggedIn) {
      await enterDiary(data.username);
    } else {
      showScreen(authScreen);
    }
  } catch {
    showScreen(authScreen);
  }
})();
