import * as THREE from "./vendor/three.module.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ */
/* Mobile navigation                                                   */
/* ------------------------------------------------------------------ */
const menuBtn = $("#s-menu");
const mobileNav = $("#s-mobile-nav");
if (menuBtn && mobileNav) {
  const setMenu = (open) => {
    mobileNav.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menuBtn.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-' + (open ? "close" : "menu") + '"/></svg>';
  };
  menuBtn.addEventListener("click", () => setMenu(!mobileNav.classList.contains("open")));
  $$("a", mobileNav).forEach((a) => a.addEventListener("click", () => setMenu(false)));
}

/* ------------------------------------------------------------------ */
/* Reveal on scroll                                                    */
/* ------------------------------------------------------------------ */
const revealEls = $$(".reveal");
if (reducedMotion || !("IntersectionObserver" in window)) {
  revealEls.forEach((el) => el.classList.add("in"));
} else {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }
  );
  revealEls.forEach((el) => revealObserver.observe(el));
}

/* ------------------------------------------------------------------ */
/* Product tour                                                        */
/* ------------------------------------------------------------------ */
const TOURS = {
  dashboard: {
    title: "The morning brief",
    desc: "Revenue, rounds, occupancy, and the living course map in one glance.",
    href: "demo/dashboard.html",
    base: "assets/screenshots/tour-dashboard",
    png: "assets/screenshots/dashboard-poster.png",
    alt: "TeeGrid dashboard showing revenue, bookings, occupancy, and the live 3D course map."
  },
  "tee-sheet": {
    title: "The tee sheet",
    desc: "Every group, every course, one calm surface. Check in four players in a single tap.",
    href: "demo/tee-sheet.html",
    base: "assets/screenshots/tour-tee-sheet",
    png: "assets/screenshots/tee-sheet-poster.png",
    alt: "Tee sheet with morning groups, statuses, and one-tap check-in."
  },
  pos: {
    title: "Point of sale",
    desc: "Green fees, cart, coffee, and retail post straight to the ledger.",
    href: "demo/pos.html",
    base: "assets/screenshots/tour-pos",
    png: "assets/screenshots/pos-poster.png",
    alt: "Point of sale with an open order, products, and payment options."
  },
  reports: {
    title: "Reports & ledger",
    desc: "Revenue, payment mix, and a balanced trial balance you can trust.",
    href: "demo/reports.html",
    base: "assets/screenshots/tour-reports",
    png: "assets/screenshots/reports-poster.png",
    alt: "Reports screen with revenue, payment mix, and a balanced ledger."
  },
  customers: {
    title: "Members & CRM",
    desc: "One profile for every player: rounds, spend, tags, and history.",
    href: "demo/customers.html",
    base: "assets/screenshots/tour-customers",
    png: "assets/screenshots/customers-poster.png",
    alt: "Customer directory with member profiles, tags, and lifetime value."
  },
  settings: {
    title: "Club settings",
    desc: "Brand, team, policies, automations, and integrations — yours.",
    href: "demo/settings.html",
    base: "assets/screenshots/tour-settings",
    png: "assets/screenshots/settings-poster.png",
    alt: "Settings screen with club identity, team, and integrations."
  }
};

const tourTabs = $$(".s-tour-tab");
const tourSource = $("#tour-source");
const tourImg = $("#tour-img");
const tourTitle = $("#tour-title");
const tourDesc = $("#tour-desc");
const tourLink = $("#tour-link");
const tourPanel = $("#tour-panel");
let currentTour = "dashboard";

function setTour(key) {
  const item = TOURS[key];
  if (!item) return;
  currentTour = key;
  tourTabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.tour === key)));
  if (tourSource) tourSource.srcset = item.base + "-720.webp 720w, " + item.base + ".webp 1440w";
  if (tourImg) {
    tourImg.src = item.png;
    tourImg.alt = item.alt;
  }
  if (tourTitle) tourTitle.textContent = item.title;
  if (tourDesc) tourDesc.textContent = item.desc;
  if (tourLink) tourLink.href = item.href;
  if (tourPanel) tourPanel.setAttribute("aria-labelledby", "tab-" + key);
}

