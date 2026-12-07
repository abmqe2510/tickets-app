const { app, db, PaymentGateway } = createApp();
const view = document.getElementById('view'), nav = document.getElementById('nav');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const val = id => document.getElementById(id).value;
const field = (id, label, type = 'text') => `<label for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="off">`;
const btn = (id, text, cls = '') => `<button id="${id}" class="${cls}">${text}</button>`;
const msg = (text, cls = 'err') => text ? `<div class="msg ${cls}">${esc(text)}</div>` : '';
const tag = s => `<span class="tag ${s}">${s}</span>`;
const money = n => '$' + n.toFixed(2);
const on = (id, fn) => document.getElementById(id).addEventListener('click', fn);
function screen(html, back) {
  view.innerHTML = html; view.scrollTop = 0;
  const signedIn = !!app.session();
  nav.hidden = !back && !signedIn;
  nav.textContent = back ? 'Back' : 'Sign out';
  nav.onclick = back || (() => { app.logout(); login(); });
}
const ticketCard = t => `<div class="card tap" data-t="${t.ticketNumber}"><div class="row"><b>${t.ticketNumber} · ${money(t.fineAmount)}</b>${tag(t.status)}</div><div>${esc(t.offence)}</div><div class="muted">${t.issueDate} · ${t.plateNumber}</div></div>`;
const details = t => `<div class="card"><div class="row"><b>${t.ticketNumber}</b>${tag(t.status)}</div><div>${esc(t.offence)}</div><div class="muted">${esc(t.location)}</div><div class="muted">Issued ${t.issueDate} · Due ${t.dueDate}</div><div class="muted">Plate ${t.plateNumber}</div><h2 style="margin:6px 0 0">${money(t.fineAmount)}</h2></div>`;

