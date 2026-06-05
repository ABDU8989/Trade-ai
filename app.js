/* ═══════════════════════════════════════════════════
   منصة التداول المحلية — app.js
═══════════════════════════════════════════════════ */

const STATE = {
  stocks: [],
  selected: null,
  side: 'buy',       // 'buy' | 'sell'
  quantity: 100,
  portfolio: {
    cash: 250000,
    positions: {}     // { code: { qty, avgCost } }
  },
  priceHistory: {},   // { code: [prices] }
  period: '1D',
};

/* ── Helper ── */
const fmt  = (n, d=2) => n.toLocaleString('ar-SA', { minimumFractionDigits: d, maximumFractionDigits: d });
const sign = (n)      => n >= 0 ? '+' : '';
const $    = (id)     => document.getElementById(id);

/* ─────────────────────────────────────
   1. Generate Simulated Price History
───────────────────────────────────── */
function generateHistory(basePrice, points = 60, volatility = 0.012) {
  const arr = [];
  let p = basePrice * (0.94 + Math.random() * 0.06);
  for (let i = 0; i < points; i++) {
    p = p * (1 + (Math.random() - 0.499) * volatility);
    arr.push(+p.toFixed(2));
  }
  arr.push(basePrice); // end at current price
  return arr;
}

/* ─────────────────────────────────────
   2. Load Stocks
───────────────────────────────────── */
async function loadStocks() {
  try {
    const res = await fetch('./data/stocks.json');
    STATE.stocks = await res.json();
  } catch {
    // fallback if file:// protocol
    STATE.stocks = [
      { symbol:"أرامكو", code:"2222", price:32.10, change:0.45, changePct:1.42, volume:4820000, high:32.50, low:31.80, open:31.90 },
      { symbol:"سابك",   code:"2010", price:98.60, change:-1.20, changePct:-1.20, volume:1230000, high:99.90, low:98.20, open:99.70 },
      { symbol:"الراجحي",code:"1120", price:87.30, change:2.10, changePct:2.47, volume:2900000, high:88.00, low:85.50, open:85.60 },
      { symbol:"stc",    code:"7010", price:105.0, change:-0.60, changePct:-0.57, volume:980000, high:106.20, low:104.50, open:105.60 },
      { symbol:"أكوا باور",code:"2082",price:67.80, change:1.30, changePct:1.96, volume:540000, high:68.20, low:66.90, open:66.90 },
      { symbol:"بنك الأهلي",code:"1180",price:43.20,change:0.80,changePct:1.89, volume:3100000, high:43.50, low:42.40, open:42.50 },
      { symbol:"معادن",  code:"1211", price:55.70, change:-0.90,changePct:-1.59,volume:1750000, high:56.80, low:55.50, open:56.60 },
      { symbol:"زين السعودية",code:"7030",price:11.84,change:0.12,changePct:1.02,volume:8200000,high:11.90,low:11.70,open:11.74},
    ];
  }

  STATE.stocks.forEach(s => {
    STATE.priceHistory[s.code] = generateHistory(s.price, 80);
  });

  buildWatchlist();
  selectStock(STATE.stocks[0]);
  startLiveFeed();
}

/* ─────────────────────────────────────
   3. Watchlist
───────────────────────────────────── */
function buildWatchlist() {
  const list = $('watchlist');
  list.innerHTML = '';
  STATE.stocks.forEach(s => {
    const div = document.createElement('div');
    div.className = 'watchlist-item';
    div.id = `wi-${s.code}`;
    div.innerHTML = `
      <div class="wi-left">
        <span class="wi-name">${s.symbol}</span>
        <span class="wi-code">${s.code}</span>
      </div>
      <div class="wi-right">
        <span class="wi-price" id="wip-${s.code}">${fmt(s.price)}</span>
        <span class="wi-chg ${s.changePct>=0?'up':'dn'}" id="wic-${s.code}">
          ${sign(s.changePct)}${fmt(s.changePct)}%
        </span>
      </div>`;
    div.addEventListener('click', () => selectStock(s));
    list.appendChild(div);
  });
}

/* ─────────────────────────────────────
   4. Select Stock
───────────────────────────────────── */
function selectStock(s) {
  STATE.selected = s;

  // active highlight
  document.querySelectorAll('.watchlist-item').forEach(el => el.classList.remove('active'));
  const el = $(`wi-${s.code}`);
  if (el) el.classList.add('active');

  // header
  $('stock-name').textContent  = s.symbol;
  $('stock-code').textContent  = `رمز: ${s.code} | تداول السعودي`;
  $('big-price').textContent   = fmt(s.price);
  $('big-change').textContent  = `${sign(s.change)}${fmt(s.change)}`;
  $('big-pct').textContent     = `(${sign(s.changePct)}${fmt(s.changePct)}%)`;
  const updown = s.changePct >= 0;
  $('big-change').className = updown ? 'badge-up' : 'badge-dn';
  $('big-pct').className    = updown ? 'badge-up' : 'badge-dn';

  // stats
  $('stat-open').textContent   = fmt(s.open);
  $('stat-high').textContent   = fmt(s.high);
  $('stat-low').textContent    = fmt(s.low);
  $('stat-vol').textContent    = (s.volume / 1e6).toFixed(2) + ' م';

  // ticker info
  $('order-stock-name').textContent = s.symbol;

  drawChart();
  buildOrderBook(s);
  updateTotal();
}

