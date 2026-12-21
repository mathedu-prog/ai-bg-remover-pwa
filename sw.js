/* =====================================================================
 * sw.js — AI 智慧去背 Service Worker
 *
 * 快取策略總覽：
 *   1. 頁面導覽（navigate）        → Network First（網路優先，離線退回快取）
 *   2. 同源靜態資源               → Stale-While-Revalidate（先回快取、背景更新）
 *   3. AI 引擎 / 模型 / WASM      → Cache First（快取優先，首次下載後可完全離線）
 *
 * 版本規則：每次更新任何檔案，都必須遞增下方 VERSION，
 *          已安裝的使用者才會收到「有新版本可用」提示。
 *
 * 注意：AI 模型快取（MODEL_CACHE）刻意「不」綁定 VERSION，
 *       否則每次發版都會讓使用者重新下載數十 MB 的模型。
 * ===================================================================== */

const VERSION = 'v1.0.0';                       // ← 每次更新務必遞增
const APP_PREFIX = 'ai-bg-remover';
const STATIC_CACHE = `${APP_PREFIX}-static-${VERSION}`;
const MODEL_CACHE = `${APP_PREFIX}-model-v1`;   // 模型快取：獨立、跨版本保留（需與 index.html 內的名稱一致）

// 安裝時預先快取的核心檔案（皆為相對路徑，相容 GitHub Pages 子路徑）
const CORE_ASSETS = [
  './',
  './index.html',
  './install.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon-32.png',
];

// 判斷是否為「AI 引擎 / 模型 / WASM」相關請求 → 走 Cache First
const MODEL_HOSTS = ['staticimgly.com', 'cdn.jsdelivr.net', 'esm.sh', 'huggingface.co', 'cdn-lfs.huggingface.co', 'unpkg.com'];
function isModelRequest(url) {
  if (/\.(onnx|wasm|ort)(\?.*)?$/i.test(url.pathname)) return true;
  if (url.hostname === 'staticimgly.com') return true;
  if (MODEL_HOSTS.includes(url.hostname) && /background-removal|onnxruntime|transformers|RMBG/i.test(url.pathname)) return true;
  return false;
}

// ---------------------------------------------------------------------
// install：預先快取核心檔案（逐一加入，單一檔案失敗不致使整體安裝失敗）
// ---------------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await Promise.all(
        CORE_ASSETS.map(async (url) => {
          try {
            // cache: 'reload' 確保取得最新版本，不吃到瀏覽器 HTTP 快取
            await cache.add(new Request(url, { cache: 'reload' }));
          } catch (err) {
            console.warn('[SW] 預快取失敗：', url, err);
          }
        })
      );
      // 不在此處 skipWaiting：交由使用者在「有新版本可用」提示中點擊後才切換
    })()
  );
});

// ---------------------------------------------------------------------
// activate：清除舊版靜態快取，保留目前版本與模型快取
// ---------------------------------------------------------------------
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(APP_PREFIX) && k !== STATIC_CACHE && k !== MODEL_CACHE)
          .map((k) => caches.delete(k))
      );
      if (self.registration.navigationPreload) {
        try { await self.registration.navigationPreload.enable(); } catch (_) { /* 忽略 */ }
      }
      await self.clients.claim();
    })()
  );
});

// ---------------------------------------------------------------------
// message：接收頁面指令
//   "SKIP_WAITING"  → 立即啟用新版 SW
//   "GET_VERSION"   → 回報目前版本（透過 MessageChannel 的 port 回覆）
//   "CLEAR_MODEL_CACHE" → 清除 AI 模型快取
// ---------------------------------------------------------------------
self.addEventListener('message', (event) => {
  const data = event.data;
  const type = typeof data === 'string' ? data : data && data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (type === 'GET_VERSION') {
    if (event.ports && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
  } else if (type === 'CLEAR_MODEL_CACHE') {
    event.waitUntil(
      caches.delete(MODEL_CACHE).then((ok) => {
        if (event.ports && event.ports[0]) event.ports[0].postMessage({ cleared: ok });
      })
    );
  }
});

// ---------------------------------------------------------------------
// fetch：依請求類型分流
// ---------------------------------------------------------------------
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Range 請求（例如影音）不處理，交還瀏覽器
  if (req.headers.has('range')) return;

  // 1) AI 模型 / 引擎 / WASM → Cache First
  if (isModelRequest(url)) {
    event.respondWith(cacheFirst(req, MODEL_CACHE));
    return;
  }

  // 2) 頁面導覽 → Network First
  if (req.mode === 'navigate') {
    event.respondWith(networkFirstNavigate(event));
    return;
  }

  // 3) 同源靜態資源 → Stale-While-Revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(event, STATIC_CACHE));
    return;
  }
  // 其他跨站請求：不介入，由瀏覽器自行處理
});

// 只快取成功且可讀的回應（避免把 opaque 或錯誤回應塞進快取）
function cacheable(res) {
  return res && (res.ok || res.type === 'cors') && res.status !== 206;
}

// Cache First：先找快取，沒有才連網並寫入快取
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (cacheable(res)) {
    try { await cache.put(req, res.clone()); } catch (err) { console.warn('[SW] 模型快取寫入失敗（可能空間不足）', err); }
  }
  return res;
}

// Network First：優先連網（含 navigationPreload），失敗則退回快取，最後退回首頁
async function networkFirstNavigate(event) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const preload = event.preloadResponse ? await event.preloadResponse : null;
    const res = preload || (await fetch(event.request));
    if (cacheable(res)) cache.put(event.request, res.clone()).catch(() => {});
    return res;
  } catch (_) {
    const hit =
      (await cache.match(event.request, { ignoreSearch: true })) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./'));
    if (hit) return hit;
    return new Response('目前離線，且尚未快取此頁面。', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

// Stale-While-Revalidate：立即回快取，同時背景更新
async function staleWhileRevalidate(event, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request);
  const network = fetch(event.request)
    .then((res) => {
      if (cacheable(res)) cache.put(event.request, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => null);
  if (hit) {
    event.waitUntil(network); // 讓背景更新在回應後仍能完成
    return hit;
  }
  const res = await network;
  return res || new Response('', { status: 504, statusText: 'Offline' });
}
