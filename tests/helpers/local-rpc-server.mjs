import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.sql': 'text/plain; charset=utf-8',
};

function lit(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') return `$json$${JSON.stringify(value)}$json$::jsonb`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

const SIGNATURES = {
  eldy_owner_save: ['p_token', 'p_state', 'p_revision'],
  eldy_owner_load: ['p_token'],
  eldy_create_link: ['p_owner_token', 'p_link_token', 'p_role', 'p_friend_id', 'p_label'],
  eldy_list_links: ['p_owner_token'],
  eldy_revoke_link: ['p_owner_token', 'p_link_id'],
  eldy_family_load: ['p_token'],
  eldy_family_message: ['p_token', 'p_text'],
  eldy_family_decide: ['p_token', 'p_approval_id', 'p_decision'],
  eldy_friend_load: ['p_token'],
  eldy_friend_accept: ['p_token'],
  eldy_friend_message: ['p_token', 'p_text'],
  eldy_friend_respond: ['p_token', 'p_request_id', 'p_answer'],
};

function callRpc(name, body) {
  const keys = SIGNATURES[name];
  if (!keys) throw new Error('unknown rpc');
  const args = keys.map((key) => lit(body[key])).join(', ');
  const query = `select public.${name}(${args})`;
  const raw = execFileSync('sudo', ['-u', 'postgres', 'psql', '-d', 'eldy_test', '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', query], {
    encoding: 'utf8',
  }).trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function startLocalRpc(root) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').pop();
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const data = callRpc(name, body);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify(data));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: String(err.stderr || err.message || err) }));
      }
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      });
      res.end();
      return;
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const full = path.join(root, file);
    if (!full.startsWith(root)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      if (file === 'js/config.js') {
        const port = server.address().port;
        const src = await readFile(full, 'utf8');
        const patched = src
          .replace(/supabaseUrl:\s*'[^']*'/, `supabaseUrl: 'http://127.0.0.1:${port}'`)
          .replace(/supabaseKey:\s*'[^']*'/, "supabaseKey: 'legacy-anon-test-key'");
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        res.end(patched);
        return;
      }
      const buf = await readFile(full);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream' });
      res.end(buf);
    } catch {
      res.writeHead(404);
      res.end('nf');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}