/* ─────────────────────────────────────
   5. Canvas Chart
───────────────────────────────────── */
function drawChart() {
  const s = STATE.selected;
  if (!s) return;

  const canvas = $('priceChart');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W   = canvas.parentElement.clientWidth - 32;
  const H   = 200;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width  = W + 'px';
  canvas.style.height = H + 'px';
  ctx.scale(dpr, dpr);

  const data   = STATE.priceHistory[s.code] || [];
  const minP   = Math.min(...data) * 0.998;
  const maxP   = Math.max(...data) * 1.002;
  const range  = maxP - minP;
  const pad    = { t: 10, b: 24, l: 8, r: 48 };
  const W2     = W - pad.l - pad.r;
  const H2     = H - pad.t - pad.b;

  ctx.clearRect(0, 0, W, H);

  const px = (i) => pad.l + (i / (data.length - 1)) * W2;
  const py = (v) => pad.t + H2 - ((v - minP) / range) * H2;

  const isUp = data[data.length - 1] >= data[0];
  const color = isUp ? '#1fba74' : '#e84040';

  // grid lines
  ctx.strokeStyle = '#1e2d3d';
  ctx.lineWidth   = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (i / 4) * H2;
    ctx.beginPath();
    ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + W2, y);
    ctx.stroke();
    const val = maxP - (i / 4) * range;
    ctx.fillStyle = '#3d5568';
    ctx.font      = '10px IBM Plex Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(val.toFixed(2), W2 + pad.l + 6, y + 4);
  }

  // fill gradient
  const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + H2);
  grad.addColorStop(0, isUp ? 'rgba(31,186,116,0.25)' : 'rgba(232,64,64,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');

  ctx.beginPath();
  ctx.moveTo(px(0), py(data[0]));
  data.forEach((v, i) => { if (i > 0) ctx.lineTo(px(i), py(v)); });
  ctx.lineTo(px(data.length - 1), pad.t + H2);
  ctx.lineTo(px(0), pad.t + H2);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // line
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth   = 2;
  ctx.lineJoin    = 'round';
  ctx.moveTo(px(0), py(data[0]));
  data.forEach((v, i) => { if (i > 0) ctx.lineTo(px(i), py(v)); });
  ctx.stroke();

  // time labels
  const labels = ['09:30','10:00','10:30','11:00','11:30','12:00'];
  ctx.fillStyle = '#3d5568';
  ctx.font      = '10px Tajawal, sans-serif';
  ctx.textAlign = 'center';
  labels.forEach((lbl, i) => {
    const x = pad.l + (i / (labels.length - 1)) * W2;
    ctx.fillText(lbl, x, H - 4);
  });
}

/* ─────────────────────────────────────
   6. Order Book
───────────────────────────────────── */
function buildOrderBook(s) {
  const buyEl  = $('ob-buys');
  const sellEl = $('ob-sells');
  buyEl.innerHTML = '';
  sellEl.innerHTML = '';

  const maxVol = 8000;

  for (let i = 0; i < 7; i++) {
    const spread  = s.price * 0.002;
    const bPrice  = +(s.price - spread * (i + 0.3 + Math.random() * 0.5)).toFixed(2);
    const sPrice  = +(s.price + spread * (i + 0.3 + Math.random() * 0.5)).toFixed(2);
    const bVol    = Math.round(500 + Math.random() * 7500);
    const sVol    = Math.round(500 + Math.random() * 7500);
    const bTotal  = +(bPrice * bVol / 1000).toFixed(1);
    const sTotal  = +(sPrice * sVol / 1000).toFixed(1);
    const bPct    = (bVol / maxVol * 100).toFixed(0);
    const sPct    = (sVol / maxVol * 100).toFixed(0);

    buyEl.innerHTML += `
      <div class="ob-row ob-buy">
        <div class="ob-bar" style="width:${bPct}%"></div>
        <span class="price">${fmt(bPrice)}</span>
        <span>${bVol.toLocaleString('ar-SA')}</span>
        <span>${bTotal}k</span>
      </div>`;

    sellEl.innerHTML += `
      <div class="ob-row ob-sell">
        <div class="ob-bar" style="width:${sPct}%"></div>
        <span class="price">${fmt(sPrice)}</span>
        <span>${sVol.toLocaleString('ar-SA')}</span>
        <span>${sTotal}k</span>
      </div>`;
  }
}

