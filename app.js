import * as pdfjs from './vendor/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const BN = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const LET = { ka: 'ক', kha: 'খ', ga: 'গ', m: 'অঙ্ক' };
const MAIN = '66864';
let book = localStorage.getItem('book') || MAIN;
const VER = '?v=13';
let home, data, loaded, key, sec = '', order = 'rep', shown = [];

/* ---------- login ---------- */
const bytes = t => new TextEncoder().encode(t);
async function derive(secret, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', bytes(secret), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256));
}
/* the site key needs both the e-mail and the password; neither is written anywhere in the site */
async function siteKey(email, password) {
  const raw = await derive(`${email.trim().toLowerCase()}\n${password}`, bytes('exam-guide-login-v1'), 600000);
  return [...raw].map(x => x.toString(16).padStart(2, '0')).join('');
}
/* a weak connection drops big files: try three times */
async function download(url) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, i > 1 ? { cache: 'reload' } : {});
      if (!res.ok) throw new Error('load');
      return await res.arrayBuffer();
    } catch (err) {
      if (i === 3) throw err;
      await new Promise(done => setTimeout(done, i * 1500));
    }
  }
}
/* a book is kept on this device (still encrypted) so it is downloaded only once; a new version replaces it */
async function kept(file, version) {
  const url = `${file}?h=${version}`;
  const box = await self.caches?.open('books').catch(() => null);
  const hit = await box?.match(url);
  if (hit) return hit.arrayBuffer();
  const buf = await download(url);
  try {
    for (const old of await box?.keys() || []) if (new URL(old.url).pathname.endsWith('/' + file)) await box.delete(old);
    await box?.put(url, new Response(buf.slice(0)));
  } catch { /* storage full or blocked: the book still opens */ }
  return buf;
}
async function fetchJson(file, withKey, version) {
  const buf = new Uint8Array(version ? await kept(file, version) : await download(file + VER));
  const aes = await crypto.subtle.importKey('raw', await derive(withKey, buf.slice(0, 16), 1000), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(16, 28) }, aes, buf.slice(28));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function open(withKey) {
  home = await fetchJson('home.enc', withKey);
  key = withKey;
  $('#lock').hidden = true;
  $('#app').hidden = false;
  cards();
  seedHistory();
  await route();
}
$('#lock').addEventListener('submit', async e => {
  e.preventDefault();
  $('#msg').textContent = 'খুলছে…';
  try {
    const k = await siteKey($('#email').value, $('#pin').value);
    await open(k);
    localStorage.setItem('key', k);
    $('#msg').textContent = '';
  } catch (err) {
    $('#msg').textContent = err.name === 'OperationError' ? 'ইমেইল বা পাসওয়ার্ড মেলেনি। আবার দাও।' : 'লোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।';
  }
});
$('#out').onclick = $('#out2').onclick = () => { localStorage.removeItem('key'); history.replaceState(null, '', location.pathname); location.reload(); };

/* ---------- books ---------- */
const coverOf = b => `<img src="data:image/jpeg;base64,${b.cover}" alt="${b.name} বইয়ের প্রচ্ছদ">`;
const state = b => b.done === b.total ? '<span class="tag ok">সব উত্তর আছে</span>'
  : `<span class="tag wait">উত্তর বাকি ${BN(b.total - b.done)}টি</span>`;
