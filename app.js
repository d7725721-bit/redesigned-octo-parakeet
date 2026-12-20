/* ==========================================================================
   PayTrack — raw HTML/CSS/JS client payment tracker
   ========================================================================== */

const WELCOME_KEY = 'paytrack_welcome_seen_v1';
function hasSeenWelcome() {
  try { return localStorage.getItem(WELCOME_KEY) === 'true'; }
  catch { return true; }
}

let DB = loadData();
let currentView = hasSeenWelcome() ? 'dashboard' : 'welcome';
let searchTerm = '';
let statusFilter = 'all';
let clientFilter = 'all';
let modalState = null;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const content = $('#content');
const modalRoot = $('#modalRoot');
const toastRoot = $('#toastRoot');

/* ---------- Helpers ---------- */
const money = (n, opts = {}) => {
  const cur = DB.meta.currency || 'GH₵';
  return cur + ' ' + Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2, ...opts });
};
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avatarColors = ['#6366f1','#f59e0b','#10b981','#0ea5e9','#ec4899','#8b5cf6','#ef4444','#14b8a6'];
const colorFor = (id) => avatarColors[(parseInt(String(id).replace(/\D/g, ''), 10) || 0) % avatarColors.length];

const getClient = (id) => DB.clients.find(c => c.id === id);
const getInvoice = (id) => DB.invoices.find(i => i.id === id);
const invoicePaid = (inv) => DB.payments.some(p => p.invoiceId === inv.id && p.status === 'paid');
const outstandingInvoices = () => DB.invoices.filter(i => !invoicePaid(i));
const totalOutstanding = () => outstandingInvoices().reduce((s, i) => s + Number(i.amount), 0);
const totalPaid = () => DB.payments.filter(p => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0);

/* Aging bucket from daysOutstanding (or computed against statement date) */
function daysOutstanding(inv) {
  if (typeof inv.daysOutstanding === 'number') return inv.daysOutstanding;
  const ref = DB.meta.statementDate ? new Date(DB.meta.statementDate) : new Date();
  if (!inv.dueDate) return 0;
  const due = new Date(inv.dueDate);
  return Math.max(0, Math.floor((ref - due) / 86400000));
}
function agingBucket(inv) {
  const d = daysOutstanding(inv);
  if (d <= 30) return '1-30';
  if (d <= 60) return '31-60';
  if (d <= 90) return '61-90';
  return '90+';
}
const AGING = [
  { key: '1-30', label: '1–30 days', color: '#10b981' },
  { key: '31-60', label: '31–60 days', color: '#f59e0b' },
  { key: '61-90', label: '61–90 days', color: '#f97316' },
  { key: '90+', label: '90+ days', color: '#ef4444' },
];
function agingData() {
  const invs = outstandingInvoices();
  return AGING.map(b => ({
    ...b,
    count: invs.filter(i => agingBucket(i) === b.key).length,
    amount: invs.filter(i => agingBucket(i) === b.key).reduce((s, i) => s + Number(i.amount), 0),
  }));
}

/* ---------- Toast ---------- */
function toast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.innerHTML = `<i class="fa-solid ${type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'}"></i><span>${esc(message)}</span>`;
  toastRoot.appendChild(el);
  setTimeout(() => { el.classList.add('fade-out'); setTimeout(() => el.remove(), 300); }, 3200);
}

