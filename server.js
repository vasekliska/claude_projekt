require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'ukoly.json');
const PORT = process.env.PORT || 3000;

function loadTasks() {
  if (!fs.existsSync(DATA_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function saveTasks(tasks) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(tasks, null, 2), 'utf8');
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { reject(new Error('Invalid JSON')); }
    });
  });
}

function sendJSON(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  // Serve index.html
  if (req.method === 'GET' && req.url === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  // GET /tasks — načíst všechny úkoly
  if (req.method === 'GET' && req.url === '/tasks') {
    return sendJSON(res, 200, loadTasks());
  }

  // POST /tasks — přidat úkol
  if (req.method === 'POST' && req.url === '/tasks') {
    const body = await parseBody(req);
    if (!body.text || !body.text.trim()) {
      return sendJSON(res, 400, { error: 'Text úkolu nesmí být prázdný.' });
    }
    const tasks = loadTasks();
    const newTask = {
      id: Date.now(),
      text: body.text.trim(),
      done: false,
      created: new Date().toISOString()
    };
    tasks.push(newTask);
    saveTasks(tasks);
    return sendJSON(res, 201, newTask);
  }

  // PATCH /tasks/:id — přepnout stav hotovo
  const patchMatch = req.url.match(/^\/tasks\/(\d+)$/);
  if (req.method === 'PATCH' && patchMatch) {
    const id = parseInt(patchMatch[1]);
    const tasks = loadTasks();
    const task = tasks.find(t => t.id === id);
    if (!task) return sendJSON(res, 404, { error: 'Úkol nenalezen.' });
    task.done = !task.done;
    saveTasks(tasks);
    return sendJSON(res, 200, task);
  }

  // DELETE /tasks/:id — smazat úkol
  const deleteMatch = req.url.match(/^\/tasks\/(\d+)$/);
  if (req.method === 'DELETE' && deleteMatch) {
    const id = parseInt(deleteMatch[1]);
    let tasks = loadTasks();
    const before = tasks.length;
    tasks = tasks.filter(t => t.id !== id);
    if (tasks.length === before) return sendJSON(res, 404, { error: 'Úkol nenalezen.' });
    saveTasks(tasks);
    return sendJSON(res, 200, { ok: true });
  }

  // POST /send-email — odeslat seznam na email
  if (req.method === 'POST' && req.url === '/send-email') {
    const body = await parseBody(req);
    if (!body.email || !body.email.includes('@')) {
      return sendJSON(res, 400, { error: 'Zadejte platnou emailovou adresu.' });
    }

    const tasks = loadTasks();
    if (tasks.length === 0) {
      return sendJSON(res, 400, { error: 'Seznam úkolů je prázdný.' });
    }

    const done = tasks.filter(t => t.done).length;
    const taskLines = tasks.map(t =>
      `${t.done ? '✅' : '⬜'} ${t.text}`
    ).join('\n');

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    });

    try {
      await transporter.sendMail({
        from: `"Seznam úkolů" <${process.env.EMAIL_USER}>`,
        to: body.email,
        subject: `Seznam úkolů (${done}/${tasks.length} splněno)`,
        text: `Tvůj seznam úkolů:\n\n${taskLines}\n\nSplněno: ${done} z ${tasks.length}`,
        html: `
          <h2>Tvůj seznam úkolů</h2>
          <p style="color:#6b7280">${done} z ${tasks.length} splněno</p>
          <ul style="list-style:none;padding:0">
            ${tasks.map(t => `
              <li style="padding:6px 0;${t.done ? 'color:#9ca3af;text-decoration:line-through' : ''}">
                ${t.done ? '✅' : '⬜'} ${t.text}
              </li>`).join('')}
          </ul>
        `
      });
      return sendJSON(res, 200, { ok: true });
    } catch (err) {
      console.error('Email error:', err.message);
      return sendJSON(res, 500, { error: 'Odeslání se nezdařilo. Zkontrolujte konfiguraci emailu.' });
    }
  }

  sendJSON(res, 404, { error: 'Nenalezeno.' });
});

server.listen(PORT, () => {
  console.log(`Server běží na http://localhost:${PORT}`);
});
