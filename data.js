/* ==========================================================================
   Seed data — Pacific Clothing Payment Tracker
   Based on "Ms. Sylvia GODA statement.pdf" (statement date 18/12/2026).
   Stored in localStorage under `paytrack_data_v1`.
   ========================================================================== */

const STORAGE_KEY = 'paytrack_data_v1';

/* Business details taken from the statement */
const BUSINESS = {
  name: 'Pacific Clothing',
  address: 'P.O Box DS 130, Dansoman',
  phone: '0244375606 / 0204375606',
  currency: 'GH₵',
  currencyCode: 'GHS',
};

/* Clients — Sylvia Goda is the statement recipient; the others are
   additional clients so the system can demonstrate multi-client tracking. */
const SEED_CLIENTS = [
  { id: 'c1', name: 'Sylvia Goda', company: 'Sylvia Goda', email: 'sylvia.goda@email.com', phone: '0244375606', address: 'Dansoman, Accra, Ghana', status: 'active', notes: 'Statement recipient. Clothing orders for corporate clients. Net terms with 1–90 day aging.', createdAt: '2026-01-12' },
  { id: 'c2', name: 'AngloGold Ashanti', company: 'AngloGold Ashanti Ltd.', email: 'accounts@anglogoldashanti.com', phone: '+233 30 250 4000', address: 'Accra, Ghana', status: 'active', notes: 'Corporate uniform orders.', createdAt: '2026-02-08' },
  { id: 'c3', name: 'Rabotec', company: 'Rabotec Ghana Ltd.', email: 'info@rabotec.com', phone: '+233 30 292 1100', address: 'Tema, Ghana', status: 'active', notes: 'Branded shirts.', createdAt: '2026-03-15' },
  { id: 'c4', name: 'GHASS-G', company: 'Ghana Stock Exchange', email: 'admin@ghass-g.com', phone: '+233 30 250 9000', address: 'Accra, Ghana', status: 'active', notes: 'Repeated shirt orders.', createdAt: '2026-04-02' },
  { id: 'c5', name: 'Resolute Fire Engineering', company: 'Resolute Fire Engineering', email: 'office@resolute Fire.com', phone: '+233 24 400 8821', address: 'Accra, Ghana', status: 'active', notes: 'Safety wear orders.', createdAt: '2026-05-20' },
  { id: 'c6', name: 'Serek Catering', company: 'Serek Catering Services', email: 'hello@serekcatering.com', phone: '+233 27 700 4412', address: 'Kumasi, Ghana', status: 'active', notes: 'Staff uniforms.', createdAt: '2026-06-11' },
];

/* Invoices from the statement — dates are DD/MM/YYYY in the PDF, stored ISO.
   "dueDays" is the number of days outstanding as at the statement date. */
const SEED_INVOICES = [
  { id: 'i1', number: 'INV-2026-101', clientId: 'c1', issueDate: '2026-10-28', dueDate: '2026-11-17', amount: 4000, daysOutstanding: 51, status: 'overdue', description: 'AngloGold Ashanti shirts — 50pcs' },
  { id: 'i2', number: 'INV-2026-102', clientId: 'c1', issueDate: '2026-11-03', dueDate: '2026-12-03', amount: 890, daysOutstanding: 45, status: 'overdue', description: 'Rabotec Shirts — 89pcs' },
  { id: 'i3', number: 'INV-2026-103', clientId: 'c1', issueDate: '2026-11-06', dueDate: '2026-12-06', amount: 825, daysOutstanding: 42, status: 'overdue', description: 'GHASS-G shirts — 55pcs' },
  { id: 'i4', number: 'INV-2026-104', clientId: 'c1', issueDate: '2026-11-06', dueDate: '2026-12-06', amount: 40, daysOutstanding: 42, status: 'overdue', description: 'Resolute Fire Engineering — 8pcs' },
  { id: 'i5', number: 'INV-2026-105', clientId: 'c1', issueDate: '2026-12-07', dueDate: '2026-12-17', amount: 3300, daysOutstanding: 11, status: 'pending', description: 'Blue Black reflective trousers — 66pcs' },
  { id: 'i6', number: 'INV-2026-106', clientId: 'c1', issueDate: '2026-12-15', dueDate: '2026-12-18', amount: 750, daysOutstanding: 3, status: 'pending', description: 'GHASS-G — 50pcs' },
  { id: 'i7', number: 'INV-2026-107', clientId: 'c1', issueDate: '2026-12-15', dueDate: '2026-12-18', amount: 231, daysOutstanding: 3, status: 'pending', description: 'Serek Catering — 33pcs' },
];

/* No payments recorded yet on the statement — all invoices are outstanding. */
const SEED_PAYMENTS = [];

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.clients) && Array.isArray(parsed.payments) && Array.isArray(parsed.invoices)) {
        return parsed;
      }
    }
  } catch (e) { console.warn('Could not load saved data', e); }
  return {
    clients: JSON.parse(JSON.stringify(SEED_CLIENTS)),
    invoices: JSON.parse(JSON.stringify(SEED_INVOICES)),
    payments: JSON.parse(JSON.stringify(SEED_PAYMENTS)),
    meta: {
      businessName: BUSINESS.name,
      address: BUSINESS.address,
      phone: BUSINESS.phone,
      currency: BUSINESS.currency,
      currencyCode: BUSINESS.currencyCode,
      statementDate: '2026-12-18',
    },
  };
}

function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) { console.warn('Could not save data', e); }
}

function resetData() {
  localStorage.removeItem(STORAGE_KEY);
  return loadData();
}