function cards() {
  $('#cards').innerHTML = home.map(b => `<a class="card" href="#info" data-code="${b.code}">${coverOf(b)}
    <div><h2>${b.name}</h2>
    <p>বিষয় কোড ${BN(b.code)} · ${BN(b.sem)}ষ্ঠ সেমিস্টার</p>
    <p>${BN(b.total)}টি প্রশ্ন · ৪+ বার আসা ${BN(b.top)}টি</p>${state(b)}</div></a>`.replace('৪ষ্ঠ', '৪র্থ').replace('৫ষ্ঠ', '৫ম')).join('');
}
$('#cards').onclick = e => {
  const card = e.target.closest('.card');
  if (card) pick(card.dataset.code);
};
function pick(code) {
  book = code;
  localStorage.setItem('book', code);
}
const waiting = b => b.done < b.total;
function info() {
  const b = home.find(x => x.code === book);
  const go = [['pdf/questions', 'প্রশ্ন তালিকা', 'কোন প্রশ্ন কত বার এসেছে'], ['q', 'খুঁজে পড়ো', 'প্রশ্নে চাপ দিয়ে উত্তর দেখো'],
    ...(b.pages ? [['pdf/guide', 'পরীক্ষার গাইড', 'উত্তর ও ডায়াগ্রাম'], ['pdf/book', 'পুরো বই', `${BN(b.pages)} পৃষ্ঠা`]] : []),
    ['plan', 'পরিকল্পনা', 'কোন দিন কী পড়বে'], ['test', 'মডেল টেস্ট', 'বোর্ডের মতো ৫টা প্রশ্নপত্র'], ...(waiting(b) ? [['check', 'ছবি লাগবে', 'ছবি তুলে টিক দাও']] : [])];
  $('#v-info').innerHTML = `<div class="head">${coverOf(b)}<div><h1>${b.name}</h1><p>${b.en}</p>
    <dl><dt>বিষয় কোড</dt><dd>${BN(b.code)}</dd><dt>সেমিস্টার</dt><dd>${BN(b.sem)}</dd><dt>লেখক</dt><dd>${b.authors}</dd></dl>${state(b)}</div></div>
    <h2>প্রশ্নের হিসাব</h2><table><tr>${Object.keys(LET).filter(s => b.sec[s]).map(s => `<th>${LET[s]}</th>`).join('')}<th>মোট</th><th>৪+ বার</th></tr>
    <tr>${Object.keys(LET).filter(s => b.sec[s]).map(s => `<td>${BN(b.sec[s])}</td>`).join('')}<td>${BN(b.total)}</td><td>${BN(b.top)}</td></tr></table>
    <h2>কী দেখবে</h2><div class="go">${go.map(g => `<a href="#${g[0]}"><b>${g[1]}</b><small>${g[2]}</small></a>`).join('')}</div>`;
}
/* load the chosen book's questions once */
async function useBook() {
  if (loaded === book) return;
  const code = book;
  $('#loading').hidden = false;
  let next;
  try {
    next = await fetchJson(code === MAIN ? 'data.enc' : `data_${code}.enc`, key, home.find(x => x.code === code).v);
  } finally {
    $('#loading').hidden = true;
  }
  if (code !== book) return;
  data = next;
  loaded = code;
  current = null;
  const b = home.find(x => x.code === code);
  $('#bookname').textContent = b.name;
  $$('.hasbook').forEach(x => x.hidden = !b.pages);
  $$('.pending').forEach(x => x.hidden = !waiting(b));
  $$('.math').forEach(x => x.hidden = !b.sec.m);
  $('#bookpages').textContent = `${BN(b.pages)} পৃষ্ঠা`;
  $('#find').value = '';
  sec = '';
  $$('#fsec button').forEach(x => x.setAttribute('aria-pressed', x.dataset.s === ''));
  list();
}

