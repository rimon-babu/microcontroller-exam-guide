import * as pdfjs from './vendor/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const BN = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const LET = { ka: 'ক', kha: 'খ', ga: 'গ', m: 'অঙ্ক' };
const MAIN = '66864';
let book = localStorage.getItem('book') || MAIN;
let data, pin, sec = '', order = 'rep', shown = [];

/* ---------- lock ---------- */
async function fetchData(password, code) {
  const res = await fetch(code === MAIN ? 'data.enc' : `data_${code}.enc`);
  if (!res.ok) throw new Error('load');
  const buf = new Uint8Array(await res.arrayBuffer());
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: buf.slice(0, 16), iterations: 300000 },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(16, 28) }, key, buf.slice(28));
  return JSON.parse(new TextDecoder().decode(plain));
}
function showBook() {
  const main = book === MAIN;
  $('#book').value = book;
  $$('.main').forEach(x => x.hidden = !main);
  $$('.extra').forEach(x => x.hidden = main);
  $('#find').value = '';
  sec = '';
  $$('#fsec button').forEach(x => x.setAttribute('aria-pressed', x.dataset.s === ''));
  list();
}
async function open(password) {
  if (!$(`#book option[value="${book}"]`)) book = MAIN;
  data = await fetchData(password, book);
  pin = password;
  $('#lock').hidden = true;
  $('#app').hidden = false;
  plan();
  showBook();
  route();
}
$('#book').onchange = async e => {
  const code = e.target.value;
  try {
    const next = await fetchData(pin, code);
    if (e.target.value !== code) return;
    data = next;
    book = code;
    localStorage.setItem('book', code);
    current = null;
    showBook();
    history.replaceState(null, '', '#pdf/questions');
    route();
  } catch {
    e.target.value = book;
    alert('বইটি লোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।');
  }
};
$('#lock').addEventListener('submit', async e => {
  e.preventDefault();
  $('#msg').textContent = 'খুলছে…';
  try {
    await open($('#pin').value);
    if ($('#keep').checked) localStorage.setItem('pin', pin);
  } catch (err) {
    $('#msg').textContent = err.name === 'OperationError' ? 'পাসওয়ার্ড মেলেনি। আবার দাও।' : 'লোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।';
  }
});
$('#out').onclick = () => { localStorage.removeItem('pin'); history.replaceState(null, '', location.pathname); location.reload(); };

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
  $$('#ans img[data-f]').forEach(img => {
    img.src = 'data:image/jpeg;base64,' + data.fig[img.dataset.f];
    const box = document.createElement('div');
    box.className = 'fig';
    img.replaceWith(box);
    box.append(img);
    img.onclick = () => img.classList.toggle('big');
  });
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
  : { questions: `Questions_${book}.pdf`, photos: `Photos_${book}.pdf` };
const TITLES = { guide: 'পরীক্ষার গাইড', questions: 'প্রশ্ন তালিকা', book: 'পুরো বই', photos: 'কোন ছবি লাগবে' };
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
    const d = await pdfjs.getDocument({ url: files()[name], password: pin, disableAutoFetch: true, disableStream: true }).promise;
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
  const rows = [['১–২', 'অধ্যায় ৩: 8051-এর গঠন (ব্লক ও পিন ডায়াগ্রাম)'], ['৩', 'অধ্যায় ১ ও ২'], ['৪', 'অধ্যায় ৪: ইনস্ট্রাকশন, অ্যাড্রেসিং মোড'], ['৫', 'অধ্যায় ৫ ও ৬'],
    ['৬', 'অধ্যায় ৭: টাইমার'], ['৭', 'অধ্যায় ৮: সিরিয়াল'], ['৮', 'অধ্যায় ৯: ইন্টারাপ্ট'], ['৯', 'অধ্যায় ১২: মোটর, ADC/DAC, সেন্সর'], ['১০', 'অধ্যায় ১০ ও ১১'],
    ['১১', '৪+ বার আসা সব প্রশ্ন রিভিশন'], ['১২', 'শুধু চিত্র ও প্রোগ্রাম অনুশীলন'], ['১৩–১৪', 'বইয়ের ২০২১ ও ২০২২ প্রশ্নপত্র ঘড়ি ধরে লেখো'], ['১৫', 'ক বিভাগ পুরোটা একবার']];
  $('#v-plan').innerHTML = `<h2>পরীক্ষার ধরন</h2><p>পূর্ণমান ৬০, সময় ৩ ঘণ্টা (২০২২-এর প্রশ্নপত্র অনুযায়ী)</p>
    <table><tr><th>বিভাগ</th><th>প্রশ্ন</th><th>নম্বর</th></tr><tr><td>ক</td><td>১০টি, সব</td><td>১০</td></tr><tr><td>খ</td><td>১০টি, সব</td><td>২০</td></tr><tr><td>গ</td><td>৬টি থেকে ৫টি</td><td>৩০</td></tr></table>
    <h2>১৫ দিনে পড়া</h2><table><tr><th>দিন</th><th>কী পড়বে</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`;
}

/* ---------- routing ---------- */
function route() {
  if (!data) return;
  const [v, arg] = (location.hash.slice(1) || 'pdf/questions').split('/');
  const view = (v === 'plan' && book !== MAIN) ? 'pdf' : ['q', 'pdf', 'plan'].includes(v) ? v : 'pdf';
  for (const x of ['q', 'pdf', 'plan']) $('#v-' + x).hidden = x !== view;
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

const saved = localStorage.getItem('pin');
if (saved) open(saved).catch(() => localStorage.removeItem('pin'));