function login(error) {
  screen(`<h2>Sign in</h2>${msg(error)}${field('id', 'Licence number or officer ID')}${field('pw', 'Password', 'password')}${btn('go', 'Login')}${btn('reg', 'Create an account', 'alt')}`);
  on('go', () => { const r = app.login(val('id'), val('pw')); if (!r.ok) return login(r.error); r.role === 'Driver' ? home() : officer(); });
  on('reg', () => register());
}
function register(error) {
  screen(`<h2>Create account</h2>${msg(error)}${field('l', 'Licence number')}${field('n', 'Full name')}${field('a', 'Address')}${field('p', 'Password', 'password')}${field('c', 'Confirm password', 'password')}${btn('go', 'Register')}`, () => login());
  on('go', () => { const r = app.register(val('l'), val('n'), val('a'), val('p'), val('c')); if (!r.ok) return register(r.error); login(); view.insertAdjacentHTML('afterbegin', msg('Account created. You can sign in now.', 'good')); });
}
function home() {
  const d = db.drivers.find(x => x.licenseNumber === app.session().userId);
  screen(`<h2>Hello, ${esc(d.fullName)}</h2>${d.notifications.slice(0, 3).map(n => msg(n, 'note')).join('')}<div class="grid">${btn('t', 'My Tickets')}${btn('c', 'My Cars')}${btn('l', 'My License')}${btn('a', 'Change Location')}</div>`);
  on('t', tickets); on('c', cars); on('l', license); on('a', () => address());
}
function tickets() {
  const r = app.viewTickets();
  screen(`<h2>My Tickets</h2>${r.tickets.map(ticketCard).join('') || msg('You have no tickets.', 'note')}`, home);
  view.querySelectorAll('[data-t]').forEach(c => c.onclick = () => ticket(c.dataset.t));
}
function ticket(no, error) {
  const r = app.selectTicket(no);
  if (!r.ok) return screen(msg(r.error), tickets);
  const t = r.ticket;
  screen(`<h2>Ticket details</h2>${msg(error)}${details(t)}${t.canBePaid() ? btn('pay', 'Pay') : ''}`, tickets);
  if (t.canBePaid()) on('pay', () => pay(t));
}
function pay(t) {
  screen(`<h2>Pay ${money(t.fineAmount)}</h2><div class="muted">Ticket ${t.ticketNumber}</div><label for="m">Payment method</label><select id="m">${PaymentGateway.supportedMethods.map(m => `<option>${m}</option>`).join('')}</select><label for="o">Demo: gateway result</label><select id="o"><option value="approved">Approved</option><option value="declined">Declined</option><option value="cancelled">Cancelled by driver</option><option value="lost">Connection lost</option></select>${btn('go', 'Authorize payment')}`, () => ticket(t.ticketNumber));
  on('go', () => {
    PaymentGateway.outcome = val('o'); const method = val('m');
    const r = app.payTicket(t.ticketNumber, method);
    if (!r.ok) return ticket(t.ticketNumber, r.error);
    screen(`<h2>Payment confirmed</h2>${r.recovered ? msg('Connection dropped. The result was looked up; you were charged once.', 'note') : ''}${msg('Ticket ' + t.ticketNumber + ' is Paid.', 'good')}<div class="card"><b>Receipt ${r.receipt.receiptNumber}</b><div>Amount ${money(r.receipt.amountPaid)}</div><div class="muted">${method} · ${r.receipt.issuedAt}</div></div>${btn('done', 'Done')}`, tickets);
    on('done', tickets);
  });
}
function cars() {
  const r = app.viewCars();
  screen(`<h2>My Cars</h2>${r.cars.map(c => `<div class="card tap" data-p="${esc(c.plateNumber)}"><b>${esc(c.plateNumber)}</b><div class="muted">${c.year} ${esc(c.make)} ${esc(c.model)}</div></div>`).join('') || msg('No registered vehicles.', 'note')}${field('s', 'Search by plate')}${btn('find', 'Search', 'alt')}${btn('add', 'Register a vehicle')}`, home);
  view.querySelectorAll('[data-p]').forEach(c => c.onclick = () => car(c.dataset.p));
  on('find', () => car(val('s').trim().toUpperCase())); on('add', () => addCar());
}
function car(plate) {
  const r = app.viewCar(plate);
  if (!r.ok) return screen(msg(r.error), cars);
  const c = r.car;
  screen(`<h2>${esc(c.plateNumber)}</h2><div class="card"><b>${c.year} ${esc(c.make)} ${esc(c.model)}</b><div class="muted">VIN ${esc(c.vin)}</div><div class="muted">Registration ${c.registrationStatus}</div></div><b>Linked tickets</b>${r.tickets.map(ticketCard).join('') || '<div class="card muted">None</div>'}<b>Accident records</b>${r.accidents.map(a => `<div class="card">${a.date}<div>${esc(a.description)}</div><div class="muted">${esc(a.location)}</div></div>`).join('') || '<div class="card muted">None</div>'}`, cars);
}
function addCar(error) {
  screen(`<h2>Register vehicle</h2>${msg(error)}${field('p', 'Plate number')}${field('v', 'VIN (17 characters)')}${field('mk', 'Make')}${field('md', 'Model')}${field('y', 'Year', 'number')}${btn('go', 'Save vehicle')}`, cars);
  on('go', () => { const r = app.registerVehicle(val('p'), val('v'), val('mk'), val('md'), val('y')); r.ok ? cars() : addCar(r.error); });
}
function license() {
  const r = app.viewLicense(), l = r.license;
  screen(`<h2>My License</h2>${r.ok ? `<div class="card"><b>${l.licenseNumber}</b><div>Class ${l.licenseClass}</div><div>Expires ${l.expiryDate}</div><div>Status ${l.status}</div></div>` : msg(r.error)}`, home);
}
function address(error, saved) {
  const d = db.drivers.find(x => x.licenseNumber === app.session().userId);
  screen(`<h2>Change location</h2>${msg(error)}${saved ? msg('Address saved.', 'good') : ''}<div class="card"><div class="muted">Current address</div>${esc(d.address)}</div>${field('a', 'New address')}${btn('go', 'Save')}`, home);
  on('go', () => { const r = app.changeLocation(val('a')); r.ok ? address(null, true) : address(r.error); });
}
function officer(result = '') {
  screen(`<h2>Officer home</h2>${result}<div class="grid">${btn('i', 'Issue Ticket')}${btn('v', 'Verify Ticket')}</div>${btn('u', 'Update Ticket Status')}`);
  on('i', () => issue()); on('v', () => verify()); on('u', () => update());
}
const back = () => officer();
function issue(error) {
  screen(`<h2>Issue ticket</h2>${msg(error)}${field('p', 'Plate number')}${field('o', 'Offence')}${field('l', 'Location')}${field('f', 'Fine ($)', 'number')}${btn('go', 'Issue ticket')}`, back);
  on('go', () => { const r = app.issueTicket(val('p'), val('o'), val('l'), val('f')); r.ok ? officer(msg(`Ticket ${r.ticket.ticketNumber} issued. The owner was notified.`, 'good')) : issue(r.error); });
}
function verify(result = '') {
  screen(`<h2>Verify ticket</h2>${field('n', 'Ticket number')}${btn('go', 'Verify')}<div style="margin-top:12px">${result}</div>`, back);
  on('go', () => { const r = app.verifyTicket(val('n')); verify(r.ok ? details(r.ticket) : msg(r.error)); });
}
function update(result = '') {
  screen(`<h2>Update status</h2>${field('n', 'Ticket number')}<label for="s">New status</label><select id="s"><option>Disputed</option><option>Cancelled</option><option>Paid</option><option>Unpaid</option></select>${btn('go', 'Update status')}<div style="margin-top:12px">${result}</div>`, back);
  on('go', () => { const r = app.updateStatus(val('n'), val('s')); update(r.ok ? msg('Status saved. The driver was notified.', 'good') + details(r.ticket) : msg(r.error)); });
}
login();