/* ---------- questions ---------- */
const chName = n => book === MAIN ? `অধ্যায় ${BN(n)}: ${data.ch[n]}` : data.ch[n];
const badge = q => {
  const n = q.y.length;
  return `<span class="n ${n >= 4 ? 'n3' : n >= 2 ? 'n2' : n ? 'n1' : 'n0'}">${n ? BN(n) + ' বার' : 'সাজে.'}</span>`;
};
function list() {
  const term = $('#find').value.trim().toLowerCase();
  shown = data.q.filter(q => (!sec || q.s === sec) && (!term || (q.q + ' ' + q.a.replace(/<[^>]+>/g, ' ')).toLowerCase().includes(term)));
  shown = [...shown].sort(order === 'rep'
    ? (a, b) => b.y.length - a.y.length || ['ga', 'kha', 'ka', 'm'].indexOf(a.s) - ['ga', 'kha', 'ka', 'm'].indexOf(b.s) || a.ch - b.ch
    : (a, b) => a.ch - b.ch || ['ka', 'kha', 'ga', 'm'].indexOf(a.s) - ['ka', 'kha', 'ga', 'm'].indexOf(b.s) || a.no - b.no);
  let ch = 0;
  $('#list').innerHTML = shown.map(q => {
    const head = order === 'ch' && q.ch !== ch ? `<li class="h">${chName(ch = q.ch)}</li>` : '';
    return `${head}<li><a href="#q/${q.id}" data-id="${q.id}">${badge(q)}<span>${LET[q.s]}-${BN(q.no)}. ${q.q}</span></a></li>`;
  }).join('') || '<li class="h">কোনো প্রশ্ন মেলেনি। অন্য শব্দ দিয়ে খোঁজো।</li>';
}
function figures(root) {
  root.querySelectorAll('img[data-f]').forEach(img => {
    img.src = 'data:image/jpeg;base64,' + data.fig[img.dataset.f];
    const box = document.createElement('div');
    box.className = 'fig';
    img.replaceWith(box);
    box.append(img);
    img.onclick = () => img.classList.toggle('big');
  });
}
function answer(id) {
  let i = shown.findIndex(q => q.id === id);
  const q = i >= 0 ? shown[i] : data.q.find(x => x.id === id) || shown[0];
  if (!q) return;
  i = shown.indexOf(q);
  const prev = shown[i - 1], next = i >= 0 ? shown[i + 1] : null;
  $('#ans').innerHTML = `<a class="back" href="#q">← প্রশ্ন তালিকা</a>
    <div class="meta">${LET[q.s]} বিভাগ · ${chName(q.ch)}</div>
    <h2>${q.q}</h2>
    <div class="meta">${badge(q)} ${q.y.length ? q.y.join(', ') : 'বইয়ের সুপার সাজেশন'}</div>
    <div class="body">${q.a}</div>
    <div class="step">${prev ? `<a href="#q/${prev.id}">← আগেরটা</a>` : '<span></span>'}${next ? `<a href="#q/${next.id}">পরেরটা →</a>` : ''}</div>`;
  figures($('#ans'));
  $('#ans').scrollTop = 0;
  $$('#list a').forEach(a => a.toggleAttribute('aria-current', a.dataset.id === q.id));
}
$('#find').oninput = list;
for (const [box, set] of [['#fsec', b => sec = b.dataset.s], ['#fsort', b => order = b.dataset.o]]) {
  $(box).onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    set(b);
    $$(box + ' button').forEach(x => x.setAttribute('aria-pressed', x === b));
    list();
    $('#list').scrollTop = 0;
  };
}

/* ---------- PDF panel ---------- */
const files = () => book === MAIN
  ? { guide: 'Exam_Guide.pdf', questions: 'Repeated_Questions.pdf', book: 'Book.pdf' }
  : { questions: `Questions_${book}.pdf`, ...(home.find(b => b.code === book).pages ? { guide: `Guide_${book}.pdf`, book: `Book_${book}.pdf` } : {}) };
const TITLES = { guide: 'পরীক্ষার গাইড', questions: 'প্রশ্ন তালিকা', book: 'পুরো বই' };
let backTo = 0, doc, current, zoom = 1, watcher, ticket = 0;

