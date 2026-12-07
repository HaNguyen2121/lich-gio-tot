/* Giờ tốt Dịch lý — front-end tĩnh (đọc docs/data/*.json, chạy offline qua PWA) */
'use strict';

var DICHTUONG = {}, LUCTHU = {}, MANIFEST = {months: []};
var monthCache = {};                 // "YYYY-MM" -> [day,...] (hoặc Promise)
var current = null;                  // kết quả đang hiển thị: {title, days:[{day,gios}]}
var nextCache = null;                // giờ tốt kế tiếp (tính 1 lần)

var THU_VN = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

/* ---------- tiện ích ---------- */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function norm(s) {
  return (s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toUpperCase();
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseIso(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function ymOf(iso) { return iso.slice(0, 7); }
function dmy(iso) { var p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

/* ---------- nạp dữ liệu ---------- */
function loadMonth(ym) {
  if (monthCache[ym]) return Promise.resolve(monthCache[ym]);
  if (MANIFEST.months.indexOf(ym) < 0) return Promise.resolve(null);
  return fetch('data/m/' + ym + '.json').then(function (r) {
    if (!r.ok) throw new Error(ym);
    return r.json();
  }).then(function (days) { monthCache[ym] = days; return days; })
    .catch(function () { return null; });
}

function monthsBetween(tuIso, denIso) {
  var out = [], y = +tuIso.slice(0, 4), m = +tuIso.slice(5, 7);
  var ey = +denIso.slice(0, 4), em = +denIso.slice(5, 7);
  while (y < ey || (y === ey && m <= em)) {
    out.push(y + '-' + pad(m));
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

function daysInRange(tuIso, denIso) {
  var yms = monthsBetween(tuIso, denIso);
  return Promise.all(yms.map(loadMonth)).then(function (lists) {
    var days = [];
    lists.forEach(function (ds) {
      if (!ds) return;
      ds.forEach(function (d) { if (d.d >= tuIso && d.d <= denIso) days.push(d); });
    });
    days.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    return days;
  });
}

/* ---------- giờ Tý = 23h tối hôm trước ---------- */
function hourWindow(dIso, sh) {
  var d = parseIso(dIso), start;
  if (sh === 23) {
    start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 23, 0, 0);
  } else {
    start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), sh, 0, 0);
  }
  return { start: start, end: new Date(start.getTime() + 2 * 3600 * 1000) };
}

/* ---------- giờ tốt kế tiếp thật sự (toàn cục) ---------- */
function nextGoodHour() {
  if (nextCache !== null) return Promise.resolve(nextCache || null);
  var now = new Date();
  var startYm = isoOf(now).slice(0, 7);
  var months = MANIFEST.months.filter(function (ym) { return ym >= startYm; }).slice(0, 8);
  var i = 0;
  function step() {
    if (i >= months.length) { nextCache = false; return Promise.resolve(null); }
    return loadMonth(months[i++]).then(function (days) {
      var cands = [];
      (days || []).forEach(function (day) {
        day.g.forEach(function (g) {
          if (!g.tier) return;
          var w = hourWindow(day.d, g.sh);
          if (w.end > now) cands.push({ day: day, g: g, start: w.start, now: now });
        });
      });
      if (cands.length) {
        cands.sort(function (a, b) { return a.start - b.start; });
        nextCache = cands[0];
        return nextCache;
      }
      return step();
    });
  }
  return step();
}

/* ---------- tìm kiếm ---------- */
function parseQuery(q) {
  return (q || '').split(/[-–—/]/).map(norm).filter(Boolean).slice(0, 2);
}
function matchGio(parts, g) {
  var q1 = norm(g.q1), q2 = norm(g.q2);
  if (parts.length >= 2) return q1 === parts[0] && q2 === parts[1];
  return parts.length > 0 && (parts[0] === q1 || parts[0] === q2);
}

/* ---------- render ---------- */
function queSpan(ten) {
  var key = norm(ten);
  var cls = DICHTUONG[key] ? ' class="qn"' : '';
  return '<span data-que="' + esc(key) + '"' + cls + '>' + esc(ten) + '</span>';
}
function ltSpan(ten) {
  var key = norm(ten);
  var cls = LUCTHU[key] ? ' class="lt"' : '';
  return '<span data-lt="' + esc(key) + '"' + cls + '>' + esc(ten) + '</span>';
}
function renderGio(g, nextKey, dayKey) {
  var cls = (g.tier || 'thuong') + (g.hv ? ' hv' : '');
  if (nextKey && dayKey && (dayKey + '|' + g.chi) === nextKey) cls += ' next';
  var tag = esc(g.cc) + (g.ln ? ' · Ngày ' + esc(g.ln) : '');
  return '<div class="gio ' + cls + '">' +
    '<span class="time">' + esc(g.kg) + '</span>' +
    '<span class="que">' + queSpan(g.q1) + ' – ' + queSpan(g.q2) +
      ' <span class="luc">· ' + ltSpan(g.lt) + '</span></span>' +
    '<span class="tag">' + tag + '</span></div>';
}
function renderDay(day, gios, todayIso, nextKey) {
  var isToday = day.d === todayIso;
  var cls = 'day' + (isToday ? ' today' : '');
  var tag = isToday ? ' <span class="today-tag no-print">HÔM NAY</span>' : '';
  var head = esc(day.thu) + ', ' + dmy(day.d) +
    ' <span class="lunar">· ÂL ' + esc(day.am) + ' · ' + esc(day.cc) + '</span>' + tag;
  var body = gios.map(function (g) { return renderGio(g, nextKey, day.d); }).join('');
  return '<div class="' + cls + '"><div class="head">' + head + '</div>' + body + '</div>';
}

function bannerHtml(nxt) {
  if (!nxt) return '<div class="banner banner-muted no-print">Chưa tìm thấy giờ tốt kế tiếp trong dữ liệu.</div>';
  var g = nxt.g, dang = nxt.start <= nxt.now;
  var tier = g.tier === 'top1' ? 'Top 1' : 'Top 2';
  var khi = dang ? 'Đang trong giờ tốt' : 'Giờ tốt sắp tới';
  var s = nxt.start;
  var when = THU_VN[s.getDay()] + ' ' + pad(s.getDate()) + '/' + pad(s.getMonth() + 1) + ' · ' + esc(g.kg);
  var hv = g.hv ? ' <b>· hào Huyền Vũ (không nên động, hợp cúng kiếng)</b>' : '';
  return '<div class="banner no-print"><span class="lbl">' + khi + '</span> ' +
    when + ' · ' + esc(g.q1) + ' – ' + esc(g.q2) + ' · ' + tier + hv + '</div>';
}

var PRINTER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline>' +
  '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>' +
  '<rect x="6" y="14" width="12" height="8"></rect></svg>';

var LEGEND = '<div class="legend">' +
  '<span><span class="badge top1">Top 1</span> ưu tiên cao</span>' +
  '<span><span class="badge top2">Top 2</span> ưu tiên vừa</span>' +
  '<span><span class="swatch"></span> hào Huyền Vũ · không nên động, hợp cúng kiếng</span></div>';

function showResults(title, dayGroups, nxt, emptyMsg) {
  current = { title: title, days: dayGroups };
  var todayIso = isoOf(new Date());
  var nextKey = nxt ? (nxt.day.d + '|' + nxt.g.chi) : null;
  var daysHtml = dayGroups.length
    ? dayGroups.map(function (x) { return renderDay(x.day, x.gios, todayIso, nextKey); }).join('')
    : '<div class="empty">' + esc(emptyMsg || 'Không có giờ tốt nào phù hợp trong khoảng đã chọn.') + '</div>';

  document.getElementById('results').innerHTML =
    '<div class="restitle" style="font-size:18px;font-weight:700;margin:20px 0 4px">' + esc(title) + '</div>' +
    bannerHtml(nxt) +
    '<div class="toolbar no-print">' +
      '<button class="btn-sm" id="btn-ics">📅 Xuất lịch .ics</button>' +
      '<button class="icon-btn" id="btn-print" title="In / Lưu PDF" aria-label="In / Lưu PDF">' + PRINTER_SVG + '</button>' +
    '</div>' +
    '<div class="filters no-print"><label><input type="checkbox" id="f-hidehv"> Ẩn hào Huyền Vũ</label></div>' +
    LEGEND +
    daysHtml +
    '<div class="note">Nguồn quẻ theo giờ: lich.vutrungu.com.</div>';

  document.getElementById('btn-print').onclick = function () { window.print(); };
  document.getElementById('btn-ics').onclick = downloadIcs;
  var hv = document.getElementById('f-hidehv');
  if (hv) hv.addEventListener('change', applyFilters);
  document.getElementById('err').textContent = '';
}

function applyFilters() {
  var hide = document.getElementById('f-hidehv').checked;
  document.querySelectorAll('#results .day').forEach(function (day) {
    var visible = 0;
    day.querySelectorAll('.gio').forEach(function (g) {
      var h = hide && g.classList.contains('hv');
      g.style.display = h ? 'none' : '';
      if (!h) visible++;
    });
    day.style.display = visible ? '' : 'none';
  });
}

/* ---------- các hành động ---------- */
function rangeTitle(tuIso, denIso) {
  if (tuIso === denIso) return 'Giờ tốt ngày ' + dmy(tuIso);
  var tu = parseIso(tuIso), den = parseIso(denIso);
  var last = new Date(tu.getFullYear(), tu.getMonth() + 1, 0).getDate();
  if (tu.getDate() === 1 && den.getDate() === last &&
      tu.getFullYear() === den.getFullYear() && tu.getMonth() === den.getMonth()) {
    return 'Giờ tốt tháng ' + (tu.getMonth() + 1) + '/' + tu.getFullYear();
  }
  return 'Giờ tốt ' + dmy(tuIso) + ' – ' + dmy(denIso);
}

function showErr(msg) { document.getElementById('err').textContent = msg; }

function doRange(tuIso, denIso) {
  if (tuIso > denIso) { var t = tuIso; tuIso = denIso; denIso = t; }
  if ((parseIso(denIso) - parseIso(tuIso)) / 86400000 > 366) { showErr('Khoảng thời gian tối đa 1 năm.'); return; }
  document.getElementById('results').innerHTML = '<div class="loading">Đang tải…</div>';
  Promise.all([daysInRange(tuIso, denIso), nextGoodHour()]).then(function (res) {
    var days = res[0], nxt = res[1];
    var groups = [];
    days.forEach(function (d) {
      var good = d.g.filter(function (g) { return g.tier; });
      if (good.length) groups.push({ day: d, gios: good });
    });
    showResults(rangeTitle(tuIso, denIso), groups, nxt);
  });
}

function doFind(q, tuIso, denIso) {
  var parts = parseQuery(q);
  if (!parts.length) { showErr("Hãy nhập tên quẻ cần tìm (vd 'Bí - Di' hoặc 'Đỉnh')."); return; }
  if (tuIso > denIso) { var t = tuIso; tuIso = denIso; denIso = t; }
  document.getElementById('results').innerHTML = '<div class="loading">Đang tìm…</div>';
  Promise.all([daysInRange(tuIso, denIso), nextGoodHour()]).then(function (res) {
    var days = res[0], nxt = res[1];
    var groups = [];
    days.forEach(function (d) {
      var hit = d.g.filter(function (g) { return matchGio(parts, g); });
      if (hit.length) groups.push({ day: d, gios: hit });
    });
    var nhan = parts.map(function (p) {
      return p.charAt(0) + p.slice(1).toLowerCase();
    }).join(' – ');
    var title = 'Tìm "' + nhan + '" · ' + dmy(tuIso) + ' – ' + dmy(denIso);
    showResults(title, groups, nxt, 'Không tìm thấy giờ nào khớp "' + q + '" trong khoảng đã chọn.');
  });
}

/* ---------- xuất .ics ---------- */
function icsFold(line) {
  var enc = new TextEncoder(), bytes = enc.encode(line), out = [], dec = new TextDecoder();
  while (bytes.length > 73) {
    var cut = 73;
    while ((bytes[cut] & 0xC0) === 0x80) cut--;
    out.push(dec.decode(bytes.slice(0, cut)));
    var rest = new Uint8Array(bytes.length - cut + 1);
    rest[0] = 0x20; rest.set(bytes.slice(cut), 1); bytes = rest;
  }
  out.push(dec.decode(bytes));
  return out.join('\r\n');
}
function icsEsc(s) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
function icsDt(d) {
  return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' +
    pad(d.getHours()) + pad(d.getMinutes()) + '00';
}
function buildIcs() {
  if (!current) return '';
  var now = new Date();
  var stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' +
    pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + 'Z';
  var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gio tot Dich ly//VI//',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', icsFold('X-WR-CALNAME:' + icsEsc(current.title))];
  current.days.forEach(function (x) {
    var day = x.day;
    x.gios.forEach(function (g) {
      var w = hourWindow(day.d, g.sh);
      var que = g.q1 + ' - ' + g.q2;
      var tier = g.tier === 'top1' ? 'Top 1' : (g.tier === 'top2' ? 'Top 2' : '');
      var summary = g.hv ? ('● ' + que + ' · hào Huyền Vũ (' + tier + ')')
                         : (tier ? (que + ' (' + tier + ')') : que);
      var descArr = ['Ngày ' + day.cc + ' · giờ ' + g.cc, 'Lục thú: ' + g.lt,
        'Loại ngày: ' + g.ln + (tier ? ' · ' + tier : '')];
      if (g.hv) descArr.push('Hào Huyền Vũ: không nên động, hợp cúng kiếng.');
      var uid = day.d + '-' + g.chi + '-' + g.sh + '@giotot';
      ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp, 'DTSTART:' + icsDt(w.start),
       'DTEND:' + icsDt(w.end), icsFold('SUMMARY:' + icsEsc(summary)),
       icsFold('DESCRIPTION:' + icsEsc(descArr.join('\n'))),
       'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY',
       icsFold('DESCRIPTION:' + icsEsc(summary)), 'END:VALARM', 'END:VEVENT'
      ].forEach(function (l) { L.push(l); });
    });
  });
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}
function downloadIcs() {
  var txt = buildIcs();
  if (!txt) return;
  var blob = new Blob([txt], { type: 'text/calendar;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = 'gio-tot.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

/* ---------- tooltip (dịch tượng + lục thú) ---------- */
function setupTooltip() {
  var tip = document.getElementById('tip');
  function moveTip(x, y) {
    var w = tip.offsetWidth, h = tip.offsetHeight, nx = x + 14, ny = y + 16;
    if (nx + w > window.innerWidth - 8) nx = x - w - 14;
    if (ny + h > window.innerHeight - 8) ny = y - h - 16;
    tip.style.left = Math.max(8, nx) + 'px';
    tip.style.top = Math.max(8, ny) + 'px';
  }
  function haoFig(hao) {
    var rows = '';
    for (var i = hao.length - 1; i >= 0; i--) {
      rows += (hao.charAt(i) === '1')
        ? '<div class="hao"><span></span></div>'
        : '<div class="hao"><span></span><span></span></div>';
    }
    return '<div class="hao-fig">' + rows + '</div>';
  }
  function showTip(innerHtml, texts, x, y) {
    tip.innerHTML = innerHtml;
    for (var sel in texts) { var n = tip.querySelector(sel); if (n) n.textContent = texts[sel]; }
    tip.style.display = 'block';
    moveTip(x, y);
  }
  function findTarget(e) {
    if (!e.target.closest) return null;
    var q = e.target.closest('.qn'); if (q) return { type: 'q', el: q };
    var l = e.target.closest('.lt'); if (l) return { type: 'l', el: l };
    return null;
  }
  function showFor(t, x, y) {
    if (t.type === 'q') {
      var d = DICHTUONG[t.el.getAttribute('data-que')]; if (!d) return;
      showTip(haoFig(d.hao) + '<div class="tip-ten"></div><div class="tip-ct"></div><div class="tip-yn"></div>',
        { '.tip-ten': d.ten, '.tip-ct': d.chi_tuong, '.tip-yn': d.y_nghia }, x, y);
    } else {
      var b = LUCTHU[t.el.getAttribute('data-lt')]; if (!b) return;
      showTip('<div class="tip-ten"></div><div class="tip-yn"></div><div class="tip-mau"></div>',
        { '.tip-ten': b.ten + ' — Ngũ hành: ' + b.nguhanh, '.tip-yn': b.y_nghia, '.tip-mau': 'Màu: ' + b.mau }, x, y);
    }
  }
  document.addEventListener('mouseover', function (e) { var t = findTarget(e); if (t) showFor(t, e.clientX, e.clientY); });
  document.addEventListener('mousemove', function (e) {
    if (tip.style.display !== 'block') return;
    if (findTarget(e)) moveTip(e.clientX, e.clientY); else tip.style.display = 'none';
  });
  document.addEventListener('mouseout', function (e) { if (findTarget(e)) tip.style.display = 'none'; });
  // Chạm (điện thoại): chạm vào tên quẻ/lục thú để hiện, chạm chỗ khác để ẩn
  document.addEventListener('click', function (e) {
    var t = findTarget(e);
    if (t) { showFor(t, e.clientX, e.clientY); e.preventDefault(); }
    else if (tip.style.display === 'block') tip.style.display = 'none';
  });
}

/* ---------- chips nhanh ---------- */
function setupChips() {
  var today = new Date();
  var mon = new Date(today); mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  var sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  var first = new Date(today.getFullYear(), today.getMonth(), 1);
  var last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  var p30 = new Date(today); p30.setDate(today.getDate() + 29);
  var presets = [
    ['Hôm nay', today, today], ['Tuần này', mon, sun],
    ['Tháng này', first, last], ['30 ngày tới', today, p30]
  ];
  var box = document.getElementById('chips');
  presets.forEach(function (p) {
    var a = document.createElement('span');
    a.className = 'chip'; a.textContent = p[0];
    a.onclick = function () {
      document.getElementById('r-tu').value = isoOf(p[1]);
      document.getElementById('r-den').value = isoOf(p[2]);
      doRange(isoOf(p[1]), isoOf(p[2]));
    };
    box.appendChild(a);
  });
}

/* ---------- khởi động ---------- */
function init() {
  var today = new Date();
  var first = new Date(today.getFullYear(), today.getMonth(), 1);
  var last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  document.getElementById('r-tu').value = isoOf(first);
  document.getElementById('r-den').value = isoOf(last);
  var p182 = new Date(today); p182.setDate(today.getDate() + 182);
  document.getElementById('f-tu').value = isoOf(today);
  document.getElementById('f-den').value = isoOf(p182);

  document.getElementById('form-range').addEventListener('submit', function (e) {
    e.preventDefault();
    doRange(document.getElementById('r-tu').value, document.getElementById('r-den').value);
  });
  document.getElementById('form-find').addEventListener('submit', function (e) {
    e.preventDefault();
    doFind(document.getElementById('f-q').value,
           document.getElementById('f-tu').value, document.getElementById('f-den').value);
  });

  setupChips();
  setupTooltip();

  Promise.all([
    fetch('data/manifest.json').then(function (r) { return r.json(); }),
    fetch('data/reference.json').then(function (r) { return r.json(); })
  ]).then(function (res) {
    MANIFEST = res[0]; DICHTUONG = res[1].dichtuong; LUCTHU = res[1].lucthu;
    // Không tự hiển thị kết quả — chờ người dùng chọn khoảng/tìm.
  }).catch(function () {
    document.getElementById('results').innerHTML =
      '<div class="empty">Chưa tải được dữ liệu. Kiểm tra kết nối rồi mở lại.</div>';
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
    // Khi service worker mới chiếm quyền -> tự tải lại 1 lần để dùng bản mới nhất
    var reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloaded) return; reloaded = true; window.location.reload();
    });
  }
}

document.addEventListener('DOMContentLoaded', init);