tourTabs.forEach((tab) => tab.addEventListener("click", () => setTour(tab.dataset.tour)));
const tourTablist = $(".s-tour-tabs");
if (tourTablist) {
  tourTablist.addEventListener("keydown", (event) => {
    const keys = Object.keys(TOURS);
    let index = keys.indexOf(currentTour);
    if (event.key === "ArrowRight") index = (index + 1) % keys.length;
    else if (event.key === "ArrowLeft") index = (index - 1 + keys.length) % keys.length;
    else return;
    event.preventDefault();
    setTour(keys[index]);
    const next = $("#tab-" + keys[index]);
    if (next) next.focus();
  });
}
setTour("dashboard");

/* ------------------------------------------------------------------ */
/* Video                                                               */
/* ------------------------------------------------------------------ */
const tourVideo = $("#tour-video");
const tourSection = $("#tour");
function playTour() {
  if (!tourVideo) return;
  tourVideo.play().catch(() => {});
}
$("#watch-tour")?.addEventListener("click", () => {
  tourSection?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  window.setTimeout(playTour, reducedMotion ? 0 : 420);
});
$("#play-tour")?.addEventListener("click", playTour);

/* ------------------------------------------------------------------ */
/* Academy — a compact spaced-repetition deck                          */
/* ------------------------------------------------------------------ */
const DECK = [
  {
    id: "clubs",
    tag: "Golf rules",
    q: "How many clubs may a player carry during a round?",
    a: "<b>14.</b> A player may carry no more than 14 clubs. Adding one mid-round is allowed only if the total stays at or below 14; excess clubs must be declared out of play and incur penalty strokes.",
    rule: "Rule 4.1b"
  },
  {
    id: "rake",
    tag: "Golf rules",
    q: "A player’s ball comes to rest against a rake in a bunker. What is the ruling?",
    a: "No penalty. A rake is a movable obstruction. Lift the ball, remove the rake, and replace the ball on its original spot. In a bunker you may not clean the ball beyond normal relief.",
    rule: "Rule 15.2"
  },
  {
    id: "red",
    tag: "Golf rules",
    q: "What are the relief options for a ball in a red penalty area?",
    a: "One penalty stroke, then choose: stroke-and-distance, back-on-the-line through the crossing point, or lateral relief within two club-lengths of the crossing point (not nearer the hole).",
    rule: "Rule 17.1d"
  },
  {
    id: "ob",
    tag: "Golf rules",
    q: "A tee shot finishes out of bounds. How does the player continue?",
    a: "Stroke and distance: add one penalty stroke and play again from the previous spot. The ball is out of bounds when all of it lies outside the course boundary.",
    rule: "Rule 18.2"
  },
  {
    id: "trial",
    tag: "Club finance",
    q: "What does a balanced trial balance actually prove?",
    a: "It proves total debits equal total credits — the ledger is internally consistent. It does not prove every entry is correct; that needs reconciliation and review.",
    rule: "Double-entry ledger"
  },
  {
    id: "vat",
    tag: "Club finance",
    q: "When should VAT be recognised on a green fee?",
    a: "Recognise VAT when the service is supplied (the round), not when the deposit is taken. Until then, the deposit is a liability, not revenue.",
    rule: "VAT & revenue recognition"
  },
  {
    id: "noshow",
    tag: "Club operations",
    q: "What is the safest way to handle a no-show?",
    a: "Apply the published no-show fee to the card on file, record the reason, and offer to rebook. Never silently blacklist a member — the policy should be visible and appealable.",
    rule: "Club policy"
  },
  {
    id: "waitlist",
    tag: "Club operations",
    q: "How should a waitlist offer work when a tee time opens?",
    a: "Make a time-boxed offer to the first eligible player, then cascade when it expires. Log the offer and acceptance so the slot history is auditable.",
    rule: "Club policy"
  }
];

const ACADEMY_KEY = "teegrid-academy-v1";
const DAY = 86400000;
const academy = {
  due: $("#academy-due"),
  streak: $("#academy-streak"),
  retention: $("#academy-retention"),
  card: $("#academy-card"),
  tag: $("#academy-tag"),
  count: $("#academy-count"),
  q: $("#academy-q"),
  a: $("#academy-a"),
  aText: $("#academy-a-text"),
  rule: $("#academy-rule"),
  reveal: $("#academy-reveal"),
  rate: $("#academy-rate"),
  done: $("#academy-done"),
  doneText: $("#academy-done-text"),
  restart: $("#academy-restart"),
  reset: $("#academy-reset"),
  foot: $("#academy-foot")
};