async function showPdf(name) {
  if (name === current) return;
  current = name;
  const mine = ++ticket;
  $('#title').textContent = TITLES[name];
  $('#return').hidden = true;
  $('#pages').innerHTML = '';
  $('#pdfnote').textContent = 'খুলছে…';
  watcher?.disconnect();
  doc?.loadingTask.destroy();
  doc = null;
  try {
    const d = await pdfjs.getDocument({ url: files()[name] + VER, password: key.slice(0, 40), disableAutoFetch: true, disableStream: true }).promise;
    if (mine !== ticket) return d.loadingTask.destroy();
    doc = d;
    $('#pdfnote').textContent = '';
    $('#total').textContent = '/ ' + BN(doc.numPages);
    $('#page').max = doc.numPages;
    await layout(1);
  } catch {
    if (mine !== ticket) return;
    current = null;
    $('#pdfnote').textContent = 'PDF লোড হয়নি। আবার বাটনে চাপ দাও।';
  }
}
async function layout(goTo) {
  const mine = ticket;
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  if (mine !== ticket) return;
  const width = Math.min($('#pages').clientWidth - 16, 860) * zoom;
  watcher?.disconnect();
  $('#pages').innerHTML = '';
  watcher = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? draw(e.target) : clear(e.target)),
    { root: $('#pages'), rootMargin: '900px 0px' });
  for (let n = 1; n <= doc.numPages; n++) {
    const el = document.createElement('div');
    el.className = 'sheet';
    el.dataset.n = n;
    el.style.width = width + 'px';
    el.style.height = width * first.height / first.width + 'px';
    $('#pages').append(el);
    watcher.observe(el);
  }
  jump(goTo);
}
async function draw(el) {
  if (el.dataset.on) return;
  el.dataset.on = 1;
  const d = doc;
  try {
    const page = await d.getPage(+el.dataset.n);
    const scale = el.clientWidth / page.getViewport({ scale: 1 }).width;
    const view = page.getViewport({ scale });
    el.style.height = view.height + 'px';
    const canvas = document.createElement('canvas');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = view.width * dpr;
    canvas.height = view.height * dpr;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: view, transform: [dpr, 0, 0, dpr, 0, 0] }).promise;
    if (!el.dataset.on || d !== doc) return;
    el.replaceChildren(canvas);
    for (const a of await page.getAnnotations()) {
      if (a.subtype !== 'Link' || !a.dest) continue;
      const [x1, y1, x2, y2] = view.convertToViewportRectangle(a.rect);
      const link = document.createElement('a');
      link.href = '#pdf/' + current;
      link.setAttribute('aria-label', 'উত্তরে যাও');
      Object.assign(link.style, { left: Math.min(x1, x2) + 'px', top: Math.min(y1, y2) + 'px', width: Math.abs(x2 - x1) + 'px', height: Math.abs(y2 - y1) + 'px' });
      link.onclick = async e => {
        e.preventDefault();
        const dest = typeof a.dest === 'string' ? await d.getDestination(a.dest) : a.dest;
        const n = await d.getPageIndex(dest[0]) + 1;
        const target = await d.getPage(n);
        const base = target.getViewport({ scale });
        backTo = $('#pages').scrollTop;
        $('#return').hidden = n < +el.dataset.n;
        jump(n, dest[1].name === 'XYZ' && dest[3] != null ? base.convertToViewportPoint(0, dest[3])[1] : 0);
      };
      el.append(link);
    }
  } catch {
    delete el.dataset.on;
  }
}
function clear(el) { delete el.dataset.on; el.replaceChildren(); }
function jump(n, offset = 0) {
  const el = $(`.sheet[data-n="${n}"]`);
  if (!el) return;
  $('#pages').scrollTop = el.offsetTop + offset - 8;
  $('#page').value = n;
}
$('#pages').addEventListener('scroll', () => {
  const mid = $('#pages').scrollTop + $('#pages').clientHeight / 3;
  const el = $$('.sheet').find(s => s.offsetTop + s.offsetHeight > mid);
  if (el && document.activeElement !== $('#page')) $('#page').value = el.dataset.n;
}, { passive: true });
$('#page').onchange = e => jump(Math.max(1, Math.min(+e.target.value || 1, doc?.numPages || 1)));
$('#return').onclick = () => { $('#pages').scrollTop = backTo; $('#return').hidden = true; };
const rezoom = f => { if (!doc) return; const at = +$('#page').value; zoom = Math.max(.6, Math.min(3, zoom * f)); layout(at); };
$('#zi').onclick = () => rezoom(1.3);
$('#zo').onclick = () => rezoom(1 / 1.3);

