import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const base = '/quangamchingoai/';
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'acceptance@example.invalid' };
const state = {
  realm: 'truc_co', totalExp: 125000, _seq: 19, _rev: 19, _updatedAt: 1800000000000,
  inventoryLamps: ['nguyen_thuy_thien_ma'], inventoryArtifacts: ['tao_hoa_ngoc_diep'], inventoryThienDaoPhoi: 2,
};
const contentType = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.webp': 'image/webp' };

function fixtureSession() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const payload = Buffer.from(JSON.stringify({ sub: user.id, session_id: 'upgrade-fixture', exp })).toString('base64url');
  return { user, access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture-refresh', expires_at: exp, expires_in: 3600 };
}

async function seedBrowser(session, state) {
  const ids = Array.from({ length: 36 }, (_, i) => 'upgrade-novel-' + i);
  if (!localStorage.getItem('tcl_library')) {
    const novels = ids.map((id, i) => ({ id, title: 'Truyện kiểm thử ' + i, chapterCount: 18, updatedAt: 1800000000000 }));
    const db = await new Promise((resolve, reject) => {
      const opening = indexedDB.open('thien-co-lau', 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore('novels', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        const chapters = opening.result.createObjectStore('chapters', { keyPath: 'id' });
        chapters.createIndex('novelId', 'novelId');
        chapters.createIndex('novelId_order', ['novelId', 'order']);
      };
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['novels', 'chapters'], 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      for (const novel of novels) {
        tx.objectStore('novels').put(novel);
        for (let order = 1; order <= 18; order++) {
          tx.objectStore('chapters').put({ id: novel.id + '-' + order, novelId: novel.id, order,
            title: 'Chương thử ' + order, content: 'Đây là nội dung tổng hợp. '.repeat(150) });
        }
      }
    });
    db.close();
    localStorage.setItem('tcl_library', JSON.stringify(novels));
    localStorage.setItem('tcl_cultivation_state_v3', JSON.stringify(state));
    localStorage.setItem('cultivation_pending_seconds', '38');
    localStorage.setItem('tcl_cultivation_pending_request', JSON.stringify({
      expectedRev: 50, idempotencyKey: 'unknown-legacy-fixture', sentLocalSeq: 18,
      sentPendingSeconds: 31, payloadState: { ...state, totalExp: 124000, _seq: 18 },
    }));
    localStorage.setItem('tcl_sync_ledger', JSON.stringify({ cultivation: { lastSyncedRev: 50, lastSyncedLocalSeq: 18 } }));
    localStorage.setItem('tcl_progress_' + ids[0], JSON.stringify({ chapterId: ids[0] + '-7', percent: 0.33, updatedAt: 1800000000000 }));
    localStorage.setItem('scroll_pos_' + ids[0] + '_' + ids[0] + '-7', JSON.stringify({ paraIndex: 1, charOffset: 48, time: 1800000000000 }));
    localStorage.setItem('tcl_auto_sync', 'false');
  }
  localStorage.setItem('sb-' + location.hostname.split('.')[0] + '-auth-token', JSON.stringify(session));
}

export async function startUpgradePreview({ host = '127.0.0.1', port = 0, tls } = {}) {
  const builds = { old: path.resolve(here, '../../occ-upgrade-baseline/dist'), new: path.resolve(here, '../dist') };
  let cloud = { rev: 50, updated_at: 1790000000000, state: { ...state, totalExp: 95000, __meta: { pendingSeconds: 12 } } };
  const journal = new Map();
  const writes = [];
  const requests = [];
  const controls = { readFails: false, conflict: false, oldOnline: false };
  const handler = async (req, res) => {
    const url = new URL(req.url, 'http://fixture.invalid');
    const send = (code, type, body) => {
      res.writeHead(code, {
        'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; form-action 'self'",
      });
      res.end(body);
    };
    const json = (code, obj) => send(code, 'application/json', JSON.stringify(obj));
    try {
      if (!controls.oldOnline && url.pathname.startsWith('/mock/rest/') && req.headers.referer?.includes('build=old')) {
        return json(503, { message: 'Client cũ đang ngoại tuyến trong fixture' });
      }
      if (url.pathname === '/mock/auth/v1/token' && req.method === 'POST') {
        requests.push('refresh');
        return json(200, fixtureSession());
      }
      if (url.pathname === '/mock/auth/v1/logout' && req.method === 'POST') return send(204, 'text/plain', '');
      if (url.pathname === '/mock/auth/v1/user' && req.method === 'GET') return json(200, user);
      if (url.pathname === '/mock/rest/v1/cultivation' && req.method === 'GET') {
        requests.push('cultivation');
        if (controls.readFails) return json(503, { message: 'Mất kết nối giả lập' });
        return json(200, req.headers.accept?.includes('vnd.pgrst.object') ? cloud : [cloud]);
      }
      if (url.pathname === '/mock/rest/v1/rpc/sync_cultivation_occ' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 200000) return json(413, {});
        }
        const args = JSON.parse(body);
        writes.push(args.p_idempotency_key);
        if (journal.has(args.p_idempotency_key)) return json(200, { status: 'SUCCESS', rev: journal.get(args.p_idempotency_key), current_cloud_rev: cloud.rev });
        if (controls.conflict || args.p_expected_rev !== cloud.rev) return json(200, { status: 'CONFLICT', current_cloud: cloud });
        cloud = { rev: cloud.rev + 1, updated_at: Date.now(), state: args.p_state };
        journal.set(args.p_idempotency_key, cloud.rev);
        return json(200, { status: 'SUCCESS', rev: cloud.rev });
      }
      if (url.pathname.startsWith('/mock/rest/v1/') && req.method === 'GET') return json(200, []);
      if (url.pathname === '/' || url.pathname === '/seed') {
        const session = fixtureSession();
        if (url.searchParams.has('expire')) session.expires_at = 1;
        return send(200, 'text/html; charset=utf-8', '<meta charset="utf-8"><h1>Thiên Cơ Lâu — dữ liệu tổng hợp</h1><p>Trình duyệt chỉ kết nối mock trên máy này.</p><button id="seed">Khởi tạo dữ liệu thử</button><script>document.querySelector("#seed").onclick=async()=>{await (' + seedBrowser.toString() + ')(' + JSON.stringify(session) + ',' + JSON.stringify(state) + ');location.href="' + base + '?build=old#/sync"}</script>');
      }
      if (url.pathname === base) {
        const build = url.searchParams.get('build') === 'old' ? 'old' : 'new';
        const html = await fs.readFile(path.join(builds[build], 'index.html'), 'utf8');
        const setup = '<script>window.__SUPABASE_URL__=location.origin+"/mock";window.__SUPABASE_ANON_KEY__="fixture-only";window.__ALLOW_LOCAL_SYNC__=true;</script>';
        const links = '<nav style="padding:8px;background:#21212b;color:white"><a href="' + base + '?build=old#/sync">Bản cũ</a> · <a href="' + base + '#/sync">Bản nâng cấp</a> · Dữ liệu tổng hợp</nav>';
        return send(200, 'text/html; charset=utf-8', html.replace('<head>', '<head>' + setup).replace('<body>', '<body>' + links));
      }
      if (url.pathname.startsWith(base)) {
        const relative = decodeURIComponent(url.pathname.slice(base.length));
        for (const dir of Object.values(builds)) {
          const file = path.resolve(dir, relative);
          if (!file.startsWith(dir + path.sep)) continue;
          try { return send(200, contentType[path.extname(file)] || 'application/octet-stream', await fs.readFile(file)); } catch (error) {
            if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
          }
        }
      }
      return send(404, 'text/plain', '');
    } catch {
      return json(500, { message: 'Lỗi fixture' });
    }
  };
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return { server, url: (tls ? 'https://' : 'http://') + host + ':' + server.address().port, base, writes, requests, controls, getCloud: () => cloud };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const preview = await startUpgradePreview({ host: process.argv[2] || '127.0.0.1', port: Number(process.argv[3]) || 4209 });
  console.log('OCC upgrade preview ' + preview.url + '/seed');
}