function blankProgress() {
  return { cards: {}, reviews: 0, good: 0, streak: 0, lastDay: "", today: "", reviewedToday: 0 };
}
function loadProgress() {
  try {
    const raw = localStorage.getItem(ACADEMY_KEY);
    if (!raw) return blankProgress();
    return Object.assign(blankProgress(), JSON.parse(raw));
  } catch (error) {
    return blankProgress();
  }
}
function saveProgress() {
  try { localStorage.setItem(ACADEMY_KEY, JSON.stringify(progress)); } catch (error) {}
}
function dayKey(date = new Date()) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
function dueCards() {
  const now = Date.now();
  return DECK.filter((card) => {
    const state = progress.cards[card.id];
    return !state || state.due <= now;
  });
}
function updateAcademyStats() {
  const due = dueCards();
  if (academy.due) academy.due.textContent = String(due.length);
  if (academy.streak) academy.streak.textContent = String(progress.streak || 0);
  if (academy.retention) academy.retention.textContent = progress.reviews ? Math.round((progress.good / progress.reviews) * 100) + "%" : "—";
  if (academy.foot) {
    const reviewed = progress.reviewedToday || 0;
    academy.foot.textContent = reviewed ? reviewed + " reviewed today · " + DECK.length + " cards" : "Spaced repetition · " + DECK.length + " cards";
  }
}
function showDone() {
  if (!academy.card) return;
  academy.card.classList.remove("revealed");
  academy.card.classList.add("done");
  if (academy.count) academy.count.textContent = "Complete";
  const states = DECK.map((card) => progress.cards[card.id]).filter(Boolean);
  if (states.length && academy.doneText) {
    const next = Math.min(...states.map((state) => state.due));
    const minutes = Math.max(1, Math.ceil((next - Date.now()) / 60000));
    academy.doneText.textContent = minutes <= 90
      ? "Every card is scheduled. Next review in about " + minutes + " minute" + (minutes === 1 ? "" : "s") + "."
      : "Every card is scheduled. Next review on " + new Date(next).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ".";
  } else if (academy.doneText) {
    academy.doneText.textContent = "Every card is scheduled. Come back when the next one is due.";
  }
}
function renderCard(card, index, total) {
  if (!academy.card) return;
  academy.card.classList.remove("done", "revealed");
  if (academy.tag) academy.tag.textContent = card.tag;
  if (academy.count) academy.count.textContent = "Card " + (index + 1) + " of " + total;
  if (academy.q) academy.q.textContent = card.q;
  if (academy.aText) academy.aText.innerHTML = card.a;
  if (academy.rule) academy.rule.textContent = card.rule;
  if (academy.reveal) {
    academy.reveal.disabled = false;
    academy.reveal.textContent = "Reveal answer";
  }
}
function rateCard(grade) {
  if (!session.length) return;
  const card = session.shift();
  const state = progress.cards[card.id] || { interval: 0, reps: 0, lapses: 0 };
  let interval;
  if (grade === "again") {
    interval = 1 / 1440;
    state.lapses = (state.lapses || 0) + 1;
    state.reps = 0;
  } else if (grade === "hard") {
    interval = 1;
    state.reps = (state.reps || 0) + 1;
  } else if (grade === "good") {
    interval = state.interval ? Math.max(1, Math.round(state.interval * 2.2)) : 3;
    state.reps = (state.reps || 0) + 1;
  } else {
    interval = state.interval ? Math.max(4, Math.round(state.interval * 3)) : 7;
    state.reps = (state.reps || 0) + 1;
  }
  state.interval = interval;
  state.due = Date.now() + interval * DAY;
  state.last = Date.now();
  progress.cards[card.id] = state;

  const today = dayKey();
  if (progress.today !== today) {
    progress.today = today;
    progress.reviewedToday = 0;
  }
  progress.reviewedToday += 1;
  progress.reviews += 1;
  if (grade === "good" || grade === "easy") progress.good += 1;

  if (progress.lastDay !== today) {
    const yesterday = dayKey(new Date(Date.now() - DAY));
    progress.streak = progress.lastDay === yesterday ? (progress.streak || 0) + 1 : 1;
    progress.lastDay = today;
  }

  saveProgress();
  updateAcademyStats();

  if (!session.length) {
    showDone();
    return;
  }
  renderCard(session[0], 0, session.length);
}
let progress = loadProgress();
let session = [];
function startSession() {
  session = dueCards();
  updateAcademyStats();
  if (!session.length) {
    showDone();
    return;
  }
  renderCard(session[0], 0, session.length);
}
if (academy.card) {
  academy.reveal?.addEventListener("click", () => {
    academy.card.classList.add("revealed");
    academy.reveal.disabled = true;
    const firstRate = academy.rate?.querySelector("button");
    if (firstRate) firstRate.focus({ preventScroll: true });
  });
  academy.rate?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-g]");
    if (button) rateCard(button.dataset.g);
  });
  academy.restart?.addEventListener("click", () => {
    DECK.forEach((card) => {
      if (progress.cards[card.id]) progress.cards[card.id].due = Date.now();
    });
    saveProgress();
    startSession();
  });
  academy.reset?.addEventListener("click", () => {
    progress = blankProgress();
    saveProgress();
    startSession();
  });
  startSession();
}