/* ---------- plan ---------- */
function plan() {
  if (book !== MAIN) {
    $('#v-plan').innerHTML = `<h2>১৫ দিনে পড়া</h2><p>বোর্ডে যে অধ্যায় থেকে বেশি প্রশ্ন এসেছে সেটা আগে।</p>
      <table><tr><th>দিন</th><th>কী পড়বে</th></tr>${data.plan.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`;
    return;
  }
  const rows = [['১–২', 'অধ্যায় ৩: 8051-এর গঠন (ব্লক ও পিন ডায়াগ্রাম)'], ['৩', 'অধ্যায় ১ ও ২'], ['৪', 'অধ্যায় ৪: ইনস্ট্রাকশন, অ্যাড্রেসিং মোড'], ['৫', 'অধ্যায় ৫ ও ৬'],
    ['৬', 'অধ্যায় ৭: টাইমার'], ['৭', 'অধ্যায় ৮: সিরিয়াল'], ['৮', 'অধ্যায় ৯: ইন্টারাপ্ট'], ['৯', 'অধ্যায় ১২: মোটর, ADC/DAC, সেন্সর'], ['১০', 'অধ্যায় ১০ ও ১১'],
    ['১১', '৪+ বার আসা সব প্রশ্ন রিভিশন'], ['১২', 'শুধু চিত্র ও প্রোগ্রাম অনুশীলন'], ['১৩–১৪', 'বইয়ের ২০২১ ও ২০২২ প্রশ্নপত্র ঘড়ি ধরে লেখো'], ['১৫', 'ক বিভাগ পুরোটা একবার']];
  $('#v-plan').innerHTML = `<h2>পরীক্ষার ধরন</h2><p>পূর্ণমান ৬০, সময় ৩ ঘণ্টা (২০২২-এর প্রশ্নপত্র অনুযায়ী)</p>
    <table><tr><th>বিভাগ</th><th>প্রশ্ন</th><th>নম্বর</th></tr><tr><td>ক</td><td>১০টি, সব</td><td>১০</td></tr><tr><td>খ</td><td>১০টি, সব</td><td>২০</td></tr><tr><td>গ</td><td>৬টি থেকে ৫টি</td><td>৩০</td></tr></table>
    <h2>১৫ দিনে পড়া</h2><table><tr><th>দিন</th><th>কী পড়বে</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`;
}

/* ---------- photo checklist (ticks are kept in this browser) ---------- */
const shot = () => new Set(JSON.parse(localStorage.getItem('shot_' + book) || '[]'));
const keep = set => localStorage.setItem('shot_' + book, JSON.stringify([...set]));
let onlyLeft = false;
function checklist() {
  const done = shot();
  const all = data.need.flatMap(c => c.groups.flatMap(g => g.items));
  const count = items => items.filter(n => done.has(n.k)).length;
  const chips = items => items.filter(n => !onlyLeft || !done.has(n.k)).map(n =>
    `<button type="button" class="chip${n.hot ? ' hot' : ''}" data-k="${n.k}" aria-pressed="${done.has(n.k)}">
      <span class="tick"></span><span class="no">${n.t}</span><span><span class="qt">${n.q}</span><small>উত্তর আছে: ${n.where} · বোর্ডে ${BN(n.n)} বার</small></span></button>`).join('');
  const chapters = data.need.map((c, i) => {
    const items = c.groups.flatMap(g => g.items);
    const rows = c.groups.map((g, j) => {
      const inner = chips(g.items);
      return inner ? `<div class="grp"><label><input type="checkbox" data-g="${i}.${j}" ${count(g.items) === g.items.length ? 'checked' : ''}> ${g.name} <small>${BN(count(g.items))}/${BN(g.items.length)}</small></label><div>${inner}</div></div>` : '';
    }).join('');
    return rows ? `<div class="chap${c.imp ? ' imp' : ''}"><h2>অনুশীলনী ${BN(c.ch)} ${c.imp ? '<span class="star">★ খুব দরকারি</span>' : ''} <small>বোর্ডে ${BN(c.times)} বার ·</small> <small>${BN(count(items))}/${BN(items.length)} তোলা হয়েছে</small></h2>${rows}</div>` : '';
  }).join('');
  if (!all.length) {
    $('#v-check').innerHTML = '<h1>কোন কোন ছবি লাগবে</h1><p><b>সব ছবি তোলা হয়ে গেছে।</b> এই বইয়ের সব প্রশ্নের উত্তর দেওয়া আছে।</p>';
    return;
  }
  $('#v-check').innerHTML = `<h1>কোন কোন ছবি লাগবে</h1>
    <p>প্রতিটা প্রশ্নের নিচে লেখা আছে উত্তর কোথায়। সেই পৃষ্ঠার ছবি তোলার পর প্রশ্নটায় চাপ দাও, টিক পড়বে। <b class="hotkey">লাল দাগ</b> দেওয়া প্রশ্ন ৪ বার বা তার বেশি এসেছে।</p>
    <div class="progress"><b>${BN(count(all))} / ${BN(all.length)}</b> তোলা হয়েছে<progress max="${all.length}" value="${count(all)}"></progress>
    <label><input type="checkbox" id="left" ${onlyLeft ? 'checked' : ''}> শুধু বাকিগুলো দেখাও</label></div>
    <p><span class="star">★ খুব দরকারি</span> অধ্যায়: ${data.need.filter(c => c.imp).map(c => BN(c.ch)).join(', ')}। এগুলোতে বেশি মন দাও, ছবিও আগে তোলো।</p>
    ${chapters || '<p><b>সব ছবি তোলা হয়ে গেছে।</b></p>'}`;
}
function redraw(focus) {
  const at = $('#v-check').scrollTop;
  checklist();
  $('#v-check').scrollTop = at;
  if (focus) $(focus)?.focus({ preventScroll: true });
}
$('#v-check').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const done = shot(), k = b.dataset.k;
  done.has(k) ? done.delete(k) : done.add(k);
  keep(done);
  redraw(`.chip[data-k="${k}"]`);
};
$('#v-check').onchange = e => {
  if (e.target.id === 'left') onlyLeft = e.target.checked;
  else {
    const [i, j] = e.target.dataset.g.split('.');
    const done = shot();
    data.need[i].groups[j].items.forEach(n => e.target.checked ? done.add(n.k) : done.delete(n.k));
    keep(done);
  }
  redraw();
};