/* ─────────────────────────────────────
   7. Order Form
───────────────────────────────────── */
function updateTotal() {
  const s = STATE.selected;
  if (!s) return;
  const total = s.price * STATE.quantity;
  $('order-total').textContent = fmt(total) + ' ر.س';
  $('order-qty-input').value   = STATE.quantity;
}

function setQty(n) {
  STATE.quantity = Math.max(1, n);
  updateTotal();
}

function setSide(side) {
  STATE.side = side;
  const buyTab  = $('tab-buy');
  const sellTab = $('tab-sell');
  const btn     = $('btn-execute');

  if (side === 'buy') {
    buyTab.className  = 'order-tab buy-active';
    sellTab.className = 'order-tab';
    btn.className     = 'btn-order buy';
    btn.textContent   = `شراء ${STATE.selected?.symbol || ''}`;
  } else {
    sellTab.className = 'order-tab sell-active';
    buyTab.className  = 'order-tab';
    btn.className     = 'btn-order sell';
    btn.textContent   = `بيع ${STATE.selected?.symbol || ''}`;
  }
}

function executeOrder() {
  const s   = STATE.selected;
  if (!s) return;
  const qty   = STATE.quantity;
  const total = s.price * qty;
  const p     = STATE.portfolio;

  if (STATE.side === 'buy') {
    if (p.cash < total) { notify('رصيد غير كافٍ لإتمام الصفقة', 'error'); return; }
    p.cash -= total;
    if (!p.positions[s.code]) p.positions[s.code] = { qty: 0, avgCost: 0, name: s.symbol };
    const pos = p.positions[s.code];
    pos.avgCost = (pos.avgCost * pos.qty + s.price * qty) / (pos.qty + qty);
    pos.qty    += qty;
    notify(`✓ تم شراء ${qty} سهم من ${s.symbol} بسعر ${fmt(s.price)}`, 'success');
  } else {
    const pos = p.positions[s.code];
    if (!pos || pos.qty < qty) { notify('لا توجد أسهم كافية للبيع', 'error'); return; }
    p.cash    += total;
    pos.qty   -= qty;
    if (pos.qty === 0) delete p.positions[s.code];
    notify(`✓ تم بيع ${qty} سهم من ${s.symbol} بسعر ${fmt(s.price)}`, 'success');
  }

  renderPortfolio();
}

/* ─────────────────────────────────────
   8. Portfolio
───────────────────────────────────── */
function renderPortfolio() {
  const p       = STATE.portfolio;
  const pos     = p.positions;
  const codes   = Object.keys(pos);
  let totalVal  = p.cash;
  let totalCost = p.cash;

  codes.forEach(code => {
    const stock = STATE.stocks.find(s => s.code === code);
    if (!stock) return;
    totalVal  += stock.price * pos[code].qty;
    totalCost += pos[code].avgCost * pos[code].qty;
  });

  const pnl    = totalVal - totalCost;
  const pnlPct = totalCost > 0 ? (pnl / totalCost * 100) : 0;

  $('port-value').textContent = fmt(totalVal) + ' ر.س';
  $('port-cash').textContent  = fmt(p.cash) + ' ر.س';
  $('port-pnl').textContent   = `${sign(pnl)}${fmt(pnl)} ر.س (${sign(pnlPct)}${fmt(pnlPct)}%)`;
  $('port-pnl').className     = 'ps-sub ' + (pnl >= 0 ? 'badge-up' : 'badge-dn');

  const posEl = $('positions-list');
  posEl.innerHTML = '';

  if (codes.length === 0) {
    posEl.innerHTML = '<p style="color:var(--text-dim);font-size:.82rem;padding:12px 0;text-align:center">لا توجد مراكز مفتوحة</p>';
    return;
  }

  codes.forEach(code => {
    const stock = STATE.stocks.find(s => s.code === code);
    if (!stock) return;
    const entry = pos[code];
    const curVal = stock.price * entry.qty;
    const costVal= entry.avgCost * entry.qty;
    const rpnl   = curVal - costVal;
    const rpct   = (rpnl / costVal * 100);

    posEl.innerHTML += `
      <div class="position-item">
        <div>
          <div class="pos-name">${entry.name}</div>
          <div class="pos-qty">${entry.qty.toLocaleString('ar-SA')} سهم × ${fmt(entry.avgCost)}</div>
        </div>
        <div>
          <div class="pos-pnl ${rpnl>=0?'up':'dn'}">${sign(rpnl)}${fmt(rpnl)}</div>
          <div class="pos-pnl ${rpct>=0?'up':'dn'}" style="font-size:.75rem">${sign(rpct)}${fmt(rpct)}%</div>
        </div>
      </div>`;
  });
}

