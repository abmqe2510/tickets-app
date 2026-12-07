/* Ticket Management App: prototype domain classes.
   Names follow the class diagram. Data is in memory and payments are simulated. */
(function (root) {
  // Demo-only hash. A real system needs a server-side, salted, slow hash (NFR-01).
  function hash(s) { let h = 2166136261; for (const c of 'demo-salt:' + s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
  const day = (offset = 0) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

  function createApp() {
    const db = { drivers: [], officers: [], licenses: [], vehicles: [], tickets: [], changes: [], accidents: [], receipts: [], payments: [] };
    let nextTicket = 1004;

    class Account {
      constructor(o) { Object.assign(this, o); this.failedAttempts = 0; this.lockedUntil = 0; }
      verifyPassword(p) { return this.passwordHash === hash(p); }
    }
    class Driver extends Account {
      get id() { return this.licenseNumber; }
      static findByLicense(id) { return db.drivers.find(d => d.licenseNumber === id); }
      static create(licenseNo, name, address, passwordHash) { const d = new Driver({ licenseNumber: licenseNo, fullName: name, address, passwordHash, notifications: [] }); db.drivers.push(d); return d; }
      addVehicle(details) { return Vehicle.create(details, this.licenseNumber); }
      isValidAddress(a) { return /^[A-Za-z0-9 .,'#/-]{8,}$/.test(a.trim()) && /\d/.test(a) && /[A-Za-z]/.test(a); }
      updateAddress(a) { if (!this.isValidAddress(a)) return false; this.address = a.trim(); return true; }
      notifyNewTicket(no) { this.notifications.unshift(`New ticket ${no}`); }
      notifyStatusChange(no, s) { this.notifications.unshift(`Ticket ${no} is now ${s}`); }
    }
    class Officer extends Account {
      get id() { return this.officerId; }
      static findById(id) { return db.officers.find(o => o.officerId === id); }
      hasPermission(p) { return ['ISSUE_TICKET', 'VERIFY_TICKET', 'UPDATE_STATUS'].includes(p) && ['Officer', 'Admin'].includes(this.role); }
    }
    class License {
      static findByNumber(n) { return db.licenses.find(l => l.licenseNumber === n); }
    }
    class Vehicle {
      static findByOwner(id) { return db.vehicles.filter(v => v.ownerLicenseNumber === id); }
      static findByPlate(p) { return db.vehicles.find(v => v.plateNumber === p); }
      static plateRegistered(p) { return !!Vehicle.findByPlate(p); }
      static isOwnedBy(p, id) { const v = Vehicle.findByPlate(p); return !!v && v.ownerLicenseNumber === id; }
      static create(d, owner) { const v = Object.assign(new Vehicle(), d, { registrationStatus: 'Active', ownerLicenseNumber: owner }); db.vehicles.push(v); return v; }
    }
    class AccidentRecord { static findByPlate(p) { return db.accidents.filter(a => a.plateNumber === p); } }
    class StatusChange {
      static create(ticketNumber, oldStatus, newStatus, changedBy) { db.changes.push({ changeId: 'C' + (db.changes.length + 1), ticketNumber, oldStatus, newStatus, changedBy, changedAt: new Date().toISOString() }); }
    }
    const TRANSITIONS = { Unpaid: ['Paid', 'Cancelled', 'Disputed'], Disputed: ['Unpaid', 'Cancelled', 'Paid'], Paid: [], Cancelled: [] };
    class Ticket {
      static find(no) { return db.tickets.find(t => t.ticketNumber === no); }
      static findByPlates(plates) { return db.tickets.filter(t => plates.includes(t.plateNumber)); }
      static create(plate, offence, location, fine, officerId) {
        const t = Object.assign(new Ticket(), { ticketNumber: 'T-' + nextTicket++, issueDate: day(), dueDate: day(30), offence, location, fineAmount: fine, status: 'Unpaid', plateNumber: plate, issuedBy: officerId });
        db.tickets.push(t); return t;
      }
      canBePaid() { return this.status === 'Unpaid'; }
      markPaid() { this.status = 'Paid'; }
      isValidTransition(s) { return TRANSITIONS[this.status].includes(s); }
      setStatus(s) { this.status = s; }
    }
    const PaymentGateway = {
      supportedMethods: ['Apple Pay', 'Google Pay', 'Card'],
      outcome: 'approved',          // approved | declined | cancelled | lost
      charges: new Map(),
      authorize(amount, method, reference) {
        if (this.outcome === 'declined' || this.outcome === 'cancelled') return this.outcome;
        this.charges.set(reference, amount);
        return this.outcome === 'lost' ? null : 'approved';   // null: charged, but the answer never arrived
      },
      lookup(reference) { return this.charges.has(reference) ? 'approved' : 'declined'; }
    };
    class Receipt {
      static create(paymentId, amount) { const r = { receiptNumber: 'R-' + (db.receipts.length + 1), paymentId, amountPaid: amount, issuedAt: day() }; db.receipts.push(r); return r; }
    }
    const Payment = {
      process(ticketNumber, amount, method) {
        const p = { paymentId: 'P-' + (db.payments.length + 1), ticketNumber, amount, method, reference: 'REF-' + ticketNumber + '-' + (db.payments.length + 1), status: 'Pending', timestamp: Date.now() };
        db.payments.push(p);
        let result = PaymentGateway.authorize(amount, method, p.reference);
        const recovered = result === null;
        if (recovered) result = PaymentGateway.lookup(p.reference);
        p.status = result === 'approved' ? 'Approved' : result === 'cancelled' ? 'Cancelled' : 'Declined';
        return { status: p.status, recovered, receipt: p.status === 'Approved' ? Receipt.create(p.paymentId, amount) : null };
      }
    };
    const Authenticator = {
      activeSessions: new Map(), maxFailedAttempts: 5, lockDuration: 15 * 60 * 1000,
      hashPassword: hash,
      authenticate(id, password) {
        const account = Driver.findByLicense(id) || Officer.findById(id);
        if (!account) return null;
        if (account.lockedUntil > Date.now()) return { locked: true };
        if (!account.verifyPassword(password)) { this.recordFailure(account); return account.lockedUntil > Date.now() ? { locked: true } : null; }
        account.failedAttempts = 0;
        return this.createSession(id, account instanceof Officer ? account.role : 'Driver');
      },
      createSession(userId, role) { const token = Math.random().toString(36).slice(2); this.activeSessions.set(token, { userId, role, expires: Date.now() + 36e5 }); return { token, role, userId }; },
      recordFailure(a) { if (++a.failedAttempts >= this.maxFailedAttempts) { a.lockedUntil = Date.now() + this.lockDuration; a.failedAttempts = 0; } },
      validate(token) { const s = this.activeSessions.get(token); return s && s.expires > Date.now() ? s : null; },
      authorize(token, permission) { const s = this.validate(token); const o = s && Officer.findById(s.userId); return o && o.hasPermission(permission) ? o.officerId : null; }
    };

    // ---- Publisher-Subscriber pattern ----
    const TicketPublisher = {
      subscribers: {},
      subscribe(type, subscriber) { (this.subscribers[type] = this.subscribers[type] || []).push(subscriber); },
      publish(type, data) { (this.subscribers[type] || []).forEach(s => s.update(type, data)); }
    };
    const HistorySubscriber = {
      update(type, { ticket, oldStatus, changedBy }) { StatusChange.create(ticket.ticketNumber, oldStatus, ticket.status, changedBy); }
    };
    const NotificationSubscriber = {
      update(type, { ticket }) {
        const owner = Driver.findByLicense(Vehicle.findByPlate(ticket.plateNumber).ownerLicenseNumber);
        if (type === 'TicketIssued') owner.notifyNewTicket(ticket.ticketNumber);
        else owner.notifyStatusChange(ticket.ticketNumber, ticket.status);
      }
    };
    TicketPublisher.subscribe('TicketIssued', NotificationSubscriber);
    TicketPublisher.subscribe('StatusChanged', HistorySubscriber);
    TicketPublisher.subscribe('StatusChanged', NotificationSubscriber);

    const fail = error => ({ ok: false, error });
    const ok = data => ({ ok: true, ...data });

    class Controller {
      constructor() { this.sessionToken = null; }
      session() { return Authenticator.validate(this.sessionToken); }
      driverId() { const s = this.session(); return s && s.role === 'Driver' ? s.userId : null; }
      logout() { Authenticator.activeSessions.delete(this.sessionToken); this.sessionToken = null; }
      login(id, password) {
        if (!id || !password) return fail('Enter your ID and password.');
        const s = Authenticator.authenticate(id.trim(), password);
        if (s && s.locked) return fail('Account locked for 15 minutes.');
        if (!s) return fail('Incorrect ID or password.');
        this.sessionToken = s.token; return ok({ role: s.role });
      }
      register(licenseNo, name, address, password, confirm) {
        if (!License.findByNumber(licenseNo)) return fail('No matching licence record.');
        if (Driver.findByLicense(licenseNo)) return fail('This licence is already registered.');
        if (!name.trim() || !address.trim()) return fail('Name and address are required.');
        if (password.length < 8 || !/\d/.test(password)) return fail('Use at least 8 characters and one number.');
        if (password !== confirm) return fail('Passwords do not match.');
        Driver.create(licenseNo, name.trim(), address.trim(), Authenticator.hashPassword(password)); return ok();
      }
      viewTickets() { const id = this.driverId(); if (!id) return fail('Please sign in.'); return ok({ tickets: Ticket.findByPlates(Vehicle.findByOwner(id).map(v => v.plateNumber)) }); }
      selectTicket(no) {
        const id = this.driverId(), t = Ticket.find(no);
        if (!id) return fail('Please sign in.'); if (!t) return fail('Ticket not found.');
        if (!Vehicle.isOwnedBy(t.plateNumber, id)) return fail('Access denied.');
        return ok({ ticket: t });
      }
      payTicket(no, method) {
        const r = this.selectTicket(no); if (!r.ok) return r;
        if (!r.ticket.canBePaid()) return fail('This ticket cannot be paid.');
        if (!PaymentGateway.supportedMethods.includes(method)) return fail('Unsupported payment method.');
        const p = Payment.process(no, r.ticket.fineAmount, method);
        if (p.status !== 'Approved') return fail(`Payment ${p.status.toLowerCase()}. The ticket is still Unpaid.`);
        const oldStatus = r.ticket.status; r.ticket.markPaid();
        TicketPublisher.publish('StatusChanged', { ticket: r.ticket, oldStatus, changedBy: 'SYSTEM' });
        return ok({ receipt: p.receipt, recovered: p.recovered });
      }
      viewCars() { const id = this.driverId(); return id ? ok({ cars: Vehicle.findByOwner(id) }) : fail('Please sign in.'); }
      viewCar(plate) {
        const id = this.driverId(); if (!id) return fail('Please sign in.');
        if (!Vehicle.isOwnedBy(plate, id)) return fail('Access denied.');
        return ok({ car: Vehicle.findByPlate(plate), tickets: Ticket.findByPlates([plate]), accidents: AccidentRecord.findByPlate(plate) });
      }
      registerVehicle(plate, vin, make, model, year) {
        const id = this.driverId(); if (!id) return fail('Please sign in.');
        plate = plate.trim().toUpperCase();
        if (!plate || vin.trim().length !== 17 || !make.trim() || !model.trim() || !(+year >= 1900 && +year <= new Date().getFullYear() + 1)) return fail('Check all fields. A VIN has 17 characters.');
        if (Vehicle.plateRegistered(plate)) return fail('That plate is already registered.');
        Driver.findByLicense(id).addVehicle({ plateNumber: plate, vin: vin.trim(), make, model, year: +year }); return ok();
      }
      viewLicense() { const id = this.driverId(); if (!id) return fail('Please sign in.'); const l = License.findByNumber(id); return l ? ok({ license: l }) : fail('Licence information unavailable.'); }
      changeLocation(a) { const id = this.driverId(); if (!id) return fail('Please sign in.'); return Driver.findByLicense(id).updateAddress(a) ? ok() : fail('Invalid address. Your old address was kept.'); }
      issueTicket(plate, offence, location, fine) {
        const officer = Authenticator.authorize(this.sessionToken, 'ISSUE_TICKET'); if (!officer) return fail('Access denied.');
        const v = Vehicle.findByPlate(plate.trim().toUpperCase()); if (!v) return fail('Unknown plate. No ticket created.');
        if (!offence.trim() || !location.trim() || !(+fine > 0)) return fail('Enter offence, location and a fine above zero.');
        const t = Ticket.create(v.plateNumber, offence.trim(), location.trim(), +fine, officer);
        TicketPublisher.publish('TicketIssued', { ticket: t }); return ok({ ticket: t });
      }
      verifyTicket(no) {
        if (!Authenticator.authorize(this.sessionToken, 'VERIFY_TICKET')) return fail('Access denied.');
        const t = Ticket.find(no.trim().toUpperCase()); return t ? ok({ ticket: t }) : fail('Ticket not found.');
      }
      updateStatus(no, status) {
        const officer = Authenticator.authorize(this.sessionToken, 'UPDATE_STATUS'); if (!officer) return fail('Access denied.');
        const t = Ticket.find(no.trim().toUpperCase()); if (!t) return fail('Ticket not found.');
        if (!t.isValidTransition(status)) return fail(`A ${t.status} ticket cannot change to ${status}.`);
        const oldStatus = t.status; t.setStatus(status);
        TicketPublisher.publish('StatusChanged', { ticket: t, oldStatus, changedBy: officer });
        return ok({ ticket: t });
      }
    }

    // ---- sample data (all fictional) ----
    const lic = (licenseNumber, licenseClass) => db.licenses.push({ licenseNumber, licenseClass, expiryDate: '2029-05-31', status: 'Valid' });
    lic('D1234', 'G'); lic('D5678', 'G2'); lic('D9999', 'G');
    Driver.create('D1234', 'Sam Driver', '12 Sample Street, Testville', hash('drive123'));
    Driver.create('D5678', 'Alex Example', '98 Placeholder Road, Testville', hash('drive456'));
    db.officers.push(new Officer({ officerId: 'OFF01', name: 'Officer Demo', role: 'Officer', passwordHash: hash('police123') }));
    Vehicle.create({ plateNumber: 'DEMO 101', vin: '1HGDEMO0000000001', make: 'Honda', model: 'Civic', year: 2021 }, 'D1234');
    Vehicle.create({ plateNumber: 'DEMO 202', vin: '2TDEMO00000000002', make: 'Toyota', model: 'RAV4', year: 2019 }, 'D1234');
    Vehicle.create({ plateNumber: 'DEMO 303', vin: '3FDEMO00000000003', make: 'Ford', model: 'Focus', year: 2018 }, 'D5678');
    const seed = (no, plate, offence, location, fine, status) => db.tickets.push(Object.assign(new Ticket(), { ticketNumber: no, issueDate: day(-10), dueDate: day(20), offence, location, fineAmount: fine, status, plateNumber: plate, issuedBy: 'OFF01' }));
    seed('T-1001', 'DEMO 101', 'Speeding', 'Main St at 1st Ave', 95, 'Unpaid');
    seed('T-1002', 'DEMO 202', 'Parking in a no-parking zone', '40 Sample Street', 50, 'Paid');
    seed('T-1003', 'DEMO 303', 'Red light', 'King Rd at 5th Ave', 325, 'Unpaid');
    db.accidents.push({ accidentId: 'A-1', date: '2025-02-14', location: 'Lakeshore test lot', description: 'Minor rear bumper damage', plateNumber: 'DEMO 101' });

    return { app: new Controller(), db, PaymentGateway, Authenticator };
  }
  if (typeof module !== 'undefined') module.exports = createApp; else root.createApp = createApp;
})(this);
