/* Service worker.
   - Phần code (HTML/CSS/JS, manifest): NETWORK-FIRST -> luôn lấy bản mới khi có
     mạng, offline thì dùng bản cache. Nhờ vậy cập nhật hiện ngay, không kẹt bản cũ.
   - Dữ liệu nặng & ít đổi (data/*.json, icons/*): CACHE-FIRST -> nhanh + offline.
   Đổi CACHE (vd v4) mỗi khi muốn dọn sạch cache cũ. */
var CACHE = 'giotot-v3';
var SHELL = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'data/manifest.json', 'data/reference.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
                            .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function cachePut(req, res) {
  if (res && res.ok) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Dữ liệu nặng & ít đổi -> cache-first
  var p = url.pathname;
  var isAsset = p.indexOf('/data/') !== -1 || p.indexOf('/icons/') !== -1;

  if (isAsset) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { return cachePut(req, res); });
      })
    );
  } else {
    // Code / trang -> network-first
    e.respondWith(
      fetch(req).then(function (res) { return cachePut(req, res); })
        .catch(function () {
          return caches.match(req).then(function (hit) {
            return hit || caches.match('index.html');
          });
        })
    );
  }
});