/* ─────────────────────────────────────
   9. Live Feed Simulation
───────────────────────────────────── */
function startLiveFeed() {
  setInterval(() => {
    STATE.stocks.forEach(s => {
      const delta = s.price * (Math.random() - 0.499) * 0.004;
      s.price     = Math.max(0.1, +(s.price + delta).toFixed(2));
      s.change    = +(s.price - s.open).toFixed(2);
      s.changePct = +((s.change / s.open) * 100).toFixed(2);
      if (s.price > s.high) s.high = s.price;
      if (s.price < s.low)  s.low  = s.price;

      const hist = STATE.priceHistory[s.code];
      hist.push(s.price);
      if (hist.length > 120) hist.shift();

      // update watchlist
      const wp = $(`wip-${s.code}`);
      const wc = $(`wic-${s.code}`);
      if (wp) wp.textContent = fmt(s.price);
      if (wc) {
        wc.textContent = `${sign(s.changePct)}${fmt(s.changePct)}%`;
        wc.className   = `wi-chg ${s.changePct>=0?'up':'dn'}`;
      }

      // flash price
      if (wp) { wp.style.opacity = '0.4'; setTimeout(() => wp && (wp.style.opacity = '1'), 180); }
    });

    // update main view if selected
    if (STATE.selected) {
      const s = STATE.stocks.find(x => x.code === STATE.selected.code);
      if (s) {
        STATE.selected = s;
        $('big-price').textContent  = fmt(s.price);
        $('big-change').textContent = `${sign(s.change)}${fmt(s.change)}`;
        $('big-pct').textContent    = `(${sign(s.changePct)}${fmt(s.changePct)}%)`;
        $('stat-high').textContent  = fmt(s.high);
        $('stat-low').textContent   = fmt(s.low);
        $('big-change').className   = s.changePct>=0 ? 'badge-up' : 'badge-dn';
        $('big-pct').className      = s.changePct>=0 ? 'badge-up' : 'badge-dn';
        drawChart();
        updateTotal();
      }
    }

    updateMarketTicker();
    renderPortfolio();
  }, 1800);
}

/* ─────────────────────────────────────
   10. Market Ticker
───────────────────────────────────── */
function updateMarketTicker() {
  const tasi = STATE.stocks.reduce((acc, s) => acc + s.changePct, 0) / STATE.stocks.length;
  $('tasi-val').textContent  = (11800 + tasi * 10).toFixed(2);
  $('tasi-chg').textContent  = `${sign(tasi)}${fmt(tasi)}%`;
  $('tasi-chg').className    = tasi >= 0 ? 'up' : 'dn';

  const nomu = 2 - tasi * 0.3;
  $('nomu-val').textContent  = fmt(nomu, 0);
  $('nomu-chg').textContent  = `${sign(-tasi * 0.3)}${fmt(-tasi * 0.3)}%`;
  $('nomu-chg').className    = nomu >= 0 ? 'up' : 'dn';
}

/* ─────────────────────────────────────
   11. Notifications
───────────────────────────────────── */
function notify(msg, type = 'success') {
  const container = $('notif-container');
  const div = document.createElement('div');
  div.className = `notif dot ${type === 'error' ? 'error' : 'success'}`;
  div.textContent = msg;
  container.appendChild(div);
  setTimeout(() => div.remove(), 3500);
}

/* ─────────────────────────────────────
   12. Event Bindings
───────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadStocks();

  $('tab-buy').addEventListener('click',  () => setSide('buy'));
  $('tab-sell').addEventListener('click', () => setSide('sell'));
  $('btn-execute').addEventListener('click', executeOrder);

  $('order-qty-input').addEventListener('input', (e) => {
    setQty(parseInt(e.target.value) || 1);
  });
  $('qty-plus').addEventListener('click',  () => setQty(STATE.quantity + 100));
  $('qty-minus').addEventListener('click', () => setQty(STATE.quantity - 100));

  document.querySelectorAll('.chart-period').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.chart-period').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.period = btn.dataset.period;
      // regenerate with different volatility
      const s = STATE.selected;
      if (s) {
        const pts   = { '1D':80, '1W':100, '1M':120, '3M':150 }[STATE.period] || 80;
        const vol   = { '1D':.012, '1W':.018, '1M':.025, '3M':.035 }[STATE.period] || .012;
        STATE.priceHistory[s.code] = generateHistory(s.price, pts, vol);
        drawChart();
      }
    });
  });

  window.addEventListener('resize', drawChart);

  setSide('buy');
  renderPortfolio();
  updateMarketTicker();
});
