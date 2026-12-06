(function () {
  "use strict";

  const KEY = "teegrid.demo.v3";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h2M14 14h2M8 17h2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-7"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="m20 6-11 11-5-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    flag: '<path d="M4 22V4c4-2 8 2 12 0v9c-4 2-8-2-12 0"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    up: '<path d="M7 17 17 7M8 7h9v9"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    spark: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 16.5 19.7 18l1.5.7-1.5.7L19 21l-.7-1.6-1.5-.7 1.5-.7Z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    wallet: '<path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v14H5a2 2 0 0 1-2-2V5"/><path d="M16 13h2"/>',
    coffee: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="m7.5 8.5 2-2M11 6l1.5 2.5M15.5 7l.5 3M18 11.5l-2.5 1M17 16l-3 .5M13 19l-1.5-2.5M8.5 17.5 8 14.5M6 13l2.5-1"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5Z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>',
    play: '<path d="m8 5 11 7-11 7Z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14"/>',
    mute: '<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="m16 9 5 6M21 9l-5 6"/>',
    expand: '<path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5"/>',
    external: '<path d="M14 3h7v7M21 3l-9 9"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>',
    userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    receipt: '<path d="M5 3v18l2-1.5L9 21l2-1.5L13 21l2-1.5L17 21l2-1.5V3l-2 1.5L15 3l-2 1.5L11 3 9 4.5 7 3Z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>',
    zap: '<path d="M13 2 3 14h8l-1 8 10-12h-8Z"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9M16 3h5v5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
    playcircle: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z"/>',
    ticket: '<path d="M2 9a3 3 0 0 1 0 6v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3a3 3 0 0 1 0-6V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 11v2M13 17v2"/>'
  };

  function icon(name, cls) {
    return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.info) + "</svg>";
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rand = rng(78031);
  const pick = a => a[Math.floor(rand() * a.length)];
  const int = (a, b) => Math.floor(a + rand() * (b - a + 1));
  const iso = d => d.toISOString().slice(0, 10);
  const addDays = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); };
  const pad = n => String(n).padStart(2, "0");
  const timeLabel = t => { const [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "PM" : "AM"; const hh = h % 12 || 12; return hh + ":" + pad(m) + " " + ap; };
  const dayLabel = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  function seed() {
    const first = ["Faisal", "Layla", "Omar", "Sara", "Khalid", "Noura", "Abdullah", "Reem", "Yousef", "Hessa", "Majed", "Dana", "Turki", "Maya", "James", "Amina", "Saud", "Lina", "Ziad", "Farah"];
    const last = ["Al-Harbi", "Al-Nasser", "Al-Sudairi", "Al-Qahtani", "Al-Dosari", "Al-Otaibi", "Al-Shammari", "Al-Zahrani", "Al-Mutairi", "Al-Tamimi", "Al-Ghamdi", "Al-Juhani", "Al-Shehri", "Haddad", "Whitfield", "Rahman", "Al-Faisal", "Kassem", "Al-Azziz", "Noor"];
    const tiers = ["Platinum", "Gold", "Gold", "Silver", "Silver", "Social", "Corporate", "Guest"];
    const tags = ["Weekend golfer", "Academy parent", "Corporate", "Tee-sheet regular", "Food & beverage", "New member", "High value", "Waitlist regular"];

    const customers = [];
    for (let i = 0; i < 18; i++) {
      const name = first[i] + " " + last[i];
      const tier = tiers[i % tiers.length];
      const rounds = int(4, 96);
      customers.push({
        id: "C-" + (1001 + i),
        name,
        email: name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "") + "@example.com",
        phone: "+966 5" + int(0, 9) + " " + int(100, 999) + " " + int(1000, 9999),
        tier,
        joined: addDays(-int(30, 1500)),
        rounds,
        handicap: (rand() * 28).toFixed(1),
        lifetime: int(1800, 92000),
        balance: rand() > .72 ? int(120, 2400) : 0,
        company: tier === "Corporate" ? pick(["Aramco", "STC", "SABIC", "PIF", "Al Rajhi"]) : "",
        tags: [pick(tags), rand() > .5 ? pick(tags) : ""].filter(Boolean),
        notes: ""
      });
    }

    const products = [
      { id: "P-01", name: "Green fee · 18 holes", cat: "Golf", price: 350, stock: 999, icon: "flag" },
      { id: "P-02", name: "Twilight nine", cat: "Golf", price: 195, stock: 999, icon: "sun" },
      { id: "P-03", name: "Cart · 18 holes", cat: "Golf", price: 90, stock: 24, icon: "ball" },
      { id: "P-04", name: "Caddie service", cat: "Golf", price: 150, stock: 18, icon: "users" },
      { id: "P-05", name: "Range bucket · 100", cat: "Golf", price: 45, stock: 140, icon: "layers" },
      { id: "P-06", name: "Pro V1 sleeve", cat: "Retail", price: 85, stock: 46, icon: "ball" },
      { id: "P-07", name: "Cabretta glove", cat: "Retail", price: 120, stock: 31, icon: "bag" },
      { id: "P-08", name: "Club cap", cat: "Retail", price: 95, stock: 52, icon: "star" },
      { id: "P-09", name: "Arabic coffee", cat: "Food", price: 22, stock: 200, icon: "coffee" },
      { id: "P-10", name: "Dates plate", cat: "Food", price: 18, stock: 200, icon: "coffee" },
      { id: "P-11", name: "Club sandwich", cat: "Food", price: 48, stock: 80, icon: "coffee" },
      { id: "P-12", name: "Lesson · 30 min", cat: "Academy", price: 250, stock: 999, icon: "users" },
      { id: "P-13", name: "Club fitting", cat: "Academy", price: 400, stock: 999, icon: "settings" },
      { id: "P-14", name: "Guest pass", cat: "Golf", price: 300, stock: 999, icon: "ticket" }
    ];

    const times = ["06:30", "06:40", "07:00", "07:10", "07:50", "08:20", "09:10", "09:30", "11:20", "12:10", "13:00", "13:40", "14:20", "15:10", "16:00", "16:30", "17:10"];
    const sources = ["Member app", "Front desk", "Online", "Phone"];
    const statuses = ["confirmed", "confirmed", "confirmed", "checked-in", "checked-in", "confirmed"];
    const bookings = times.map((t, i) => {
      const c = customers[i % customers.length];
      const players = int(1, 4);
      const greenFee = 350 * players;
      return {
        id: "b" + (i + 1),
        ref: "TG-" + (4821 + i),
        customerId: c.id,
        guest: i % 5 === 4 ? "Guest of " + c.name.split(" ")[0] : "",
        date: addDays(0),
        time: t,
        course: i > 12 ? "Academy" : "Championship",
        players,
        status: statuses[i % statuses.length],
        total: greenFee + (i % 3 === 0 ? 90 : 0),
        source: sources[i % sources.length],
        notes: i === 3 ? "Birthday round — cake at the turn." : "",
        createdAt: addDays(-int(1, 12)),
        payment: i % 4 === 0 ? "House account" : i % 3 === 0 ? "Card" : "Paid online"
      };
    });

    const orderSpecs = [
      ["P-01", "P-03", "P-09"], ["P-09", "P-11"], ["P-06", "P-08"], ["P-02"], ["P-04", "P-10"],
      ["P-12"], ["P-05", "P-09"], ["P-01", "P-03", "P-11", "P-10"], ["P-07"], ["P-13"], ["P-03", "P-05"],
      ["P-06", "P-09", "P-11"], ["P-02", "P-03"], ["P-01", "P-09"]
    ];
    const orders = orderSpecs.map((ids, i) => {
      const items = ids.map(id => {
        const p = products.find(x => x.id === id);
        const qty = p.cat === "Food" || p.cat === "Retail" ? int(1, 3) : 1;
        return { id: p.id, name: p.name, price: p.price, qty };
      });
      const subtotal = items.reduce((s, x) => s + x.price * x.qty, 0);
      const c = customers[(i * 3) % customers.length];
      return {
        id: "o" + (i + 1),
        ref: "POS-" + (7120 + i),
        customerId: i % 4 === 3 ? null : c.id,
        customerName: i % 4 === 3 ? "Walk-in guest" : c.name,
        items,
        subtotal,
        vat: Math.round(subtotal * 0.15),
        total: subtotal + Math.round(subtotal * 0.15),
        method: i % 3 === 0 ? "Card" : i % 3 === 1 ? "House account" : "Apple Pay",
        status: i === 9 ? "refunded" : "paid",
        time: pad(7 + (i % 10)) + ":" + pick(["05", "18", "24", "37", "46", "52"]),
        date: addDays(0)
      };
    });

    const events = [
      { id: "E-01", title: "Riyadh Club Championship", type: "Tournament", date: addDays(5), time: "07:00", course: "Championship", capacity: 120, registered: 84, fee: 450, status: "Registration open", desc: "36 holes of stroke play across two days, with a cut after round one." },
      { id: "E-02", title: "Junior Academy Clinic", type: "Clinic", date: addDays(9), time: "16:00", course: "Academy", capacity: 24, registered: 18, fee: 150, status: "Almost full", desc: "Short game, putting, and course etiquette for ages 7–14." },
      { id: "E-03", title: "Twilight League · Week 8", type: "League", date: addDays(14), time: "17:30", course: "Championship", capacity: 72, registered: 40, fee: 120, status: "Registration open", desc: "Nine-hole team scramble with F&B at the terrace after play." },
      { id: "E-04", title: "Corporate Shotgun · STC", type: "Corporate", date: addDays(21), time: "08:00", course: "Championship", capacity: 144, registered: 96, fee: 600, status: "Deposit pending", desc: "Full-course shotgun with branding, breakfast, and prize ceremony." }
    ];

    const registrations = [];
    let rn = 1;
    events.forEach(e => {
      const count = Math.min(e.registered, 6);
      for (let i = 0; i < count; i++) {
        const c = customers[(rn * 5) % customers.length];
        registrations.push({ id: "R-" + rn, eventId: e.id, customerId: c.id, status: i === 2 ? "checked-in" : "confirmed", paid: i !== 3 });
        rn++;
      }
    });

    const waitlist = [
      { id: "W-01", name: "Nawaf Al-Rashid", phone: "+966 55 220 8814", date: addDays(0), window: "07:00 – 09:00", players: 4, created: "06:42" },
      { id: "W-02", name: "Dana Al-Juhani", phone: "+966 50 664 1930", date: addDays(0), window: "16:00 – 17:30", players: 2, created: "08:15" },
      { id: "W-03", name: "Michael Chen", phone: "+966 54 771 9032", date: addDays(1), window: "08:00 – 10:00", players: 3, created: "09:03" }
    ];

    const team = [
      { id: "T-01", name: "Hassan Al-Malki", role: "Owner", email: "hassan@riyadhgolf.sa", access: "Full access", last: "2 min ago" },
      { id: "T-02", name: "Aisha Rahman", role: "General Manager", email: "aisha@riyadhgolf.sa", access: "All operations", last: "1 hr ago" },
      { id: "T-03", name: "Pablo Herrera", role: "Head Professional", email: "pablo@riyadhgolf.sa", access: "Academy, tee sheet", last: "Yesterday" },
      { id: "T-04", name: "Nadia Farouk", role: "Finance", email: "nadia@riyadhgolf.sa", access: "Reports, billing", last: "3 days ago" },
      { id: "T-05", name: "Ali Saleh", role: "Front Desk", email: "ali@riyadhgolf.sa", access: "Bookings, POS", last: "Just now" }
    ];

    const audit = [
      { id: "A-01", at: "09:42", actor: "Ali Saleh", action: "Checked in booking TG-4824", target: "Tee sheet" },
      { id: "A-02", at: "09:18", actor: "Aisha Rahman", action: "Published December member statement", target: "Billing" },
      { id: "A-03", at: "08:57", actor: "System", action: "Waitlist offer sent to 3 players", target: "Automation" },
      { id: "A-04", at: "08:31", actor: "Ali Saleh", action: "Refunded order POS-7129 — duplicate charge", target: "POS" },
      { id: "A-05", at: "08:04", actor: "Nadia Farouk", action: "Exported revenue ledger · November", target: "Reports" },
      { id: "A-06", at: "07:12", actor: "System", action: "No-show fee applied to C-1007", target: "Bookings" },
      { id: "A-07", at: "06:55", actor: "Pablo Herrera", action: "Opened junior clinic registration", target: "Events" },
      { id: "A-08", at: "06:40", actor: "Aisha Rahman", action: "Changed weekend peak pricing guardrail", target: "Settings" }
    ];

    return {
      version: 3,
      createdAt: new Date().toISOString(),
      tenant: {
        name: "Riyadh Golf Club",
        legal: "Riyadh Golf Club LLC",
        slug: "riyadh-golf-club",
        currency: "SAR",
        vat: 15,
        timezone: "Asia/Riyadh",
        phone: "+966 11 000 4000",
        email: "hello@riyadhgolf.sa",
        address: "Exit 33, North Ring Road, Riyadh 13315",
        brand: { pine: "#0b3b2e", brass: "#c8a24a" },
        policies: { cancellation: 24, noShow: 100, memberWindow: 14, guestWindow: 3, autoWaitlist: true, dynamicPricing: true, requireCard: true }
      },
      customers, products, bookings, orders, events, registrations, waitlist, team, audit,
      integrations: [
        { id: "stripe", name: "Stripe", desc: "Cards, Apple Pay, refunds", status: "Connected", mark: "S" },
        { id: "xero", name: "Xero", desc: "Daily revenue and VAT journal", status: "Connected", mark: "X" },
        { id: "mailchimp", name: "Mailchimp", desc: "Member segments and campaigns", status: "Preview", mark: "M" },
        { id: "whatsapp", name: "WhatsApp Cloud", desc: "Booking and waitlist messages", status: "Preview", mark: "W" }
      ],
      automations: [
        { id: "waitlist", name: "Waitlist auto-offer", desc: "Offer cancellations to the waitlist for 15 minutes before public release.", on: true },
        { id: "noshow", name: "No-show protection", desc: "Apply the published policy after 15 minutes and notify the member.", on: true },
        { id: "statements", name: "Monthly statements", desc: "Email house-account statements on the first business day.", on: false },
        { id: "birthday", name: "Birthday round", desc: "Send a complimentary nine-hole invite seven days before.", on: true }
      ],
      customFields: [
        { id: "CF-01", name: "Handicap index", type: "Number", applies: "Members" },
        { id: "CF-02", name: "Academy level", type: "Select", applies: "Juniors" },
        { id: "CF-03", name: "Dietary notes", type: "Text", applies: "All customers" }
      ],
      notifications: [
        { title: "Waitlist filled 07:10", body: "Nawaf Al-Rashid accepted the offer. Booking TG-4839 confirmed.", time: "4 min ago", unread: true },
        { title: "No-show policy applied", body: "C-1007 · 07:00 Championship. SAR 350 charged to house account.", time: "31 min ago", unread: true },
        { title: "Low stock · Pro V1 sleeve", body: "8 units left in the golf shop. Reorder point is 12.", time: "1 hr ago", unread: false }
      ]
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.version === 3) return s;
      }
    } catch (e) {}
    const s = seed();
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  let state = load();
  const memory = {};

  function save() {
    memory[KEY] = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function reset() {
    state = seed();
    save();
    applyBrand();
    location.reload();
  }

  function money(n, decimals) {
    const v = Number(n) || 0;
    return "SAR " + v.toLocaleString("en-SA", { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 });
  }

  function num(n) { return (Number(n) || 0).toLocaleString("en-SA"); }

  function initials(name) {
    return String(name || "?").split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  }

  function today() { return addDays(0); }

  function applyBrand() {
    const b = state.tenant.brand || {};
    if (b.pine) { document.documentElement.style.setProperty("--pine", b.pine); }
    if (b.brass) { document.documentElement.style.setProperty("--brass", b.brass); }
  }

  const PAGES = [
    { key: "dashboard", label: "Overview", file: "dashboard.html", icon: "grid", group: "Operations" },
    { key: "tee-sheet", label: "Tee sheet", file: "tee-sheet.html", icon: "calendar", group: "Operations" },
    { key: "booking", label: "Online booking", file: "booking.html", icon: "globe", group: "Operations" },
    { key: "pos", label: "Point of sale", file: "pos.html", icon: "bag", group: "Operations", badge: "Live" },
    { key: "events", label: "Events", file: "events.html", icon: "trophy", group: "Club" },
    { key: "customers", label: "Customers", file: "customers.html", icon: "users", group: "Club" },
    { key: "reports", label: "Reports", file: "reports.html", icon: "chart", group: "Club" },
    { key: "settings", label: "Settings", file: "settings.html", icon: "settings", group: "System" }
  ];

  function navHTML(active) {
    const groups = ["Operations", "Club", "System"];
    let html = '<a href="dashboard.html" class="brand"><span class="brand-mark">' + icon("ball") + '</span><span class="brand-name">TeeGrid</span></a>';
    html += '<div class="club"><span class="club-badge">RG</span><div><div class="club-name">' + esc(state.tenant.name) + '</div><div class="club-role">' + esc(state.tenant.slug) + '</div></div></div>';
    groups.forEach(g => {
      html += '<div class="nav-group"><div class="nav-label">' + g + '</div>';
      PAGES.filter(p => p.group === g).forEach(p => {
        const current = p.key === active ? ' aria-current="page"' : "";
        html += '<a class="nav-link" href="' + p.file + '" data-page="' + p.key + '"' + current + '>' + icon(p.icon) + '<span>' + p.label + '</span>' + (p.badge ? '<span class="pill brass" style="margin-left:auto;font-size:7px;padding:1px 5px">' + p.badge + '</span>' : '') + '</a>';
      });
      html += '</div>';
    });
    html += '<div class="sidebar-foot"><span class="avatar">AM</span><div class="sidebar-user">Aisha Rahman<small>General Manager</small></div><button class="icon-btn tooltip" style="margin-left:auto;border:0;background:transparent;color:rgba(251,248,241,.6)" data-tip="Sign out" aria-label="Sign out" onclick="Demo.toast(\'Demo mode — you are always signed in\')">' + icon("logout") + '</button></div>';
    return html;
  }

  function topHTML(active, page) {
    return '<button class="icon-btn mobile-menu" id="mobile-menu" aria-label="Open navigation" aria-expanded="false">' + icon("menu") + '</button>' +
      '<div class="crumbs"><span>' + esc(state.tenant.name) + '</span><span class="sep">/</span><b>' + esc(page.label) + '</b></div>' +
      '<div class="topbar-spacer"></div>' +
      '<button class="searchbtn" id="palette-open" aria-label="Search TeeGrid (Command K)">' + icon("search") + '<span>Search anything</span><kbd>⌘K</kbd></button>' +
      '<span class="top-date">' + new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) + '</span>' +
      '<button class="icon-btn tooltip" id="notif-btn" data-tip="Notifications" aria-label="Notifications">' + icon("bell") + '</button>' +
      '<button class="icon-btn tooltip" data-tip="Language: English" aria-label="Switch language" onclick="Demo.toast(\'Arabic interface ships in the full product\')">' + icon("globe") + '</button>' +
      '<button class="btn btn-primary btn-sm" onclick="Demo.quickBooking()">' + icon("plus") + '<span>New booking</span></button>' +
      '<span class="avatar" style="width:32px;height:32px;background:var(--pine);color:var(--brass-soft)" aria-hidden="true">AM</span>';
  }

  function mount(opts) {
    const active = opts.active;
    const page = PAGES.find(p => p.key === active) || PAGES[0];
    document.title = page.label + " · TeeGrid Demo";
    const sb = $("#sidebar");
    if (sb) sb.innerHTML = navHTML(active);
    const tb = $("#topbar");
    if (tb) tb.innerHTML = topHTML(active, page);
    applyBrand();

    const menu = $("#mobile-menu");
    const scrim = $("#sidebar-scrim");
    if (menu) {
      menu.addEventListener("click", () => {
        const open = sb.classList.toggle("open");
        if (scrim) scrim.classList.toggle("open", open);
        menu.setAttribute("aria-expanded", String(open));
      });
    }
    if (scrim) scrim.addEventListener("click", () => {
      sb.classList.remove("open");
      scrim.classList.remove("open");
      if (menu) menu.setAttribute("aria-expanded", "false");
    });

    $$(".nav-link").forEach(a => {
      a.addEventListener("click", e => {
        if (window.parent !== window && a.dataset.page) {
          e.preventDefault();
          window.parent.postMessage({ type: "teegrid:navigate", page: a.dataset.page }, "*");
          return;
        }
        if (window.parent === window) {
          e.preventDefault();
          location.href = a.getAttribute("href");
        }
      });
    });

    const notif = $("#notif-btn");
    if (notif) notif.addEventListener("click", showNotifications);
    const po = $("#palette-open");
    if (po) po.addEventListener("click", openPalette);
    document.addEventListener("keydown", e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
      if (e.key === "Escape") { closeModal(); closeDrawer(); closePalette(); }
    });

    $$(".reveal").forEach(el => {
      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { el.classList.add("in"); io.unobserve(el); } }), { threshold: .08 });
        io.observe(el);
      } else el.classList.add("in");
    });
    const dateEls = $$("[data-today]");
    dateEls.forEach(el => el.textContent = dayLabel(today()));
    return state;
  }

  let modalEl, drawerEl;
  function openModal(o) {
    closeModal();
    const root = $("#modal-root") || document.body;
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.innerHTML = '<div class="modal ' + (o.size === "lg" ? "modal-lg" : "") + '" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<div class="modal-head"><div><h2 id="modal-title">' + o.title + '</h2>' + (o.subtitle ? '<p>' + o.subtitle + '</p>' : '') + '</div><button class="icon-btn" data-close aria-label="Close dialog">' + icon("close") + '</button></div>' +
      '<div class="modal-body">' + o.body + '</div>' + (o.foot ? '<div class="modal-foot">' + o.foot + '</div>' : '') + '</div>';
    root.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add("open"));
    wrap.addEventListener("click", e => {
      if (e.target === wrap || e.target.closest("[data-close]")) closeModal();
    });
    modalEl = wrap;
    const first = wrap.querySelector("input, select, textarea, button:not([data-close])");
    if (first) setTimeout(() => first.focus(), 80);
    return wrap;
  }
  function closeModal() {
    if (!modalEl) return;
    const m = modalEl;
    m.classList.remove("open");
    modalEl = null;
    setTimeout(() => m.remove(), 240);
  }

  function openDrawer(o) {
    closeDrawer();
    const root = $("#drawer-root") || document.body;
    const wrap = document.createElement("div");
    wrap.className = "drawer-backdrop";
    const d = document.createElement("aside");
    d.className = "drawer";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-modal", "true");
    d.setAttribute("aria-label", o.title.replace(/<[^>]+>/g, ""));
    d.innerHTML = '<div class="drawer-head"><div><div class="kicker">' + (o.kicker || "Details") + '</div><h2>' + o.title + '</h2>' + (o.subtitle ? '<p class="small muted" style="margin-top:3px">' + o.subtitle + '</p>' : '') + '</div><button class="icon-btn" data-close aria-label="Close panel">' + icon("close") + '</button></div>' +
      '<div class="drawer-body">' + o.body + '</div>' + (o.foot ? '<div class="drawer-foot">' + o.foot + '</div>' : '');
    wrap.appendChild(d);
    root.appendChild(wrap);
    requestAnimationFrame(() => { wrap.classList.add("open"); d.classList.add("open"); });
    wrap.addEventListener("click", e => {
      if (e.target === wrap || e.target.closest("[data-close]")) closeDrawer();
    });
    drawerEl = { wrap, d };
    const first = d.querySelector("button:not([data-close])");
    if (first) setTimeout(() => first.focus(), 100);
    return d;
  }
  function closeDrawer() {
    if (!drawerEl) return;
    const { wrap, d } = drawerEl;
    wrap.classList.remove("open");
    d.classList.remove("open");
    drawerEl = null;
    setTimeout(() => wrap.remove(), 300);
  }

  function toast(msg) {
    let t = $("#demo-toast");
    if (!t) { t = document.createElement("div"); t.id = "demo-toast"; t.className = "toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); document.body.appendChild(t); }
    t.innerHTML = icon("check") + "<span>" + msg + "</span>";
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("show"), 2800);
  }

  function showNotifications() {
    const items = state.notifications.map(n => '<div class="list-row"><span class="stat-icon">' + icon("bell") + '</span><div class="grow"><div style="font-size:11.5px;font-weight:700">' + esc(n.title) + '</div><div class="tiny muted" style="margin-top:2px">' + esc(n.body) + '</div><div class="tiny muted" style="margin-top:3px">' + esc(n.time) + '</div></div></div>').join("");
    openDrawer({ kicker: "Inbox", title: "Notifications", subtitle: "Operational signals, not noise.", body: items + '<div class="divider"></div><button class="btn btn-ghost btn-sm" style="width:100%" onclick="Demo.toast(\'All notifications marked as read\')">Mark all as read</button>', foot: '<span class="tiny muted">Demo data · production connects email, SMS, WhatsApp, and in-app.</span>' });
  }

  function openPalette() {
    closePalette();
    const commands = PAGES.map(p => ({ label: p.label, hint: "Go to screen", icon: p.icon, run: () => go(p.key) }))
      .concat([
        { label: "Academy & quiz", hint: "Open the learning section", icon: "spark", run: () => goParent("academy") },
        { label: "3D course game", hint: "Play The Living Club", icon: "playcircle", run: () => goParent("game") },
        { label: "Reset demo data", hint: "Restore the seeded club", icon: "refresh", run: reset },
        { label: "View source on GitHub", hint: "Repository", icon: "external", run: () => window.open("https://github.com/M0-AR/teegrid", "_blank") }
      ]);
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.id = "palette";
    wrap.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="Command palette" style="width:min(540px,100%)"><div style="padding:12px 14px;border-bottom:1px solid var(--line);display:flex;gap:9px;align-items:center">' + icon("search") + '<input id="palette-input" class="input" style="border:0;background:transparent;height:32px;font-size:14px" placeholder="Search screens, actions, and help…" aria-label="Search commands" autocomplete="off"></div><div id="palette-list" style="padding:6px;max-height:330px;overflow:auto"></div><div style="padding:8px 14px;border-top:1px solid var(--line);display:flex;gap:12px" class="tiny muted"><span>↑↓ navigate</span><span>↵ open</span><span>esc close</span></div></div>';
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add("open"));
    const input = $("#palette-input", wrap);
    const list = $("#palette-list", wrap);
    let idx = 0;
    function render(q) {
      const filtered = commands.filter(c => (c.label + " " + c.hint).toLowerCase().includes(q.toLowerCase()));
      idx = Math.min(idx, Math.max(0, filtered.length - 1));
      list.innerHTML = filtered.length ? filtered.map((c, i) => '<button data-i="' + i + '" style="display:flex;width:100%;align-items:center;gap:10px;padding:9px;border:0;border-radius:8px;background:' + (i === idx ? "var(--paper-deep)" : "transparent") + ';text-align:left"><span class="stat-icon">' + icon(c.icon) + '</span><span style="flex:1"><b style="font-size:11.5px">' + c.label + '</b><span class="tiny muted" style="display:block">' + c.hint + '</span></span><span class="tiny muted">↵</span></button>').join("") : '<div class="empty">No matches</div>';
      $$("[data-i]", list).forEach(b => b.addEventListener("click", () => { closePalette(); filtered[+b.dataset.i].run(); }));
      list._filtered = filtered;
    }
    render("");
    input.addEventListener("input", () => { idx = 0; render(input.value); });
    input.addEventListener("keydown", e => {
      const f = list._filtered || [];
      if (e.key === "ArrowDown") { e.preventDefault(); idx = Math.min(idx + 1, f.length - 1); render(input.value); }
      if (e.key === "ArrowUp") { e.preventDefault(); idx = Math.max(0, idx - 1); render(input.value); }
      if (e.key === "Enter" && f[idx]) { e.preventDefault(); closePalette(); f[idx].run(); }
    });
    wrap.addEventListener("click", e => { if (e.target === wrap) closePalette(); });
    setTimeout(() => input.focus(), 60);
  }
  function closePalette() {
    const p = $("#palette");
    if (!p) return;
    p.classList.remove("open");
    setTimeout(() => p.remove(), 220);
  }

  function go(key) {
    const p = PAGES.find(x => x.key === key);
    if (!p) return;
    if (window.parent !== window) window.parent.postMessage({ type: "teegrid:navigate", page: key }, "*");
    else location.href = p.file;
  }
  function goParent(anchor) {
    if (window.parent !== window) window.parent.postMessage({ type: "teegrid:goto", anchor }, "*");
    else location.href = "../index.html#" + anchor;
  }

  function confirmReset() {
    openModal({
      title: "Reset demo data?",
      subtitle: "Every screen returns to the seeded Riyadh Golf Club snapshot.",
      body: '<p class="small muted">Bookings, orders, customers, events, settings, and quiz progress are stored only in this browser. Resetting is instant and cannot be undone.</p>',
      foot: '<button class="btn btn-ghost" data-close>Keep my changes</button><button class="btn btn-primary" id="do-reset">Reset everything</button>'
    });
    $("#do-reset").addEventListener("click", reset);
  }

  function quickBooking(opts) {
    opts = opts || {};
    const customerOpts = state.customers.slice(0, 14).map(c => '<option value="' + c.id + '">' + esc(c.name) + ' · ' + esc(c.tier) + '</option>').join("");
    const timeOpts = [];
    for (let h = 6; h < 18; h++) for (let m = 0; m < 60; m += 10) timeOpts.push(pad(h) + ":" + pad(m));
    openModal({
      title: "New booking",
      subtitle: "Front desk booking · " + state.tenant.name,
      body: '<div class="grid grid-2">' +
        '<div class="field" style="grid-column:1/-1"><label for="qb-customer">Customer</label><select id="qb-customer" class="input">' + customerOpts + '<option value="guest">Guest · pay at check-in</option></select></div>' +
        '<div class="field"><label for="qb-date">Date</label><input id="qb-date" class="input" type="date" value="' + (opts.date || today()) + '"></div>' +
        '<div class="field"><label for="qb-course">Course</label><select id="qb-course" class="input"><option' + ((opts.course || "") === "Championship" ? " selected" : "") + '>Championship</option><option' + ((opts.course || "") === "Academy" ? " selected" : "") + '>Academy</option></select></div>' +
        '<div class="field"><label for="qb-time">Tee time</label><select id="qb-time" class="input">' + timeOpts.map(t => '<option ' + (t === (opts.time || "07:20") ? "selected" : "") + '>' + t + '</option>').join("") + '</select></div>' +
        '<div class="field"><label for="qb-players">Players</label><select id="qb-players" class="input"><option>1</option><option selected>2</option><option>3</option><option>4</option></select></div>' +
        '</div>' +
        '<div class="divider"></div><div class="between"><span class="small muted">Green fee · 18 holes</span><b id="qb-total" style="font-family:var(--display);font-size:22px">' + money(700) + '</b></div>' +
        '<p class="tiny muted" style="margin-top:6px">Member rate SAR 350 per player. VAT included. The slot is held for 10 minutes.</p>',
      foot: '<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" id="qb-create">Confirm booking</button>'
    });
    const players = $("#qb-players"), total = $("#qb-total");
    players.addEventListener("change", () => total.textContent = money(350 * Number(players.value)));
    $("#qb-create").addEventListener("click", () => {
      const cid = $("#qb-customer").value;
      const c = state.customers.find(x => x.id === cid);
      const n = Number(players.value);
      const b = {
        id: "b" + Date.now(), ref: "TG-" + Math.floor(5000 + Math.random() * 900),
        customerId: c ? c.id : null, guest: c ? "" : "Walk-in guest",
        date: $("#qb-date").value, time: $("#qb-time").value, course: $("#qb-course").value,
        players: n, status: "confirmed", total: 350 * n, source: "Front desk", notes: "",
        createdAt: today(), payment: "Pay at check-in"
      };
      state.bookings.push(b);
      save();
      closeModal();
      toast("Booking " + b.ref + " confirmed · " + timeLabel(b.time) + " · " + b.course);
      document.dispatchEvent(new CustomEvent("teegrid:refresh"));
    });
  }

  function exportCSV(name, rows) {
    const csv = rows.map(r => r.map(v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast("Downloaded " + name);
  }

  function ics(ev) {
    const dt = ev.date.replace(/-/g, "");
    const start = dt + "T" + ev.time.replace(":", "") + "00";
    const endHour = pad(Number(ev.time.slice(0, 2)) + 4);
    const end = dt + "T" + endHour + ev.time.slice(3) + "00";
    const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TeeGrid//Demo//EN", "BEGIN:VEVENT", "UID:" + ev.id + "@teegrid.demo", "DTSTAMP:" + dt + "T090000", "DTSTART:" + start, "DTEND:" + end, "SUMMARY:" + ev.title + " · " + state.tenant.name, "LOCATION:" + state.tenant.address, "DESCRIPTION:" + ev.desc, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const blob = new Blob([body], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = ev.id + "-teegrid.ics";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast("Calendar file downloaded");
  }

  function lineChart(series, o) {
    o = o || {};
    const w = o.width || 560, h = o.height || 170, p = 12;
    const all = series.flatMap(s => s.data);
    const max = Math.max.apply(null, all) * 1.12;
    const min = Math.min.apply(null, all) * 0.82;
    const n = series[0].data.length;
    const x = i => p + (i / (n - 1)) * (w - p * 2);
    const y = v => h - p - ((v - min) / (max - min || 1)) * (h - p * 2);
    let defs = "", body = "";
    const uid = "c" + Math.random().toString(36).slice(2, 7);
    series.forEach((s, si) => {
      const pts = s.data.map((v, i) => [x(i), y(v)]);
      const d = pts.map((pt, i) => (i ? "L" : "M") + pt[0].toFixed(1) + " " + pt[1].toFixed(1)).join(" ");
      const area = d + " L" + x(n - 1) + " " + (h - p) + " L" + x(0) + " " + (h - p) + " Z";
      defs += '<linearGradient id="g' + uid + si + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + s.color + '" stop-opacity=".22"/><stop offset="1" stop-color="' + s.color + '" stop-opacity="0"/></linearGradient>';
      if (s.fill !== false) body += '<path d="' + area + '" fill="url(#g' + uid + si + ')"/>';
      body += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
      if (s.dots !== false) body += pts.map((pt, i) => '<circle cx="' + pt[0] + '" cy="' + pt[1] + '" r="' + (i === n - 1 ? 3.5 : 2) + '" fill="' + (i === n - 1 ? s.color : "var(--paper-soft)") + '" stroke="' + s.color + '" stroke-width="1.5"><title>' + (s.label || "Value") + ": " + s.data[i] + '</title></circle>').join("");
    });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="' + esc(o.label || "Trend chart") + '" preserveAspectRatio="none"><defs>' + defs + '</defs>' + body + '</svg>';
  }

  function donut(segments) {
    const total = segments.reduce((s, x) => s + x.value, 0) || 1;
    let offset = 25, rings = "";
    segments.forEach(s => {
      const pct = (s.value / total) * 100;
      rings += '<circle cx="50" cy="50" r="38" fill="none" stroke="' + s.color + '" stroke-width="12" stroke-dasharray="' + (pct * 2.39) + ' 239" stroke-dashoffset="' + (-offset * 2.39) + '" transform="rotate(-90 50 50)"><title>' + s.label + ": " + Math.round(pct) + '%</title></circle>';
      offset -= pct;
    });
    return '<svg viewBox="0 0 100 100" width="130" height="130" role="img" aria-label="Payment mix">' + rings + '<text x="50" y="47" text-anchor="middle" font-size="7" fill="var(--moss)" font-family="Manrope">TOTAL</text><text x="50" y="59" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink)" font-family="Manrope">' + num(total) + '</text></svg>';
  }

  function avatarClass(i) {
    const cls = ["", "", ""];
    return "avatar-sm";
  }

  function kpis() {
    const paid = state.orders.filter(o => o.status === "paid");
    const posRevenue = paid.reduce((s, o) => s + o.total, 0);
    const booked = state.bookings.filter(b => b.status !== "cancelled" && b.status !== "no-show");
    const teeRevenue = booked.reduce((s, b) => s + b.total, 0);
    const rounds = booked.reduce((s, b) => s + b.players, 0);
    return {
      revenue: posRevenue + teeRevenue,
      posRevenue, teeRevenue, rounds,
      bookings: booked.length,
      members: state.customers.filter(c => c.tier !== "Guest").length,
      occupancy: Math.round((booked.length / 144) * 100),
      openSlots: 144 - booked.length,
      avgSpend: Math.round((posRevenue + teeRevenue) / Math.max(1, booked.length)),
      balance: state.customers.reduce((s, c) => s + c.balance, 0)
    };
  }

  function slotsFor(course, date, filter) {
    const out = [];
    const todays = date === today();
    for (let h = 6; h < 18; h++) {
      for (let m = 0; m < 60; m += 10) {
        const t = pad(h) + ":" + pad(m);
        const b = todays ? state.bookings.find(x => x.time === t && x.course === course) : null;
        let status = "open";
        if (b) status = b.status === "cancelled" ? "open" : "booked";
        if (todays && h === 10 && m < 50 && course === "Championship") status = "event";
        if (!todays) {
          const seedNum = Number(date.replace(/-/g, "")) + h * 7 + m + course.length;
          const r = rng(seedNum)();
          status = r > .58 ? "booked" : "open";
          if (h === 11 && r > .35) status = "blocked";
        }
        if (filter === "all" || (filter === "booked" && status === "booked") || (filter === "open" && status === "open") || (filter === "blocked" && (status === "blocked" || status === "event"))) {
          out.push({ time: t, status, booking: b || null });
        }
      }
    }
    return out;
  }

  window.Demo = {
    KEY, $, $$, icon, esc, state, save, reset, money, num, initials, today, addDays, dayLabel, timeLabel, pad,
    mount, openModal, closeModal, openDrawer, closeDrawer, toast, exportCSV, ics, lineChart, donut, kpis, slotsFor,
    pages: PAGES, go, goParent, showNotifications, openPalette, applyBrand, quickBooking,
    customer: id => state.customers.find(c => c.id === id),
    setState: fn => { fn(state); save(); },
    reload: () => { state = load(); }
  };
})();