/* ---------- model test papers (marks and question counts as on the board papers photographed in each book) ---------- */
const PAPER = {
  66864: { full: 60, per: { ka: 1, kha: 2, ga: 6 }, ga: 6 },
  66861: { full: 60, per: { ka: 1, kha: 2, ga: 6 }, ga: 6 },
  66841: { full: 90, per: { ka: 2, kha: 3, ga: 8 }, ga: 7 },
  66853: { full: 90, per: { ka: 2, kha: 3, ga: 8 }, ga: 7 },
};
const SETS = 5, HOURS = 3, PASS = .4;
/* often asked counts most, recent years count a little extra */
const score = q => q.y.length + .5 * q.y.filter(y => parseInt(y) >= 2018).length;
const words = t => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/* five papers with no question repeated: set 1 gets the likeliest ones, and a paper avoids piling up one chapter */
function papers() {
  const f = PAPER[book], sets = Array.from({ length: SETS }, () => ({}));
  for (const [s, count] of [['ka', 10], ['kha', 10], ['ga', f.ga]]) {
    const pool = data.q.filter(q => q.s === s).sort((a, b) => score(b) - score(a) || a.ch - b.ch || a.no - b.no);
    const seen = new Set();
    for (const set of sets) {
      const list = set[s] = [], used = {};
      while (list.length < count && pool.length) {
        let best = 0, top = -Infinity;
        pool.forEach((q, i) => { const v = score(q) - 2 * (used[q.ch] || 0); if (v > top) { top = v; best = i; } });
        const q = pool.splice(best, 1)[0];
        if (seen.has(words(q.q))) continue;
        seen.add(words(q.q));
        used[q.ch] = (used[q.ch] || 0) + 1;
        list.push(q);
      }
      list.sort((a, b) => a.ch - b.ch);
    }
  }
  return sets;
}
let setNo = 0;
const testKey = () => `test_${book}_${setNo}`;
const attempt = () => JSON.parse(localStorage.getItem(testKey()) || '{"marks":{}}');
const save = t => localStorage.setItem(testKey(), JSON.stringify(t));
function total(paper, t) {
  const f = PAPER[book];
  const got = s => paper[s].map(q => (t.marks[q.id] || 0) * f.per[s]);
  return [...got('ka'), ...got('kha'), ...got('ga').sort((a, b) => b - a).slice(0, 5)].reduce((a, b) => a + b, 0);
}
function testView(arg) {
  const f = PAPER[book];
  setNo = +arg >= 1 && +arg <= SETS ? +arg : 0;
  if (!setNo) {
    $('#v-test').innerHTML = `<h1>মডেল টেস্ট</h1>
      <p>বোর্ডের প্রশ্নের মতো ${BN(SETS)}টা প্রশ্নপত্র। পূর্ণমান ${BN(f.full)}, সময় ${BN(HOURS)} ঘণ্টা। কোনো প্রশ্ন দুই সেটে নেই।</p>
      <p><b>সেট ১</b>-এ সবচেয়ে বেশি আসা প্রশ্নগুলো, তাই আগে পড়ে এটা দাও। এটা আগের সালের হিসাব থেকে অনুমান, বোর্ডে হুবহু এগুলোই আসবে তা নিশ্চিত নয়।</p>
      ${data.q.some(q => q.s === 'm') ? '<p>অঙ্ক এই প্রশ্নপত্রে রাখা হয়নি। “খুঁজে পড়ো” থেকে “অঙ্ক” বেছে আলাদা করে অনুশীলন করো।</p>' : ''}
      <div class="go">${Array.from({ length: SETS }, (_, i) => {
        setNo = i + 1;
        const t = attempt();
        return `<a href="#test/${i + 1}"><b>সেট ${BN(i + 1)}</b><small>${t.shown ? `তুমি পেয়েছ ${BN(total(papers()[i], t))} / ${BN(f.full)}` : t.start ? 'চলছে' : 'দেওয়া হয়নি'}</small></a>`;
      }).join('')}</div>`;
    setNo = 0;
    return;
  }
  const paper = papers()[setNo - 1], t = attempt();
  let serial = 0;
  const part = (s, title, count) => `<h2>${title} <small>(মান: ${BN(f.per[s])} × ${BN(count)} = ${BN(f.per[s] * count)})</small></h2>
    <ol class="paper">${paper[s].map(q => `<li value="${++serial}"><p>${q.q}</p>${!t.shown ? '' : `<details><summary>উত্তর দেখো</summary><div class="body">${q.a}</div></details>
      <div class="seg mark" data-id="${q.id}"><span>নিজেকে নম্বর দাও:</span>${[[1, 'পুরো'], [.5, 'অর্ধেক'], [0, 'শূন্য']].map(([v, name]) =>
        `<button type="button" data-v="${v}" aria-pressed="${t.marks[q.id] === v}">${name}</button>`).join('')}</div>`}</li>`).join('')}</ol>`;
  $('#v-test').innerHTML = `<a class="back2" href="#test">← সব সেট</a>
    <h1>${home.find(b => b.code === book).name}</h1>
    <p>মডেল টেস্ট · সেট ${BN(setNo)} · বিষয় কোড ${BN(book)} · সময় ${BN(HOURS)} ঘণ্টা · পূর্ণমান ${BN(f.full)}</p>
    <p>ক ও খ বিভাগের সব প্রশ্নের এবং গ বিভাগের যে কোনো ৫টির উত্তর দাও।</p>
    <div class="progress">${t.shown ? `<b id="score"></b>` : t.start ? '<b>বাকি সময় <span id="clock"></span></b>' : '<button type="button" data-do="start">পরীক্ষা শুরু করো</button>'}
      ${t.shown ? '' : '<button type="button" data-do="show">লেখা শেষ, উত্তর দেখাও</button>'}
      ${t.start || t.shown ? '<button type="button" data-do="reset">আবার দেবো</button>' : ''}</div>
    ${part('ka', 'ক বিভাগ', 10)}${part('kha', 'খ বিভাগ', 10)}${part('ga', 'গ বিভাগ', 5)}`;
  figures($('#v-test'));
  tick();
  result(paper, t);
}
function result(paper, t) {
  if (!$('#score')) return;
  const got = total(paper, t), full = PAPER[book].full, need = Math.ceil(full * PASS);
  $('#score').textContent = `তুমি পেয়েছ ${BN(got)} / ${BN(full)} — ${got >= need ? 'পাস' : `পাসের জন্য আরও ${BN(need - got)} লাগবে`} (পাস নম্বর ${BN(need)} ধরে)`;
}
function tick() {
  const el = $('#clock');
  if (!el) return;
  const left = Math.max(0, attempt().start + HOURS * 3600e3 - Date.now());
  const two = n => String(n).padStart(2, '0');
  el.textContent = left ? BN(`${Math.floor(left / 3600e3)}:${two(Math.floor(left / 60e3) % 60)}:${two(Math.floor(left / 1e3) % 60)}`) : 'শেষ';
}
setInterval(() => { if (setNo && !$('#v-test').hidden) tick(); }, 1000);
$('#v-test').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const t = attempt(), row = b.closest('.mark');
  if (row) {
    t.marks[row.dataset.id] = +b.dataset.v;
    save(t);
    [...row.querySelectorAll('button')].forEach(x => x.setAttribute('aria-pressed', x === b));
    result(papers()[setNo - 1], t);
    return;
  }
  if (b.dataset.do === 'start') t.start = Date.now();
  if (b.dataset.do === 'show') t.shown = true;
  if (b.dataset.do === 'reset') localStorage.removeItem(testKey()); else save(t);
  const at = $('#v-test').scrollTop;
  testView(String(setNo));
  $('#v-test').scrollTop = b.dataset.do === 'start' ? at : 0;
};