/* ---------- Navigation ---------- */
function navigate(view) {
  try { localStorage.setItem(WELCOME_KEY, 'true'); } catch { /* Storage may be unavailable. */ }
  currentView = view;
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('#sidebar').classList.remove('open');
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- Shared UI pieces ---------- */
function statCard(cls, icon, label, value, foot, trend, trendType) {
  return `<div class="stat-card ${cls}">
    <div class="stat-top">
      <div class="stat-icon"><i class="fa-solid ${icon}"></i></div>
      ${trend ? `<span class="stat-trend ${trendType || 'trend-up'}">${trend}</span>` : ''}
    </div>
    <div class="stat-label">${label}</div>
    <div class="stat-value">${value}</div>
    <div class="stat-foot">${foot}</div>
  </div>`;
}

function statusBadge(status) {
  const map = { paid: 'paid', pending: 'pending', overdue: 'overdue', draft: 'draft', active: 'active', inactive: 'inactive' };
  const cls = map[status] || 'draft';
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return `<span class="badge ${cls}">${label}</span>`;
}

function clientAvatar(client, cls = '') {
  return `<div class="${cls}" style="background:${colorFor(client.id)}20;color:${colorFor(client.id)}">${esc(initials(client.name))}</div>`;
}

function invoiceRow(inv, showActions = true) {
  const client = getClient(inv.clientId);
  const paid = invoicePaid(inv);
  const status = paid ? 'paid' : (daysOutstanding(inv) > 0 ? 'overdue' : 'pending');
  return `<tr>
    <td><strong style="color:var(--ink)">${esc(inv.number)}</strong></td>
    <td><div class="client-cell">${clientAvatar(client, 'client-cell-avatar')}<div><strong>${esc(client ? client.name : 'Unknown')}</strong><span>${esc(inv.description)}</span></div></div></td>
    <td>${fmtDate(inv.issueDate)}</td>
    <td class="num"><strong style="color:var(--ink)">${money(inv.amount)}</strong></td>
    <td>${paid ? '—' : daysOutstanding(inv) + ' days'}</td>
    <td>${statusBadge(status)}</td>
    ${showActions ? `<td><div class="row-actions">
      ${paid ? '' : `<button class="action-btn" title="Record payment" data-action="pay-invoice" data-id="${inv.id}"><i class="fa-solid fa-check"></i></button>`}
      <button class="action-btn" title="View" data-action="view-invoice" data-id="${inv.id}"><i class="fa-solid fa-eye"></i></button>
      <button class="action-btn delete" title="Delete" data-action="delete-invoice" data-id="${inv.id}"><i class="fa-solid fa-trash"></i></button>
    </div></td>` : ''}
  </tr>`;
}

/* ---------- Dashboard ---------- */
function renderWelcome() {
  const invs = outstandingInvoices();
  const total = totalOutstanding();
  const aging = agingData();
  content.innerHTML = `
    <div class="welcome-screen">
      <section class="welcome-hero">
        <div class="welcome-copy">
          <div class="welcome-kicker"><i class="fa-solid fa-sparkles"></i> ${esc(DB.meta.businessName || 'PayTrack')}</div>
          <h1>Welcome back.<br><span>Your receivables, in view.</span></h1>
          <p>Pick up right where you left off and keep every client payment moving.</p>
          <div class="welcome-actions">
            <button class="btn welcome-primary" data-action="welcome-dashboard">Open dashboard <i class="fa-solid fa-arrow-right"></i></button>
            <button class="btn welcome-secondary" data-action="welcome-invoices">View invoices</button>
          </div>
          <div class="welcome-date"><span>STATEMENT DATE</span><strong>${fmtDate(DB.meta.statementDate)}</strong></div>
        </div>
        <div class="welcome-overview">
          <div class="welcome-overview-heading"><span>Outstanding balance</span><i class="fa-solid fa-chart-pie"></i></div>
          ${renderDonut(aging, total)}
          <div class="welcome-overview-foot"><strong>${invs.length}</strong> unpaid invoice${invs.length === 1 ? '' : 's'} across your clients</div>
        </div>
      </section>
      <div class="welcome-bottomline">
        <span><i class="fa-solid fa-circle-check"></i> Your workspace is ready</span>
        <button data-action="welcome-reports">See receivables report <i class="fa-solid fa-arrow-right"></i></button>
      </div>
    </div>
  `;
}

function renderDashboard() {
  const invs = outstandingInvoices();
  const total = totalOutstanding();
  const aging = agingData();
  const overdue = invs.filter(i => daysOutstanding(i) > 30);
  const dueSoon = invs.filter(i => daysOutstanding(i) <= 30);
  const paidTotal = totalPaid();

  const donut = renderDonut(aging, total);
  const bar = renderAgingBars(aging);

  content.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Dashboard</h1>
        <p class="page-subtitle">Overview of ${esc(DB.meta.businessName)} receivables as at ${fmtDate(DB.meta.statementDate)}</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" data-action="export"><i class="fa-solid fa-download"></i> Export CSV</button>
        <button class="btn btn-secondary" data-action="export-excel"><i class="fa-solid fa-file-excel"></i> Export Excel</button>
        <button class="btn btn-secondary" data-action="export-pdf"><i class="fa-solid fa-file-pdf"></i> Export PDF</button>
        <button class="btn btn-secondary" data-action="export-word"><i class="fa-solid fa-file-word"></i> Export Word</button>
        <button class="btn btn-primary" data-action="add-invoice"><i class="fa-solid fa-plus"></i> New Invoice</button>
      </div>
    </div>

    <div class="stats-grid">
      ${statCard('c-primary', 'fa-file-invoice-dollar', 'Total Outstanding', money(total), `${invs.length} unpaid invoices`, `${invs.length} active`, 'trend-up')}
      ${statCard('c-danger', 'fa-clock-rotate-left', 'Overdue (31+ days)', money(overdue.reduce((s,i)=>s+Number(i.amount),0)), `${overdue.length} invoices overdue`, `${overdue.length} items`, 'trend-down')}
      ${statCard('c-success', 'fa-calendar-day', 'Due Within 30 Days', money(dueSoon.reduce((s,i)=>s+Number(i.amount),0)), `${dueSoon.length} invoices`, 'Current', 'trend-up')}
      ${statCard('c-info', 'fa-users', 'Active Clients', DB.clients.filter(c=>c.status==='active').length, `${DB.clients.length} total clients`, `${DB.clients.length} clients`, 'trend-up')}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div><div class="card-title">Receivables Aging</div><div class="card-subtitle">Outstanding balance by days overdue</div></div>
          <span class="badge draft">As at ${fmtDate(DB.meta.statementDate)}</span>
        </div>
        <div class="card-body">${bar}</div>
      </div>
      <div class="card">
        <div class="card-header"><div><div class="card-title">Aging Breakdown</div><div class="card-subtitle">Share of total outstanding</div></div></div>
        <div class="card-body">${donut}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div><div class="card-title">Recent Invoices</div><div class="card-subtitle">Latest outstanding items from the statement</div></div>
        <button class="btn btn-secondary btn-sm" data-action="view-all-invoices">View all <i class="fa-solid fa-arrow-right"></i></button>
      </div>
      <div class="table-scroll">
        <table><thead><tr><th>Invoice</th><th>Client / Description</th><th>Issued</th><th class="num">Amount</th><th>Overdue</th><th>Status</th><th></th></tr></thead>
        <tbody>${invs.slice().reverse().slice(0, 6).map(i => invoiceRow(i)).join('')}</tbody></table>
      </div>
    </div>
  `;
}

function renderAgingBars(aging) {
  const max = Math.max(...aging.map(a => a.amount), 1);
  return `<div style="display:flex;flex-direction:column;gap:18px">
    ${aging.map(a => `<div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px">
        <div style="display:flex;align-items:center;gap:8px"><span class="legend-dot" style="background:${a.color}"></span><strong style="font-size:12.5px">${a.label}</strong><span style="color:var(--ink-4);font-size:11px">(${a.count})</span></div>
        <strong style="font-family:var(--font-head);font-size:13px">${money(a.amount)}</strong>
      </div>
      <div class="progress-bar" style="height:9px"><div class="progress-fill" style="width:${(a.amount/max)*100}%;background:${a.color}"></div></div>
    </div>`).join('')}
  </div>`;
}

function renderDonut(aging, total) {
  const size = 180, r = 68, c = 2 * Math.PI * r;
  let offset = 0;
  const circles = aging.map(a => {
    const pct = total ? a.amount / total : 0;
    const dash = pct * c;
    const el = `<circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${a.color}" stroke-width="14" stroke-dasharray="${dash} ${c-dash}" stroke-dashoffset="${-offset}" stroke-linecap="butt"></circle>`;
    offset += dash;
    return el;
  }).join('');
  return `<div class="donut-wrap">
    <div class="donut-center">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${circles}</svg>
      <div class="donut-label"><strong>${money(total)}</strong><span>Outstanding</span></div>
    </div>
    <div class="donut-legend">
      ${aging.map(a => `<div class="donut-legend-row">
        <div class="left"><span class="legend-dot" style="background:${a.color}"></span>${a.label}</div>
        <div><strong>${money(a.amount)}</strong><span class="pct">${total ? Math.round(a.amount/total*100) : 0}%</span></div>
      </div>`).join('')}
    </div>
  </div>`;
}