/* ------------------------------------------------------------------ */
/* The Living Club — closest to the pin                                */
/* ------------------------------------------------------------------ */
function initGame() {
  const canvas = $("#game-canvas");
  const wrap = $("#game-wrap");
  if (!canvas || !wrap) return;

  const bestEl = $("#game-best");
  const shotsEl = $("#game-shots");
  const resultEl = $("#game-result");
  const powerEl = $("#game-power");
  const aimEl = $("#game-aim");
  const aimValueEl = $("#game-aim-value");
  const swingEl = $("#game-swing");
  const resetEl = $("#game-reset");
  const statusEl = $("#game-status");

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (error) {
    canvas.style.display = "none";
    if (swingEl) swingEl.disabled = true;
    if (aimEl) aimEl.disabled = true;
    if (resultEl) {
      resultEl.textContent = "3D is unavailable in this browser — the rest of the demo still works.";
      resultEl.classList.add("show");
    }
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0a2f26");
  scene.fog = new THREE.Fog("#0a2f26", 36, 66);

  const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 120);
  const cameraHome = new THREE.Vector3(0, 17, 26);
  camera.position.copy(cameraHome);
  camera.lookAt(0, 0, 4);

  scene.add(new THREE.HemisphereLight("#e8f3ea", "#0a2f26", 1.2));
  const keyLight = new THREE.DirectionalLight("#fff2d2", 1.85);
  keyLight.position.set(-9, 18, 12);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight("#9fd2b6", 0.55);
  fillLight.position.set(11, 9, -12);
  scene.add(fillLight);

  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.95, metalness: 0, flatShading: true }, extra));

  const islandSide = mat("#123c2c");
  const islandTop = mat("#2f6b45");
  const island = new THREE.Mesh(new THREE.BoxGeometry(25, 1.8, 36), [islandSide, islandSide, islandTop, islandSide, islandSide, islandSide]);
  island.position.y = -1.0;
  scene.add(island);

  const base = new THREE.Mesh(new THREE.BoxGeometry(21, 1.6, 31), mat("#0b2e24"));
  base.position.y = -2.4;
  scene.add(base);

  const fairwayA = mat("#4f8a58");
  const fairwayB = mat("#57945f");
  for (let i = 0; i < 14; i += 1) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(5.4 - Math.abs(i - 6.5) * 0.12, 0.14, 1.8), i % 2 ? fairwayA : fairwayB);
    strip.position.set(Math.sin(i * 0.48) * 0.9, 0.07, 12 - i * 1.75);
    strip.rotation.y = Math.sin(i * 0.48) * 0.02;
    scene.add(strip);
  }

  const fringe = new THREE.Mesh(new THREE.CylinderGeometry(3.65, 3.8, 0.14, 28), mat("#679a60"));
  fringe.position.set(0, 0.07, -10.5);
  scene.add(fringe);

  const green = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, 0.22, 28), mat("#7fb072"));
  green.position.set(0, 0.1, -10.5);
  scene.add(green);

  const pinX = 0.8;
  const pinZ = -10.9;
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.03, 18), mat("#0a2a20", { roughness: 1 }));
  hole.position.set(pinX, 0.22, pinZ);
  scene.add(hole);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 8), mat("#f1ead9"));
  pole.position.set(pinX, 1.72, pinZ);
  scene.add(pole);

  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(1.5, -0.44);
  flagShape.lineTo(0, -0.88);
  flagShape.closePath();
  const flag = new THREE.Mesh(
    new THREE.ShapeGeometry(flagShape),
    new THREE.MeshStandardMaterial({ color: "#e5cc86", side: THREE.DoubleSide, roughness: 0.9 })
  );
  flag.position.set(pinX, 3.05, pinZ);
  flag.rotation.y = -0.5;
  scene.add(flag);

  const tee = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 2), mat("#6f9e66"));
  tee.position.set(0, 0.07, 12.7);
  scene.add(tee);
  const markerGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.22, 8);
  [-1.1, 1.1].forEach((x) => {
    const marker = new THREE.Mesh(markerGeo, mat("#f1ead9"));
    marker.position.set(x, 0.2, 12.5);
    scene.add(marker);
  });

  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(2.3, 24),
    new THREE.MeshStandardMaterial({ color: "#2f6f7a", roughness: 0.25, metalness: 0.1 })
  );
  pond.rotation.x = -Math.PI / 2;
  pond.scale.set(1.4, 1, 1);
  pond.position.set(5.0, 0.11, -3.2);
  scene.add(pond);
  const pondEdge = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.6, 24), mat("#c9b98d"));
  pondEdge.rotation.x = -Math.PI / 2;
  pondEdge.scale.set(1.4, 1, 1);
  pondEdge.position.set(5.0, 0.105, -3.2);
  scene.add(pondEdge);

  const bunkerGeo = new THREE.SphereGeometry(1, 12, 8);
  const bunkerMat = mat("#e6d8bb");
  [[-3.4, -9.2, 1.7, 1.1], [2.7, -8.0, 1.4, 0.9]].forEach(([x, z, sx, sy]) => {
    const bunker = new THREE.Mesh(bunkerGeo, bunkerMat);
    bunker.scale.set(sx, 0.12, sy);
    bunker.position.set(x, 0.16, z);
    scene.add(bunker);
  });

  function tree(x, z, scale = 1) {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 6), mat("#6b4a32"));
    trunk.position.y = 0.35;
    group.add(trunk);
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 7), mat("#1d5a3f"));
    c1.position.y = 1.25;
    group.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.5, 7), mat("#24684a"));
    c2.position.y = 2.1;
    group.add(c2);
    const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 7), mat("#2b7352"));
    c3.position.y = 2.85;
    group.add(c3);
    group.position.set(x, 0, z);
    group.scale.setScalar(scale);
    scene.add(group);
  }
  [
    [-8.5, 10, 1.1], [-10, 6, 0.9], [9, 9, 1], [-9.5, 1, 1.2], [10.2, 2, 0.85],
    [-10, -3, 1], [10.8, -6, 0.9], [-9.2, -7, 1.1], [8.8, -11, 1], [-7.8, -13, 0.9],
    [5.8, 11, 0.8], [-6.5, 13, 0.85], [10.5, -14, 0.8], [-11, -11, 0.75], [7.8, 5, 0.7], [-11.5, 9, 0.7]
  ].forEach(([x, z, scale]) => tree(x, z, scale));

  const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  [[-6, 7, 0.7], [7.4, -7.5, 0.55], [-5.6, -11, 0.5]].forEach(([x, z, scale]) => {
    const rock = new THREE.Mesh(rockGeo, mat("#8a917f"));
    rock.position.set(x, 0.25, z);
    rock.scale.setScalar(scale);
    rock.rotation.set(x, z, 0);
    scene.add(rock);
  });

  for (let i = 0; i < 16; i += 1) {
    const path = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 1.5), mat("#cfc6ae"));
    path.position.set(-4.6 + Math.sin(i * 0.4) * 0.4, 0.16, 11 - i * 1.55);
    scene.add(path);
  }

  const groupBallMat = new THREE.MeshStandardMaterial({ color: "#fbf8f1", roughness: 0.6 });
  [[-1.6, 6], [1.2, 2], [-0.8, -3], [1.9, -7]].forEach(([x, z]) => {
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), groupBallMat);
    marker.position.set(x, 0.45, z);
    scene.add(marker);
  });

  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 18, 14),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35 })
  );
  ball.position.set(0, 0.43, 12.4);
  scene.add(ball);
  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 16),
    new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.24, depthWrite: false })
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.set(0, 0.15, 12.4);
  scene.add(ballShadow);

  const aimGeometry = new THREE.BufferGeometry();
  aimGeometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, 0, -2.6], 3));
  aimGeometry.computeVertexNormals();
  const aim = new THREE.Mesh(
    aimGeometry,
    new THREE.MeshBasicMaterial({ color: "#e5cc86", transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  aim.position.set(0, 0.19, 12.4);
  scene.add(aim);

  const trailPositions = new Float32Array(64 * 3);
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
  trailGeometry.setDrawRange(0, 0);
  const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: "#e5cc86", transparent: true, opacity: 0.55 }));
  trail.visible = false;
  scene.add(trail);

  const landing = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.48, 20),
    new THREE.MeshBasicMaterial({ color: "#e5cc86", transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  landing.rotation.x = -Math.PI / 2;
  landing.visible = false;
  scene.add(landing);

  const TEE = new THREE.Vector3(0, 0.43, 12.4);
  const PIN = new THREE.Vector3(pinX, 0, pinZ);
  const GRAVITY = 16;
  let aimDeg = 0;
  let shots = 0;
  let best = null;
  try {
    const stored = Number(localStorage.getItem("teegrid-ctp-best"));
    if (stored > 0) best = stored;
  } catch (error) {}
  if (bestEl) bestEl.textContent = best ? best.toFixed(1) + " m" : "—";
  let charging = false;
  let chargeStart = 0;
  let power = 0;
  let shot = null;
  let gameVisible = false;
  let raf = null;
  let lastFrame = 0;
  let resetTimer = null;

  function groundHeight(x, z) {
    return Math.hypot(x, z + 10.5) < 3.55 ? 0.41 : 0.34;
  }
  function setAim(value) {
    aimDeg = Number(value) || 0;
    if (aimValueEl) aimValueEl.textContent = (aimDeg > 0 ? "+" : "") + aimDeg + "°";
    aim.rotation.y = -THREE.MathUtils.degToRad(aimDeg);
  }
  function setPower(value) {
    power = Math.max(0, Math.min(1, value));
    if (powerEl) powerEl.style.width = (power * 100).toFixed(0) + "%";
  }
  function startCharge() {
    if (shot || charging) return;
    charging = true;
    chargeStart = performance.now();
    setPower(0);
    if (swingEl) swingEl.textContent = "Release to shoot";
  }
  function releaseCharge() {
    if (!charging) return;
    charging = false;
    if (swingEl) swingEl.textContent = "Hold to swing";
    if (power < 0.08) {
      setPower(0);
      return;
    }
    launch(power);
  }
  function launch(strength) {
    const angle = THREE.MathUtils.degToRad(aimDeg);
    const speed = 9 + strength * 16;
    shot = {
      x: TEE.x,
      y: TEE.y,
      z: TEE.z,
      vx: Math.sin(angle) * speed,
      vy: 5.2 + strength * 6.2,
      vz: -Math.cos(angle) * speed,
      phase: "flight",
      trail: 0
    };
    shots += 1;
    if (shotsEl) shotsEl.textContent = String(shots);
    trailGeometry.setDrawRange(0, 0);
    trail.visible = true;
    landing.visible = false;
    resultEl?.classList.remove("show");
    if (statusEl) statusEl.textContent = "Ball in the air.";
    setPower(0);
    ball.position.set(shot.x, shot.y, shot.z);
    ballShadow.position.set(shot.x, groundHeight(shot.x, shot.z) - 0.19, shot.z);
    aim.visible = false;
  }
  function addTrailPoint() {
    if (!shot || shot.trail >= 64) return;
    const index = shot.trail * 3;
    trailPositions[index] = shot.x;
    trailPositions[index + 1] = shot.y;
    trailPositions[index + 2] = shot.z;
    shot.trail += 1;
    trailGeometry.setDrawRange(0, shot.trail);
    trailGeometry.attributes.position.needsUpdate = true;
  }
  function finishShot() {
    if (!shot) return;
    const inWater = Math.pow((shot.x - 5.0) / 3.2, 2) + Math.pow((shot.z + 3.2) / 2.3, 2) <= 1;
    const distance = Math.hypot(shot.x - PIN.x, shot.z - PIN.z);
    let label;
    if (inWater) label = "Splash. One-stroke penalty.";
    else if (distance <= 0.45) label = "Hole in one.";
    else if (distance <= 2) label = "Tap-in birdie.";
    else if (distance <= 5) label = "Great look.";
    else if (distance <= 9) label = "On the green.";
    else if (distance <= 14) label = "Fringe.";
    else label = "In the rough.";

    if (!inWater && (best === null || distance < best)) {
      best = distance;
      if (bestEl) bestEl.textContent = distance.toFixed(1) + " m";
      try { localStorage.setItem("teegrid-ctp-best", String(distance)); } catch (error) {}
    }
    const message = inWater ? label : label + " " + distance.toFixed(1) + " m from the pin";
    if (resultEl) {
      resultEl.textContent = message;
      resultEl.classList.add("show");
    }
    if (statusEl) statusEl.textContent = message;
    shot = null;
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      if (resultEl) resultEl.classList.remove("show");
      resetBall();
    }, 2600);
  }
  function stepShot(dt) {
    if (!shot) return;
    if (shot.phase === "flight") {
      shot.vy -= GRAVITY * dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      shot.z += shot.vz * dt;
      const ground = groundHeight(shot.x, shot.z);
      if (shot.y <= ground && shot.vy < 0) {
        shot.y = ground;
        shot.phase = "roll";
        shot.vx *= 0.22;
        shot.vz *= 0.22;
        landing.position.set(shot.x, ground - 0.18, shot.z);
        landing.visible = true;
      }
    } else {
      const speed = Math.hypot(shot.vx, shot.vz);
      if (speed > 0.12) {
        const next = Math.max(0, speed - 3.4 * dt);
        const factor = speed ? next / speed : 0;
        shot.vx *= factor;
        shot.vz *= factor;
        shot.x += shot.vx * dt;
        shot.z += shot.vz * dt;
      } else {
        finishShot();
        return;
      }
    }
    shot.x = THREE.MathUtils.clamp(shot.x, -11.5, 11.5);
    shot.z = THREE.MathUtils.clamp(shot.z, -16.5, 15.5);
    ball.position.set(shot.x, shot.y, shot.z);
    ballShadow.position.set(shot.x, groundHeight(shot.x, shot.z) - 0.19, shot.z);
    addTrailPoint();
  }
  function resetBall() {
    shot = null;
    charging = false;
    setPower(0);
    if (swingEl) swingEl.textContent = "Hold to swing";
    ball.position.copy(TEE);
    ballShadow.position.set(TEE.x, 0.15, TEE.z);
    trail.visible = false;
    landing.visible = false;
    aim.visible = true;
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0.016);
    lastFrame = now;
    if (charging) setPower((now - chargeStart) / 1200);
    stepShot(dt);
    if (!reducedMotion) {
      camera.position.x = cameraHome.x + Math.sin(now * 0.00018) * 0.9;
      camera.position.y = cameraHome.y + Math.sin(now * 0.00013) * 0.25;
      camera.lookAt(0, 0, 4);
      flag.rotation.y = -0.5 + Math.sin(now * 0.0018) * 0.14;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function startLoop() {
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = null;
  }
  function resize() {
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  aimEl?.addEventListener("input", () => setAim(aimEl.value));
  swingEl?.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (swingEl.setPointerCapture) swingEl.setPointerCapture(event.pointerId);
    startCharge();
  });
  swingEl?.addEventListener("pointerup", (event) => {
    event.preventDefault();
    releaseCharge();
  });
  swingEl?.addEventListener("pointercancel", releaseCharge);
  swingEl?.addEventListener("pointerleave", () => { if (charging) releaseCharge(); });
  resetEl?.addEventListener("click", () => {
    window.clearTimeout(resetTimer);
    shots = 0;
    if (shotsEl) shotsEl.textContent = "0";
    resetBall();
    resultEl?.classList.remove("show");
    if (statusEl) statusEl.textContent = "Ball reset at the tee.";
  });

  window.addEventListener("keydown", (event) => {
    if (!gameVisible) return;
    const tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const next = Math.max(-20, Math.min(20, Number(aimEl.value) + (event.key === "ArrowLeft" ? -1 : 1)));
      aimEl.value = String(next);
      setAim(next);
    }
    if (event.code === "Space") {
      event.preventDefault();
      startCharge();
    }
  });
  window.addEventListener("keyup", (event) => {
    if (event.code === "Space" && gameVisible) {
      event.preventDefault();
      releaseCharge();
    }
  });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        gameVisible = entries[0].isIntersecting;
        if (gameVisible) startLoop();
        else stopLoop();
      },
      { threshold: 0.12 }
    );
    observer.observe(wrap);
  } else {
    gameVisible = true;
    startLoop();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopLoop();
    else if (gameVisible) startLoop();
  });
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(wrap);
  window.addEventListener("resize", resize);

  setAim(0);
  resize();
  renderer.render(scene, camera);
}

try {
  initGame();
} catch (error) {
  console.warn("TeeGrid 3D game could not start:", error);
}