/* ---------- routing ---------- */
async function route() {
  if (!key) return;
  const [v, arg] = (location.hash.slice(1) || 'home').split('/');
  const known = ['home', 'info', 'q', 'pdf', 'plan', 'check', 'test'].includes(v) ? v : 'home';
  if (!home.some(b => b.code === book)) book = MAIN;
  if (known !== 'home') {
    try {
      await useBook();
    } catch {
      alert('বইটি লোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।');
      go('#home');
      return;
    }
  }
  const view = known === 'check' && !waiting(home.find(b => b.code === book)) ? 'info' : known;
  for (const x of ['home', 'info', 'q', 'pdf', 'plan', 'check', 'test']) $('#v-' + x).hidden = x !== view;
  $('#app').classList.toggle('home', view === 'home');
  $('nav').hidden = view === 'home';
  if (view === 'home') return;
  if (view === 'info') info();
  if (view === 'plan') plan();
  if (view === 'test') testView(arg);
  if (view === 'check') checklist();
  if (view === 'q') {
    $('#v-q').classList.toggle('reading', !!arg);
    answer(arg || shown[0]?.id);
  }
  const have = files();
  const file = have[arg] ? arg : have[current] ? current : 'questions';
  const at = view === 'pdf' ? 'pdf/' + file : view;
  $$('nav a').forEach(a => a.toggleAttribute('aria-current', a.dataset.v === at));
  if (view === 'pdf') showPdf(file);
}
addEventListener('hashchange', route);