/* ---------- Clients ---------- */
function renderClients() {
  const term = searchTerm.toLowerCase();
  const clients = DB.clients.filter(c => !term || (c.name + c.company + c.email).toLowerCase().includes(term));
  const cards = clients.map(c => {
    const invs = DB.invoices.filter(i => i.clientId === c.id && !invoicePaid(i));
    const balance = invs.reduce((s, i) => s + Number(i.amount), 0);
    const paid = DB.payments.filter(p => p.clientId === c.id).reduce((s, p) => s + Number(p.amount), 0);
    const totalBilled = DB.invoices.filter(i => i.clientId === c.id).reduce((s, i) => s + Number(i.amount), 0);
    const pct = totalBilled ? Math.round(paid / totalBilled * 100) : 0;
    return `<div class="client-card">
      <div class="client-card-top">
        ${clientAvatar(c, 'client-card-avatar')}
        <div class="client-card-info"><strong>${esc(c.name)}</strong><span>${esc(c.email)}</span></div>
        ${statusBadge(c.status)}
      </div>
      <div style="font-size:11.5px;color:var(--ink-3);margin-bottom:6px">${esc(c.company)}</div>
      <div style="font-size:11.5px;color:var(--ink-4)"><i class="fa-solid fa-phone" style="width:16px"></i>${esc(c.phone)}</div>
      <div style="font-size:11.5px;color:var(--ink-4);margin-top:4px"><i class="fa-solid fa-location-dot" style="width:16px"></i>${esc(c.address)}</div>
      <div class="client-card-stats">
        <div class="client-card-stat"><span>Outstanding</span><strong class="${balance ? 'neg' : ''}">${money(balance)}</strong></div>
        <div class="client-card-stat"><span>Paid to date</span><strong style="color:var(--success)">${money(paid)}</strong></div>
      </div>
      <div style="margin-top:12px">
        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink-4)"><span>Payment progress</span><strong>${pct}%</strong></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${pct>=80?'var(--success)':pct>=40?'var(--warning)':'var(--primary)'}"></div></div>
      </div>
      <div class="client-card-foot">
        <span style="font-size:11px;color:var(--ink-4)">${invs.length} unpaid invoice${invs.length===1?'':'s'}</span>
        <div style="display:flex;gap:4px">
          <button class="btn btn-secondary btn-sm" data-action="view-client" data-id="${c.id}">Details</button>
          <button class="btn btn-primary btn-sm" data-action="edit-client" data-id="${c.id}"><i class="fa-solid fa-pen"></i></button>
        </div>
      </div>
    </div>`;
  }).join('');

  content.innerHTML = `
    <div class="page-header">
      <div><h1 class="page-title">Clients</h1><p class="page-subtitle">Manage client records and view their balances</p></div>
      <div class="header-actions"><button class="btn btn-primary" data-action="add-client"><i class="fa-solid fa-plus"></i> Add Client</button></div>
    </div>
    <div class="toolbar">
      <input class="search-input" placeholder="Search clients..." value="${esc(searchTerm)}" data-input="client-search" />
      <span style="color:var(--ink-4);font-size:12px;margin-left:auto">${clients.length} client${clients.length===1?'':'s'}</span>
    </div>
    ${clients.length ? `<div class="client-grid">${cards}</div>` : emptyState('fa-users', 'No clients found', 'Try a different search term or add a new client.')}
  `;
}

