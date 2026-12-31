// Service Worker — ארכיון „הרעיון השבועי”
// מטמין את שלד האתר מראש, וכל מה שנטען בזמן שימוש (עלונים, חיפוש,
// תמונות חזית, קבצי PDF) נשמר במטמון runtime — כך מה שנטען עובד אופליין.
// לעדכון: שנו את CACHE_VERSION (המטמונים הישנים יימחקו ב-activate).
'use strict';

const CACHE_VERSION = 'haraayon-v19-2027-01-01d';
const SHELL_CACHE = CACHE_VERSION + '-shell';
const RUNTIME_CACHE = CACHE_VERSION + '-runtime';
const CURRENT_CACHES = [SHELL_CACHE, RUNTIME_CACHE];

// שלד האתר — נטען מראש בהתקנה. catalog.json אופציונלי (אם ייווצר),
// ו-data.json נשמר כגיבוי; כשל באחד מהם לא מפיל את ההתקנה כולה.
const SHELL_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './config.js',
  './favicon.svg',
  './manifest.webmanifest',
  './catalog.json'
];

// קבצי שלד שמתעדכנים מהרשת קודם (כדי לא להיתקע על גרסה ישנה),
// עם נפילה למטמון כשאין רשת.
const NETWORK_FIRST_FILES = new Set([
  '',
  'index.html',
  'style.css',
  'app.js',
  'config.js',
  'manifest.webmanifest',
  'catalog.json',
  'search.json'
]);

// נתיב יחסי לשורש האתר (עובד גם תחת תת-נתיב, למשל GitHub Pages).
function relativePath(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  return url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : url.pathname.replace(/^\//, '');
}

function isCacheable(response) {
  return response && response.ok && response.status === 200;
}

async function putInCache(cacheName, request, response) {
  if (!isCacheable(response)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch (_) { /* מכסת מטמון מלאה לא תפיל תשובת רשת תקינה */ }
}

// רשת קודם, מטמון כגיבוי (לניווט ולקבצי שלד/נתונים שמתעדכנים).
async function networkFirst(request, cacheName, fallbackUrl) {
  try {
    // no-cache: אימות מחדש מול השרת, כדי לא להיתקע על גרסה ישנה ממטמון HTTP
    const response = await fetch(request, { cache: 'no-cache' });
    await putInCache(cacheName, request, response);
    return response;
  } catch (err) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw err;
  }
}

// מטמון קודם, רשת רק בחסר (לתוכן קבוע: חזיתות ו-PDF לפי מזהה עלון).
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await putInCache(cacheName, request, response);
  return response;
}

// מטמון מיד, ועדכון ברקע לפעם הבאה (דפי/נתוני עלונים וחיפוש).
async function staleWhileRevalidate(request, cacheName, event) {
  const cached = await caches.match(request);
  const network = fetch(request)
    .then(async (response) => {
      await putInCache(cacheName, request, response);
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const response = await network;
  if (response) return response;
  throw new Error('offline and not cached: ' + request.url);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // כל קובץ בנפרד: קובץ חסר (למשל catalog.json שטרם נוצר) לא מפיל הכול.
    await Promise.allSettled(SHELL_FILES.map(async (file) => {
      const response = await fetch(file, { cache: 'reload' });
      if (isCacheable(response)) await cache.put(file, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        // רק מטמונים של האתר הזה — לא לגעת במטמוני פרויקטים אחרים באותו origin
        .filter((name) => name.startsWith('haraayon-') && !CURRENT_CACHES.includes(name))
        .map((name) => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  // רק אותו מקור: גופנים חיצוניים, Supabase וכדומה עוברים כרגיל.
  if (url.origin !== self.location.origin) return;

  const rel = relativePath(url);

  // ניווט לדף: רשת קודם, ובאופליין — שלד האתר מהמטמון.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE, './index.html'));
    return;
  }

  // חזיתות וקבצי PDF (base64) — קבועים לפי מזהה העלון: מטמון קודם.
  if (rel.startsWith('covers-b64/') || rel.startsWith('pdfs-b64/')) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
    return;
  }

  // נתוני עלונים ודפי עלון — מטמון מיד ועדכון ברקע.
  if (rel.startsWith('issues/') || rel.startsWith('issue/')) {
    event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE, event));
    return;
  }

  // שלד ונתוני קטלוג/חיפוש/גיבוי — רשת קודם, מטמון באופליין.
  if (NETWORK_FIRST_FILES.has(rel)) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // כל שאר קבצי האתר (favicon וכדומה) — מטמון מיד ועדכון ברקע.
  event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE, event));
});