/* Back button: home (0) -> inside a book (1) -> an open answer on a phone (2).
   Moving around at the same level replaces the history entry, so Back goes up, not through every page. */
const level = h => !h || h === '#home' ? 0 : h.startsWith('#q/') && matchMedia('(max-width:760px)').matches ? 2 : 1;
let pending = null;
function go(hash) {
  const now = history.state?.d ?? level(location.hash), to = level(hash);
  if (to < now) {
    pending = hash;
    history.go(to - now);
    return;
  }
  history[to > now ? 'pushState' : 'replaceState']({ d: to }, '', hash);
  route();
}
addEventListener('popstate', () => {
  if (pending === null) return;
  history.replaceState({ d: level(pending) }, '', pending);
  pending = null;
  route();
});
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
/* opened straight on an inner page: put home underneath it */
function seedHistory() {
  const h = location.hash, d = level(h);
  if (history.state || !d) return;
  history.replaceState({ d: 0 }, '', '#home');
  if (d === 2) history.pushState({ d: 1 }, '', '#q');
  history.pushState({ d }, '', h);
}

localStorage.removeItem('pin');
const saved = localStorage.getItem('key');
if (saved) {
  $('#lock').hidden = true;
  open(saved).catch(err => {
    if (err.name === 'OperationError') localStorage.removeItem('key');
    $('#lock').hidden = false;
    $('#msg').textContent = err.name === 'OperationError' ? 'আবার লগ ইন করো।' : 'লোড হয়নি। ইন্টারনেট দেখে পেজটা আবার খোলো।';
  });
}