/* ---------- Invoices ---------- */
function renderInvoices() {
  let invs = DB.invoices.slice();
  if (searchTerm) invs = invs.filter(i => (i.number + i.description + (getClient(i.clientId)?.name || '')).toLowerCase().includes(searchTerm.toLowerCase()));
  if (statusFilter !== 'all') invs = invs.filter(i => {
    if (statusFilter === 'unpaid') return !invoicePaid(i);
    return (invoicePaid(i) ? 'paid' : (daysOutstanding(i) > 30 ? 'overdue' : 'pending')) === statusFilter;
  });
  if (clientFilter !== 'all') invs = invs.filter(i => i.clientId === clientFilter);

  content.innerHTML = `
    <div class="page-header">
      <div><h1 class="page-title">Invoices</h1><p class="page-subtitle">All invoices from the statement and manually added records</p></div>
      <div class="header-actions">
        <button class="btn btn-secondary" data-action="export"><i class="fa-solid fa-download"></i> CSV</button>
        <button class="btn btn-secondary" data-action="export-excel"><i class="fa-solid fa-file-excel"></i> Excel</button>
        <button class="btn btn-secondary" data-action="export-pdf"><i class="fa-solid fa-file-pdf"></i> PDF</button>
        <button class="btn btn-secondary" data-action="export-word"><i class="fa-solid fa-file-word"></i> Word</button>
        <button class="btn btn-primary" data-action="add-invoice"><i class="fa-solid fa-plus"></i> New Invoice</button>
      </div>
    </div>
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap">
        <div class="toolbar" style="margin:0">
          <input class="search-input" placeholder="Search invoices..." value="${esc(searchTerm)}" data-input="invoice-search" />
          <select class="filter-select" data-input="status-filter">
            <option value="all" ${statusFilter==='all'?'selected':''}>All statuses</option>
            <option value="paid" ${statusFilter==='paid'?'selected':''}>Paid</option>
            <option value="pending" ${statusFilter==='pending'?'selected':''}>Pending</option>
            <option value="overdue" ${statusFilter==='overdue'?'selected':''}>Overdue</option>
            <option value="unpaid" ${statusFilter==='unpaid'?'selected':''}>Unpaid</option>
          </select>
          <select class="filter-select" data-input="client-filter">
            <option value="all">All clients</option>
            ${DB.clients.map(c => `<option value="${c.id}" ${clientFilter===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <span style="color:var(--ink-4);font-size:12px">${money(invs.reduce((s,i)=>s+Number(i.amount),0))} total</span>
      </div>
      <div class="table-scroll">
        ${invs.length ? `<table><thead><tr><th>Invoice</th><th>Client / Description</th><th>Issued</th><th class="num">Amount</th><th>Overdue</th><th>Status</th><th></th></tr></thead><tbody>${invs.map(i=>invoiceRow(i)).join('')}</tbody></table>`
        : emptyState('fa-file-invoice', 'No invoices found', 'Adjust your filters or add a new invoice.')}
      </div>
    </div>
  `;
}

/* ---------- Payments ---------- */
function renderPayments() {
  let pays = DB.payments.slice();
  if (searchTerm) pays = pays.filter(p => (p.reference + p.method + (getClient(p.clientId)?.name || '')).toLowerCase().includes(searchTerm.toLowerCase()));
  if (statusFilter !== 'all') pays = pays.filter(p => p.status === statusFilter);

  content.innerHTML = `
    <div class="page-header">
      <div><h1 class="page-title">Payments</h1><p class="page-subtitle">Recorded client payments — ${money(totalPaid())} received to date</p></div>
      <div class="header-actions"><button class="btn btn-primary" data-action="add-payment"><i class="fa-solid fa-plus"></i> Record Payment</button></div>
    </div>
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap">
        <div class="toolbar" style="margin:0">
          <input class="search-input" placeholder="Search payments..." value="${esc(searchTerm)}" data-input="payment-search" />
          <select class="filter-select" data-input="status-filter">
            <option value="all">All statuses</option>
            <option value="paid" ${statusFilter==='paid'?'selected':''}>Paid</option>
            <option value="pending" ${statusFilter==='pending'?'selected':''}>Pending</option>
          </select>
        </div>
      </div>
      <div class="table-scroll">
        ${pays.length ? `<table><thead><tr><th>Reference</th><th>Client</th><th>Invoice</th><th>Date</th><th>Method</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>
          ${pays.map(p => { const c = getClient(p.clientId); const inv = getInvoice(p.invoiceId); return `<tr>
            <td><strong style="color:var(--ink)">${esc(p.reference)}</strong></td>
            <td><div class="client-cell">${clientAvatar(c,'client-cell-avatar')}<div><strong>${esc(c?.name||'—')}</strong><span>${esc(c?.company||'')}</span></div></div></td>
            <td>${esc(inv?.number||'—')}</td>
            <td>${fmtDate(p.date)}</td>
            <td>${esc(p.method)}</td>
            <td class="num"><strong style="color:var(--success)">${money(p.amount)}</strong></td>
            <td>${statusBadge(p.status)}</td>
            <td><div class="row-actions"><button class="action-btn delete" data-action="delete-payment" data-id="${p.id}"><i class="fa-solid fa-trash"></i></button></div></td>
          </tr>`; }).join('')}
        </tbody></table>` : emptyState('fa-money-bill-transfer', 'No payments recorded yet', 'The statement shows all invoices outstanding. Record a payment when one is received.')}
      </div>
    </div>
  `;
}

/* ---------- Reports ---------- */
function renderReports() {
  const aging = agingData();
  const total = totalOutstanding();
  const byClient = DB.clients.map(c => {
    const invs = DB.invoices.filter(i => i.clientId === c.id && !invoicePaid(i));
    return { client: c, count: invs.length, amount: invs.reduce((s,i)=>s+Number(i.amount),0) };
  }).filter(x => x.amount > 0).sort((a,b) => b.amount - a.amount);

  content.innerHTML = `
    <div class="page-header">
      <div><h1 class="page-title">Reports</h1><p class="page-subtitle">Receivables analysis as at ${fmtDate(DB.meta.statementDate)}</p></div>
      <div class="header-actions">
        <button class="btn btn-secondary" data-action="export"><i class="fa-solid fa-download"></i> Export CSV</button>
        <button class="btn btn-secondary" data-action="export-excel"><i class="fa-solid fa-file-excel"></i> Export Excel</button>
        <button class="btn btn-secondary" data-action="export-pdf"><i class="fa-solid fa-file-pdf"></i> Export PDF</button>
        <button class="btn btn-secondary" data-action="export-word"><i class="fa-solid fa-file-word"></i> Export Word</button>
      </div>
    </div>
    <div class="stats-grid">
      ${statCard('c-primary','fa-coins','Total Receivables',money(total),'Across all clients')}
      ${statCard('c-warning','fa-layer-group','Aging Groups',aging.filter(a=>a.count>0).length,'With outstanding amounts')}
      ${statCard('c-info','fa-users','Clients Owing',byClient.length,'With balances')}
      ${statCard('c-success','fa-circle-check','Collected',money(totalPaid()),'Payments received')}
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">Outstanding by Client</div></div>
        <div class="table-scroll"><table><thead><tr><th>Client</th><th class="num">Invoices</th><th class="num">Balance</th><th class="num">Share</th></tr></thead><tbody>
          ${byClient.map(x => `<tr><td><div class="client-cell">${clientAvatar(x.client,'client-cell-avatar')}<strong>${esc(x.client.name)}</strong></div></td><td class="num">${x.count}</td><td class="num"><strong style="color:var(--ink)">${money(x.amount)}</strong></td><td class="num">${total?Math.round(x.amount/total*100):0}%</td></tr>`).join('')}
        </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Aging Summary</div></div>
        <div class="card-body">${renderAgingBars(aging)}
          <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--line);display:flex;justify-content:space-between"><strong>Total Outstanding</strong><strong style="font-family:var(--font-head);font-size:16px">${money(total)}</strong></div>
        </div>
      </div>
    </div>
  `;
}

/* ---------- Settings ---------- */
function renderSettings() {
  content.innerHTML = `
    <div class="page-header"><div><h1 class="page-title">Settings</h1><p class="page-subtitle">Business profile and data management</p></div></div>
    <div class="card settings-section">
      <div class="card-header"><div class="card-title">Business Profile</div></div>
      <div class="card-body">
        <div class="setting-row"><div class="setting-info"><strong>Business name</strong><span>Shown on reports and exports</span></div><strong>${esc(DB.meta.businessName)}</strong></div>
        <div class="setting-row"><div class="setting-info"><strong>Address</strong><span>Business address from the statement</span></div><strong>${esc(DB.meta.address)}</strong></div>
        <div class="setting-row"><div class="setting-info"><strong>Phone</strong><span>Contact number(s)</span></div><strong>${esc(DB.meta.phone)}</strong></div>
        <div class="setting-row"><div class="setting-info"><strong>Currency</strong><span>Display currency</span></div><strong>${esc(DB.meta.currency)} (${esc(DB.meta.currencyCode)})</strong></div>
        <div class="setting-row"><div class="setting-info"><strong>Statement date</strong><span>Aging reference date</span></div><strong>${fmtDate(DB.meta.statementDate)}</strong></div>
      </div>
    </div>
    <div class="card settings-section" style="margin-top:18px">
      <div class="card-header"><div class="card-title">Data Management</div></div>
      <div class="card-body">
        <div class="setting-row"><div class="setting-info"><strong>Export data</strong><span>Download all records as CSV, Excel, PDF, or Word</span></div><div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" data-action="export"><i class="fa-solid fa-download"></i> CSV</button>
          <button class="btn btn-secondary btn-sm" data-action="export-excel"><i class="fa-solid fa-file-excel"></i> Excel</button>
          <button class="btn btn-secondary btn-sm" data-action="export-pdf"><i class="fa-solid fa-file-pdf"></i> PDF</button>
          <button class="btn btn-secondary btn-sm" data-action="export-word"><i class="fa-solid fa-file-word"></i> Word</button>
        </div></div>
        <div class="setting-row"><div class="setting-info"><strong>Reset to statement data</strong><span>Restore the original Sylvia Goda statement records</span></div><button class="btn btn-danger btn-sm" data-action="reset"><i class="fa-solid fa-rotate-left"></i> Reset Data</button></div>
      </div>
    </div>
  `;
}

function emptyState(icon, title, desc) {
  return `<div class="empty-state"><i class="fa-solid ${icon}"></i><p>${title}</p><span>${desc}</span></div>`;
}

/* ---------- Render dispatcher ---------- */
function render() {
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === currentView));
  const views = { welcome: renderWelcome, dashboard: renderDashboard, clients: renderClients, invoices: renderInvoices, payments: renderPayments, reports: renderReports, settings: renderSettings };
  (views[currentView] || renderDashboard)();
}

/* ---------- Modals ---------- */
function openModal(html, large = false) {
  modalRoot.innerHTML = `<div class="modal-overlay" data-action="close-modal-overlay"><div class="modal ${large?'modal-lg':''}">${html}</div></div>`;
  document.body.style.overflow = 'hidden';
}
function closeModal() { modalRoot.innerHTML = ''; document.body.style.overflow = ''; modalState = null; }

function modalHeader(title) { return `<div class="modal-header"><h3 class="modal-title">${title}</h3><button class="icon-btn" data-action="close-modal"><i class="fa-solid fa-xmark"></i></button></div>`; }
function modalFooter(submitLabel, extra = '') { return `<div class="modal-footer">${extra}<button class="btn btn-secondary" data-action="close-modal">Cancel</button><button class="btn btn-primary" data-action="submit-modal">${submitLabel}</button></div>`; }

function addClientModal(client) {
  modalState = { type: 'client', id: client?.id };
  openModal(`${modalHeader(client ? 'Edit Client' : 'Add New Client')}
    <div class="modal-body"><div class="form-grid">
      <div class="form-group"><label>Full Name *</label><input id="f_name" value="${esc(client?.name||'')}" placeholder="e.g. Sylvia Goda" /></div>
      <div class="form-group"><label>Company</label><input id="f_company" value="${esc(client?.company||'')}" placeholder="Company name" /></div>
      <div class="form-group"><label>Email</label><input id="f_email" type="email" value="${esc(client?.email||'')}" placeholder="name@example.com" /></div>
      <div class="form-group"><label>Phone</label><input id="f_phone" value="${esc(client?.phone||'')}" placeholder="Phone number" /></div>
      <div class="form-group full"><label>Address</label><input id="f_address" value="${esc(client?.address||'')}" placeholder="Full address" /></div>
      <div class="form-group"><label>Status</label><select id="f_status"><option value="active" ${client?.status==='active'?'selected':''}>Active</option><option value="inactive" ${client?.status==='inactive'?'selected':''}>Inactive</option></select></div>
      <div class="form-group full"><label>Notes</label><textarea id="f_notes" placeholder="Any notes about this client...">${esc(client?.notes||'')}</textarea></div>
    </div></div>${modalFooter(client ? 'Save Changes' : 'Add Client')}`);
}

function addInvoiceModal(inv) {
  modalState = { type: 'invoice', id: inv?.id };
  openModal(`${modalHeader(inv ? 'Edit Invoice' : 'New Invoice')}
    <div class="modal-body"><div class="form-grid">
      <div class="form-group"><label>Invoice Number *</label><input id="f_number" value="${esc(inv?.number||nextInvoiceNumber())}" /></div>
      <div class="form-group"><label>Client *</label><select id="f_client">${DB.clients.map(c=>`<option value="${c.id}" ${inv?.clientId===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Issue Date *</label><input id="f_issue" type="date" value="${inv?.issueDate||new Date().toISOString().slice(0,10)}" /></div>
      <div class="form-group"><label>Due Date</label><input id="f_due" type="date" value="${inv?.dueDate||''}" /></div>
      <div class="form-group"><label>Amount (${DB.meta.currency}) *</label><input id="f_amount" type="number" step="0.01" value="${inv?.amount||''}" placeholder="0.00" /></div>
      <div class="form-group"><label>Days Outstanding</label><input id="f_days" type="number" value="${inv?.daysOutstanding||0}" /></div>
      <div class="form-group full"><label>Description *</label><input id="f_desc" value="${esc(inv?.description||'')}" placeholder="e.g. AngloGold Ashanti shirts — 50pcs" /></div>
    </div></div>${modalFooter(inv ? 'Save Changes' : 'Create Invoice')}`);
}

function addPaymentModal(payment, preselectedInvoice) {
  modalState = { type: 'payment', id: payment?.id };
  const inv = preselectedInvoice ? getInvoice(preselectedInvoice) : null;
  openModal(`${modalHeader(payment ? 'Edit Payment' : 'Record Payment')}
    <div class="modal-body"><div class="form-grid">
      <div class="form-group full"><label>Invoice *</label><select id="f_invoice" ${inv?'disabled':''}>${DB.invoices.map(i=>`<option value="${i.id}" ${(payment?.invoiceId||preselectedInvoice)===i.id?'selected':''}>${esc(i.number)} — ${esc(i.description)} (${money(i.amount)})</option>`).join('')}</select></div>
      <div class="form-group"><label>Amount (${DB.meta.currency}) *</label><input id="f_amount" type="number" step="0.01" value="${payment?.amount||inv?.amount||''}" /></div>
      <div class="form-group"><label>Date *</label><input id="f_date" type="date" value="${payment?.date||new Date().toISOString().slice(0,10)}" /></div>
      <div class="form-group"><label>Method</label><select id="f_method"><option ${payment?.method==='Bank Transfer'?'selected':''}>Bank Transfer</option><option ${payment?.method==='Credit Card'?'selected':''}>Credit Card</option><option ${payment?.method==='Cash'?'selected':''}>Cash</option><option ${payment?.method==='Check'?'selected':''}>Check</option><option ${payment?.method==='Mobile Money'?'selected':''}>Mobile Money</option></select></div>
      <div class="form-group"><label>Reference</label><input id="f_ref" value="${esc(payment?.reference||'')}" placeholder="e.g. TRF-12345" /></div>
      <div class="form-group"><label>Status</label><select id="f_status"><option value="paid" ${payment?.status!=='pending'?'selected':''}>Paid</option><option value="pending" ${payment?.status==='pending'?'selected':''}>Pending</option></select></div>
      <div class="form-group full"><label>Notes</label><textarea id="f_notes" placeholder="Optional notes...">${esc(payment?.notes||'')}</textarea></div>
    </div></div>${modalFooter(payment ? 'Save Changes' : 'Record Payment')}`);
}

function viewClientModal(client) {
  const invs = DB.invoices.filter(i => i.clientId === client.id);
  const unpaid = invs.filter(i => !invoicePaid(i));
  const paid = DB.payments.filter(p => p.clientId === client.id);
  openModal(`${modalHeader('Client Details')}
    <div class="modal-body">
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:20px">
        ${clientAvatar(client,'client-card-avatar')}
        <div><strong style="font-family:var(--font-head);font-size:17px">${esc(client.name)}</strong><div style="color:var(--ink-3);font-size:12px">${esc(client.company)}</div></div>
        <div style="margin-left:auto">${statusBadge(client.status)}</div>
      </div>
      <div class="detail-section"><h4>Contact Information</h4>
        <div class="detail-row"><span>Email</span><strong>${esc(client.email||'—')}</strong></div>
        <div class="detail-row"><span>Phone</span><strong>${esc(client.phone||'—')}</strong></div>
        <div class="detail-row"><span>Address</span><strong>${esc(client.address||'—')}</strong></div>
      </div>
      <div class="detail-section"><h4>Account Summary</h4>
        <div class="detail-row"><span>Total invoices</span><strong>${invs.length}</strong></div>
        <div class="detail-row"><span>Unpaid invoices</span><strong>${unpaid.length}</strong></div>
        <div class="detail-row"><span>Outstanding balance</span><strong style="color:var(--danger)">${money(unpaid.reduce((s,i)=>s+Number(i.amount),0))}</strong></div>
        <div class="detail-row"><span>Payments received</span><strong style="color:var(--success)">${money(paid.reduce((s,p)=>s+Number(p.amount),0))}</strong></div>
      </div>
      ${client.notes?`<div class="detail-section"><h4>Notes</h4><p style="font-size:12.5px;color:var(--ink-2)">${esc(client.notes)}</p></div>`:''}
    </div>
    <div class="modal-footer"><button class="btn btn-secondary" data-action="close-modal">Close</button><button class="btn btn-primary" data-action="edit-client-from-view" data-id="${client.id}">Edit Client</button></div>`, true);
}

function viewInvoiceModal(inv) {
  const client = getClient(inv.clientId);
  const paid = invoicePaid(inv);
  openModal(`${modalHeader('Invoice ' + esc(inv.number))}
    <div class="modal-body">
      <div class="detail-section"><h4>Invoice Details</h4>
        <div class="detail-row"><span>Client</span><strong>${esc(client?.name||'—')}</strong></div>
        <div class="detail-row"><span>Description</span><strong>${esc(inv.description)}</strong></div>
        <div class="detail-row"><span>Issue date</span><strong>${fmtDate(inv.issueDate)}</strong></div>
        <div class="detail-row"><span>Due date</span><strong>${fmtDate(inv.dueDate)}</strong></div>
        <div class="detail-row"><span>Amount</span><strong style="font-size:16px">${money(inv.amount)}</strong></div>
        <div class="detail-row"><span>Days outstanding</span><strong>${paid?'—':daysOutstanding(inv)+' days'}</strong></div>
        <div class="detail-row"><span>Status</span><strong>${statusBadge(paid?'paid':(daysOutstanding(inv)>30?'overdue':'pending'))}</strong></div>
      </div>
    </div>
    <div class="modal-footer"><button class="btn btn-secondary" data-action="close-modal">Close</button>
      ${paid?'':`<button class="btn btn-primary" data-action="pay-invoice" data-id="${inv.id}"><i class="fa-solid fa-check"></i> Record Payment</button>`}</div>`, true);
}

function nextInvoiceNumber() {
  const year = new Date().getFullYear();
  const nums = DB.invoices.map(i => parseInt((i.number||'').split('-').pop(), 10) || 0);
  return `INV-${year}-${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`;
}

/* ---------- Form submission ---------- */
function submitModal() {
  if (!modalState) return;
  const s = modalState;
  if (s.type === 'client') {
    const name = $('#f_name').value.trim();
    if (!name) return toast('Client name is required', 'error');
    const obj = {
      id: s.id || uid('c'), name,
      company: $('#f_company').value.trim(),
      email: $('#f_email').value.trim(),
      phone: $('#f_phone').value.trim(),
      address: $('#f_address').value.trim(),
      status: $('#f_status').value,
      notes: $('#f_notes').value.trim(),
      createdAt: getClient(s.id)?.createdAt || new Date().toISOString().slice(0,10),
    };
    if (s.id) DB.clients = DB.clients.map(c => c.id === s.id ? obj : c); else DB.clients.push(obj);
    saveData(DB); closeModal(); render(); toast(s.id ? 'Client updated' : 'Client added');
  }
  else if (s.type === 'invoice') {
    const number = $('#f_number').value.trim();
    const desc = $('#f_desc').value.trim();
    const amount = parseFloat($('#f_amount').value);
    if (!number || !desc || !amount) return toast('Number, description and amount are required', 'error');
    const obj = {
      id: s.id || uid('i'), number, clientId: $('#f_client').value,
      issueDate: $('#f_issue').value, dueDate: $('#f_due').value,
      amount, daysOutstanding: parseInt($('#f_days').value) || 0, description: desc, status: 'pending',
    };
    if (s.id) DB.invoices = DB.invoices.map(i => i.id === s.id ? obj : i); else DB.invoices.push(obj);
    saveData(DB); closeModal(); render(); toast(s.id ? 'Invoice updated' : 'Invoice created');
  }
  else if (s.type === 'payment') {
    const amount = parseFloat($('#f_amount').value);
    if (!amount) return toast('Amount is required', 'error');
    const invId = $('#f_invoice').value;
    const obj = {
      id: s.id || uid('p'), invoiceId: invId,
      clientId: getInvoice(invId)?.clientId || DB.clients[0]?.id,
      amount, date: $('#f_date').value,
      method: $('#f_method').value,
      reference: $('#f_ref').value.trim(),
      status: $('#f_status').value,
      notes: $('#f_notes').value.trim(),
    };
    if (s.id) DB.payments = DB.payments.map(p => p.id === s.id ? obj : p); else DB.payments.push(obj);
    saveData(DB); closeModal(); render();
    if (obj.status === 'paid') celebratePayment();
    toast(s.id ? 'Payment updated' : (obj.status === 'paid' ? 'Payment recorded. Nice work!' : 'Payment recorded'));
  }
}

function celebratePayment() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#10b981', '#f59e0b', '#0ea5e9', '#ec4899', '#84cc16'];
  const burst = document.createElement('div');
  burst.className = 'celebration-burst';
  burst.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < 28; index++) {
    const piece = document.createElement('span');
    piece.className = 'celebration-piece';
    piece.style.setProperty('--x', `${Math.random() * 100}%`);
    piece.style.setProperty('--drift', `${Math.random() * 180 - 90}px`);
    piece.style.setProperty('--spin', `${Math.random() * 720 - 360}deg`);
    piece.style.setProperty('--delay', `${Math.random() * 180}ms`);
    piece.style.setProperty('--piece-color', colors[index % colors.length]);
    burst.appendChild(piece);
  }
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 1900);
}

