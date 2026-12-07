// Logic-level checks for the report's test cases. Run: node tests.js
const createApp = require('./model.js');
const asDriver = (id = 'D1234', pw = 'drive123') => { const s = createApp(); s.app.login(id, pw); return s; };
const asOfficer = () => asDriver('OFF01', 'police123');
const vin = '1HGDEMO0000000009';
const pay = (outcome, method = 'Apple Pay') => { const s = asDriver(); s.PaymentGateway.outcome = outcome; return { ...s, r: s.app.payTicket('T-1001', method), t: s.db.tickets[0] }; };

const T = {
  1: () => createApp().app.login('D1234', 'drive123').role === 'Driver',
  2: () => createApp().app.login('D1234', 'wrong').error === 'Incorrect ID or password.',
  3: () => createApp().app.login('Z0000', 'any').error === 'Incorrect ID or password.',
  4: () => !createApp().app.login('', '').ok,
  5: () => { const { app } = createApp(); let r; for (let i = 0; i < 5; i++) r = app.login('D1234', 'no'); return /locked/.test(r.error) && !app.login('D1234', 'drive123').ok; },
  6: () => { const { app } = createApp(); return app.register('D9999', 'New Person', '1 Test Lane', 'secret12', 'secret12').ok && app.login('D9999', 'secret12').ok; },
  7: () => !createApp().app.register('D1234', 'Sam', '1 Test Lane', 'secret12', 'secret12').ok,
  8: () => { const { app } = createApp(); return !app.register('D9999', 'N', 'A', 'short', 'short').ok && !app.register('D9999', 'N', 'A', 'secret12', 'secret13').ok; },
  9: () => { const t = asDriver().app.viewTickets().tickets; return t.length === 2 && t.every(x => x.ticketNumber && x.issueDate && x.offence && x.fineAmount && x.status); },
  10: () => { const { app } = createApp(); app.register('D9999', 'N P', '1 Test Lane', 'secret12', 'secret12'); app.login('D9999', 'secret12'); return app.viewTickets().tickets.length === 0; },
  11: () => { const t = asDriver().app.selectTicket('T-1001').ticket; return !!(t.offence && t.location && t.issueDate && t.fineAmount && t.dueDate && t.plateNumber && t.status); },
  12: () => asDriver().app.selectTicket('T-1003').error === 'Access denied.',
  13: () => { const x = pay('approved'); return x.r.ok && x.r.receipt && x.t.status === 'Paid'; },
  14: () => pay('approved', 'Google Pay').t.status === 'Paid',
  15: () => { const x = pay('declined'); return !x.r.ok && x.t.status === 'Unpaid' && x.PaymentGateway.charges.size === 0; },
  16: () => { const x = pay('cancelled'); return !x.r.ok && x.t.status === 'Unpaid'; },
  17: () => !asDriver().app.payTicket('T-1002', 'Card').ok,
  18: () => { const x = pay('lost'); return x.r.recovered && x.t.status === 'Paid' && x.PaymentGateway.charges.size === 1; },
  19: () => asDriver().app.viewCars().cars.length === 2,
  20: () => { const r = asDriver().app.viewCar('DEMO 101'); return r.car.registrationStatus && r.tickets.length === 1 && r.accidents.length === 1; },
  21: () => asDriver().app.viewCar('DEMO 101').ok && !asDriver().app.viewCar('DEMO 303').ok,
  22: () => { const { app } = asDriver(); return app.registerVehicle('NEW 1', vin, 'Mazda', '3', 2022).ok && app.viewCars().cars.length === 3; },
  23: () => { const { app } = asDriver(); return !app.registerVehicle('DEMO 303', vin, 'Mazda', '3', 2022).ok && app.viewCars().cars.length === 2; },
  24: () => { const l = asDriver().app.viewLicense().license; return !!(l.licenseNumber && l.licenseClass && l.expiryDate && l.status); },
  25: () => { const s = asDriver(); return s.app.changeLocation('77 New Avenue, Testville').ok && s.db.drivers[0].address.startsWith('77'); },
  26: () => { const s = asDriver(), before = s.db.drivers[0].address; return !s.app.changeLocation('').ok && !s.app.changeLocation('@@@@@@@@@').ok && s.db.drivers[0].address === before; },
  27: () => { const s = asOfficer(), r = s.app.issueTicket('DEMO 101', 'Speeding', 'Test Rd', 80); s.app.logout(); s.app.login('D1234', 'drive123'); return r.ok && s.app.selectTicket(r.ticket.ticketNumber).ok; },
  28: () => { const s = asOfficer(); return !s.app.issueTicket('NOPE', 'x', 'y', 10).ok && s.db.tickets.length === 3; },
  29: () => asDriver().app.issueTicket('DEMO 101', 'x', 'y', 10).error === 'Access denied.',
  30: () => asOfficer().app.verifyTicket('T-1001').ticket.status === 'Unpaid',
  31: () => asOfficer().app.verifyTicket('T-9999').error === 'Ticket not found.',
  32: () => { const s = asOfficer(); const r = s.app.updateStatus('T-1001', 'Disputed'); s.app.logout(); s.app.login('D1234', 'drive123'); return r.ok && s.db.changes.length === 1 && s.app.selectTicket('T-1001').ticket.status === 'Disputed'; },
  33: () => { const s = asDriver(); return !s.app.updateStatus('T-1001', 'Cancelled').ok && s.db.tickets[0].status === 'Unpaid'; },
  34: () => createApp().app.login('OFF01', 'police123').role === 'Officer',
  35: () => { const s = asOfficer(); const n = s.app.issueTicket('DEMO 101', 'x', 'y', 10).ticket.ticketNumber; return s.db.drivers[0].notifications[0].includes(n); },
  36: () => { const s = asOfficer(); return !s.app.updateStatus('T-1002', 'Unpaid').ok && s.db.tickets[1].status === 'Paid'; },
  37: () => { const x = pay('approved'); return x.db.changes.length === 1 && x.db.drivers[0].notifications[0] === 'Ticket T-1001 is now Paid'; },
};
let passed = 0;
for (const [n, fn] of Object.entries(T)) {
  let good = false; try { good = !!fn(); } catch (e) { console.log(e.message); }
  if (good) passed++;
  console.log(`TC-${n.padStart(2, '0')} ${good ? 'PASS' : 'FAIL'}`);
}
console.log(`${passed}/${Object.keys(T).length} passed`);
process.exitCode = passed === Object.keys(T).length ? 0 : 1;