/* ---------- Export ---------- */
function exportCSV() {
  const rows = exportRows();
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
  downloadExport(csv, 'text/csv;charset=utf-8;', 'csv');
  toast('CSV exported');
}

function exportExcel() {
  const rows = exportRows();
  const xmlEscape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));
  const sheetRows = rows.map(row => `<Row>${row.map(value => {
    const numeric = typeof value === 'number' && Number.isFinite(value);
    return `<Cell><Data ss:Type="${numeric ? 'Number' : 'String'}">${xmlEscape(value)}</Data></Cell>`;
  }).join('')}</Row>`).join('');
  const workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="PayTrack"><Table>${sheetRows}</Table></Worksheet></Workbook>`;
  downloadExport('\ufeff' + workbook, 'application/vnd.ms-excel;charset=utf-8;', 'xls');
  toast('Excel workbook exported');
}

function exportRows() {
  const rows = [['TYPE','REFERENCE','CLIENT','DESCRIPTION','DATE','AMOUNT',DB.meta.currency,'STATUS','DAYS OUTSTANDING']];
  DB.invoices.forEach(i => rows.push(['Invoice', i.number, getClient(i.clientId)?.name||'', i.description, i.issueDate, i.amount, '', invoicePaid(i)?'Paid':(daysOutstanding(i)>30?'Overdue':'Pending'), daysOutstanding(i)]));
  DB.payments.forEach(p => rows.push(['Payment', p.reference, getClient(p.clientId)?.name||'', getInvoice(p.invoiceId)?.description||'', p.date, p.amount, '', p.status, '']));
  return rows;
}

function exportTitle() {
  return `${DB.meta.businessName || 'PayTrack'} payment tracker export`;
}

function exportTableHTML() {
  const rows = exportRows();
  return `<table><thead><tr>${rows[0].map(cell => `<th>${esc(cell)}</th>`).join('')}</tr></thead><tbody>
    ${rows.slice(1).map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}
  </tbody></table>`;
}

function exportPDF() {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return toast('Allow pop-ups to export PDF', 'error');
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(exportTitle())}</title>
    <style>body{font:12px Arial,sans-serif;color:#222;padding:24px}h1{font-size:20px;margin:0 0 6px}p{color:#555;margin:0 0 18px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:7px;text-align:left;vertical-align:top}th{background:#eee}tr{break-inside:avoid}@media print{body{padding:0}}</style>
    </head><body><h1>${esc(exportTitle())}</h1><p>${esc(DB.meta.statementDate || '')} · ${esc(DB.meta.address || '')}</p>${exportTableHTML()}</body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
  toast('Choose Save as PDF in the print dialog');
}

function exportWord() {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(exportTitle())}</title>
    <style>body{font:11pt Calibri,Arial,sans-serif;color:#222}h1{font-size:18pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;text-align:left}th{background:#eee}</style>
    </head><body><h1>${esc(exportTitle())}</h1><p>${esc(DB.meta.statementDate || '')} · ${esc(DB.meta.address || '')}</p>${exportTableHTML()}</body></html>`;
  downloadExport('\ufeff' + html, 'application/msword;charset=utf-8;', 'doc');
  toast('Word document exported');
}

function downloadExport(content, type, extension) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `paytrack-export-${new Date().toISOString().slice(0,10)}.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Event delegation ---------- */
document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('.nav-item');
  if (navBtn) return navigate(navBtn.dataset.view);

  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  const id = actionEl.dataset.id;

  if (action === 'close-modal-overlay' && e.target !== actionEl) return;
  switch (action) {
    case 'close-modal': closeModal(); break;
    case 'close-modal-overlay': closeModal(); break;
    case 'add-client': addClientModal(); break;
    case 'edit-client': addClientModal(getClient(id)); break;
    case 'view-client': viewClientModal(getClient(id)); break;
    case 'edit-client-from-view': const c = getClient(id); closeModal(); addClientModal(c); break;
    case 'add-invoice': addInvoiceModal(); break;
    case 'view-invoice': viewInvoiceModal(getInvoice(id)); break;
    case 'delete-invoice':
      if (confirm('Delete this invoice?')) { DB.invoices = DB.invoices.filter(i => i.id !== id); DB.payments = DB.payments.filter(p => p.invoiceId !== id); saveData(DB); render(); toast('Invoice deleted'); }
      break;
    case 'add-payment': addPaymentModal(); break;
    case 'pay-invoice': closeModal(); addPaymentModal(null, id); break;
    case 'delete-payment':
      if (confirm('Delete this payment?')) { DB.payments = DB.payments.filter(p => p.id !== id); saveData(DB); render(); toast('Payment deleted'); }
      break;
    case 'submit-modal': submitModal(); break;
    case 'export': exportCSV(); break;
    case 'export-excel': exportExcel(); break;
    case 'export-pdf': exportPDF(); break;
    case 'export-word': exportWord(); break;
    case 'welcome-dashboard': navigate('dashboard'); break;
    case 'welcome-invoices': navigate('invoices'); break;
    case 'welcome-reports': navigate('reports'); break;
    case 'reset':
      if (confirm('Reset all data to the original statement?')) { DB = resetData(); render(); toast('Data reset to statement'); }
      break;
    case 'view-all-invoices': navigate('invoices'); break;
    case 'quick-add':
      openModal(`${modalHeader('Add New')}<div class="modal-body" style="display:flex;flex-direction:column;gap:10px">
        <button class="btn btn-secondary" data-action="add-client" style="justify-content:flex-start"><i class="fa-solid fa-user-plus"></i> Add Client</button>
        <button class="btn btn-secondary" data-action="add-invoice" style="justify-content:flex-start"><i class="fa-solid fa-file-circle-plus"></i> New Invoice</button>
        <button class="btn btn-secondary" data-action="add-payment" style="justify-content:flex-start"><i class="fa-solid fa-hand-holding-dollar"></i> Record Payment</button>
      </div>`);
      break;
  }
});

/* quick add button uses a distinct action so it doesn't collide */
$('#quickAddBtn').dataset.action = 'quick-add';

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.input === 'client-search' || el.dataset.input === 'invoice-search' || el.dataset.input === 'payment-search') {
    searchTerm = el.value;
    const pos = el.selectionStart;
    render();
    const newInput = $('[data-input="' + el.dataset.input + '"]');
    if (newInput) { newInput.focus(); newInput.setSelectionRange(pos, pos); }
  }
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.input === 'status-filter') { statusFilter = el.value; render(); }
  if (el.dataset.input === 'client-filter') { clientFilter = el.value; render(); }
});

$('#menuToggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

$('#globalSearch').addEventListener('input', (e) => {
  const term = e.target.value;
  if (!term) return;
  const client = DB.clients.find(c => c.name.toLowerCase().includes(term.toLowerCase()));
  const inv = DB.invoices.find(i => i.number.toLowerCase().includes(term.toLowerCase()));
  if (client) { navigate('clients'); searchTerm = term; render(); }
  else if (inv) { navigate('invoices'); searchTerm = term; render(); }
});
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#globalSearch').focus(); }
  if (e.key === 'Escape') closeModal();
});

/* ---------- Boot ---------- */
render();
