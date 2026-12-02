

/* ---------- 1. DATA AND SAVING (localStorage) ---------- */
const STORAGE_KEY = "fieldbook-v1";
const data = { crops: [], acts: [], exp: [], harv: [], sales: [] };

try { Object.assign(data, JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")); } catch (e) {}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
}

const NAMES = { crops: "crop", acts: "activity", exp: "expense", harv: "harvest", sales: "sale" };
const CATEGORIES = ["Seeds", "Fertilizer", "Labour", "Equipment"];
let currentView = "dash";
let charts = [];

/* ---------- 2. SMALL HELPERS ---------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const sum = (list, fn) => list.reduce((t, x) => t + fn(x), 0);
const uid = () => Math.random().toString(36).slice(2, 9);

function esc(text) {   // stops typed text from breaking the page
  return String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
const money = (n) => "₦" + Math.round(n || 0).toLocaleString();
const kg = (n) => (Math.round(n * 10) / 10).toLocaleString() + " kg";
const fmtDate = (d) => d ? new Date(d + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "–";
const dayFromNow = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const today = dayFromNow(0);
const daysUntil = (d) => Math.round((new Date(d + "T00:00") - new Date(today + "T00:00")) / 864e5);
const cropName = (id) => (data.crops.find((c) => c.id == id) || {}).name || "No crop";
const harvestedOf = (id) => sum(data.harv.filter((h) => h.crop == id), (h) => h.qty);
const badge = (cls, text) => `<span class="badge ${cls}">${text || cls}</span>`;
const setText = (id, text) => { $("#" + id).textContent = text; };

function totals() {
  const expenses = sum(data.exp, (x) => x.amount);
  const revenue = sum(data.sales, (s) => s.qty * s.price);
  return { expenses, revenue, profit: revenue - expenses };
}
function showProfit(id, profit) {
  const el = $("#" + id);
  el.textContent = (profit < 0 ? "-" : "") + money(Math.abs(profit));
  el.className = profit < 0 ? "neg" : "pos";
}

/* ---------- 3. CROP STATUS ---------- */
// Returns [css class, label] for a crop
function cropStatus(c) {
  if (data.harv.some((h) => h.crop == c.id)) return ["Harvested", "Harvested"];
  if (daysUntil(c.planted) > 0) return ["Planned", "Planned"];
  const left = daysUntil(c.expected);
  if (left < 0) return ["Overdue", "Overdue"];
  if (left <= 14) return ["Soon", "Harvest soon"];
  return ["Growing", "Growing"];
}
const statusBadge = (c) => badge(...cropStatus(c));

/* ---------- 4. DRAWING THE PAGES ---------- */
// Fills a table body with rows and shows or hides the "empty" message under it
function fillTable(tbodyId, rows) {
  const body = $("#" + tbodyId);
  body.innerHTML = rows.join("");
  body.closest(".table-wrap").nextElementSibling.hidden = rows.length > 0;
}
// Edit / Delete buttons for a table row (extra = any additional button)
const rowButtons = (k, id, extra = "") =>
  `<td class="row-actions">${extra}<button class="btn outline small" data-a="edit" data-k="${k}" data-id="${id}">Edit</button><button class="btn danger small" data-a="del" data-k="${k}" data-id="${id}">Delete</button></td>`;

function render() {
  $$(".view").forEach((v) => { v.hidden = v.id !== currentView; });
  $$(".nav[data-v]").forEach((b) => {   // highlight the menu button of the page you are on
    if (b.dataset.v === currentView) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  renderDashboard(); renderCrops(); renderActivities(); renderExpenses(); renderHarvestSales();
}

function renderDashboard() {
  const hasCrops = data.crops.length > 0;
  $("#welcome").hidden = hasCrops;
  $("#dashContent").hidden = !hasCrops;
  setText("today", new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  charts.forEach((c) => c.destroy()); charts = [];
  if (!hasCrops) return;

  const open = data.acts.filter((a) => !a.done);
  const t = totals();

  // Summary cards
  setText("statCrops", data.crops.length);
  setText("statCropsNote", data.crops.filter((c) => ["Growing", "Soon"].includes(cropStatus(c)[0])).length + " growing now");
  setText("statActs", open.length);
  setText("statActsNote", open.filter((a) => a.date < today).length + " overdue");
  setText("statHarvest", kg(sum(data.harv, (h) => h.qty)));
  setText("statHarvestNote", data.harv.length + " harvest records");
  setText("statSales", data.sales.length);
  setText("statSalesNote", money(t.revenue) + " revenue");
  setText("totExp", money(t.expenses));
  setText("totRev", money(t.revenue));
  showProfit("totProfit", t.profit);

  // Upcoming activities (next 6)
  const nextActs = [...open].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  $("#upcomingActs").innerHTML = nextActs.length
    ? nextActs.map((a) => `<li><div><b>${esc(a.type)}</b> · ${esc(cropName(a.crop))}<small>${fmtDate(a.date)}</small></div>${a.date < today ? badge("Overdue") : badge("Upcoming")}</li>`).join("")
    : `<li class="empty">Nothing scheduled. Add an activity to plan your week.</li>`;

  // Upcoming harvests (next 5 crops not yet harvested)
  const nextHarvests = data.crops.filter((c) => cropStatus(c)[0] !== "Harvested").sort((a, b) => a.expected.localeCompare(b.expected)).slice(0, 5);
  $("#upcomingHarvests").innerHTML = nextHarvests.length
    ? nextHarvests.map((c) => {
        const d = daysUntil(c.expected);
        const when = d < 0 ? -d + " days late" : d === 0 ? "today" : "in " + d + " days";
        return `<li><div><b>${esc(c.name)}</b> · ${esc(c.variety)}<small>${fmtDate(c.expected)} · ${when}</small></div>${statusBadge(c)}</li>`;
      }).join("")
    : `<li class="empty">All crops are harvested.</li>`;

  if (currentView === "dash") drawCharts();
}

function drawCharts() {
  if (typeof Chart === "undefined") return;   // chart library did not load (offline)
  const css = getComputedStyle(document.documentElement);
  const v = (name) => css.getPropertyValue(name).trim();
  Chart.defaults.color = v("--muted");
  Chart.defaults.font.family = "Source Sans 3, system-ui, sans-serif";

  // The last 6 months as "YYYY-MM"
  const months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(d.toISOString().slice(0, 7)); }
  const perMonth = (list, fn) => months.map((m) => sum(list.filter((x) => x.date.slice(0, 7) === m), fn));

  charts.push(new Chart($("#chartMonthly"), {
    type: "bar",
    data: {
      labels: months.map((m) => new Date(m + "-15").toLocaleDateString(undefined, { month: "short" })),
      datasets: [
        { label: "Revenue", data: perMonth(data.sales, (s) => s.qty * s.price), backgroundColor: v("--green") },
        { label: "Expenses", data: perMonth(data.exp, (x) => x.amount), backgroundColor: v("--wheat") }
      ]
    },
    options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, grid: { color: v("--line") } }, x: { grid: { display: false } } } }
  }));

  charts.push(new Chart($("#chartCategory"), {
    type: "doughnut",
    data: {
      labels: CATEGORIES,
      datasets: [{ data: CATEGORIES.map((c) => sum(data.exp.filter((x) => x.category === c), (x) => x.amount)), backgroundColor: [v("--green"), v("--wheat"), v("--blue"), v("--red")], borderColor: v("--card") }]
    },
    options: { maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  }));
}

function renderCrops() {
  const q = $("#fSearch").value.toLowerCase(), st = $("#fStatus").value, from = $("#fFrom").value, to = $("#fTo").value;
  const list = data.crops
    .filter((c) => (!q || c.name.toLowerCase().includes(q)) && (!st || cropStatus(c)[0] === st) && (!from || c.expected >= from) && (!to || c.expected <= to))
    .sort((a, b) => a.expected.localeCompare(b.expected));
  fillTable("cropRows", list.map((c) =>
    `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.variety)}</td><td>${esc(c.location)}</td><td>${fmtDate(c.planted)}</td><td>${fmtDate(c.expected)}</td><td>${statusBadge(c)}</td>${rowButtons("crops", c.id, `<button class="btn outline small" data-a="view" data-id="${c.id}">View</button>`)}</tr>`));
}

function renderActivities() {
  const list = [...data.acts].sort((a, b) => a.date.localeCompare(b.date));
  fillTable("actRows", list.map((a) => {
    const status = a.done ? badge("Done") : a.date < today ? badge("Overdue") : badge("Upcoming");
    const toggle = `<button class="btn outline small" data-a="done" data-id="${a.id}">${a.done ? "Reopen" : "Mark done"}</button>`;
    return `<tr><td>${fmtDate(a.date)}</td><td><b>${esc(a.type)}</b></td><td>${esc(cropName(a.crop))}</td><td>${esc(a.notes)}</td><td>${status}</td>${rowButtons("acts", a.id, toggle)}</tr>`;
  }));
}

function renderExpenses() {
  $("#expChips").innerHTML = CATEGORIES.map((c) => `<span>${c}: ${money(sum(data.exp.filter((x) => x.category === c), (x) => x.amount))}</span>`).join("") + `<span>Total: ${money(totals().expenses)}</span>`;
  const list = [...data.exp].sort((a, b) => b.date.localeCompare(a.date));
  fillTable("expRows", list.map((x) =>
    `<tr><td>${fmtDate(x.date)}</td><td>${badge("Planned", esc(x.category))}</td><td>${x.crop ? esc(cropName(x.crop)) : "General"}</td><td>${esc(x.desc)}</td><td><b>${money(x.amount)}</b></td>${rowButtons("exp", x.id)}</tr>`));
}

function renderHarvestSales() {
  const t = totals();
  setText("hsHarvested", kg(sum(data.harv, (h) => h.qty)));
  setText("hsSold", kg(sum(data.sales, (s) => s.qty)));
  setText("hsRevenue", money(t.revenue));
  showProfit("hsProfit", t.profit);
  fillTable("harvRows", [...data.harv].sort((a, b) => b.date.localeCompare(a.date)).map((h) =>
    `<tr><td>${fmtDate(h.date)}</td><td>${esc(cropName(h.crop))}</td><td>${kg(h.qty)}</td>${rowButtons("harv", h.id)}</tr>`));
  fillTable("salesRows", [...data.sales].sort((a, b) => b.date.localeCompare(a.date)).map((s) =>
    `<tr><td>${fmtDate(s.date)}</td><td>${esc(cropName(s.crop))}</td><td>${kg(s.qty)}</td><td>${money(s.price)}</td><td><b>${money(s.qty * s.price)}</b></td><td>${esc(s.buyer)}</td>${rowButtons("sales", s.id)}</tr>`));
}

/* ---------- 5. FORMS (add, edit, validate, delete) ---------- */
const form = $("#form");

function showInfo(title, html) {
  $("#infoTitle").textContent = title;
  $("#infoBody").innerHTML = html;
  $("#infoDialog").showModal();
}

function openForm(kind, id) {
  if (kind !== "crops" && !data.crops.length) {
    return showInfo("Register a crop first", `<p>Activities, expenses, harvests and sales are linked to a crop.</p><div class="actions"><button class="btn" data-a="add" data-k="crops">Register a crop</button></div>`);
  }
  const record = data[kind].find((x) => x.id == id) || {};
  form.dataset.kind = kind;
  form.dataset.id = id || "";
  setText("formTitle", (id ? "Edit " : "Add ") + NAMES[kind]);

  // Show only the field group for this kind of record
  $$("#form .fields").forEach((g) => { g.hidden = g.dataset.entity !== kind; });
  const group = $(`#form .fields[data-entity="${kind}"]`);

  // Fill the crop drop-downs with your crops
  group.querySelectorAll("select[data-crops]").forEach((s) => {
    s.innerHTML = (s.required ? "" : `<option value="">None</option>`) + data.crops.map((c) => `<option value="${c.id}">${esc(c.name)} (${esc(c.variety)})</option>`).join("");
  });

  // Put existing values in the fields (blank for a new record, today's date for dates)
  group.querySelectorAll("input, select").forEach((el) => {
    let value = record[el.name];
    if (value === undefined) value = el.type === "date" && el.name !== "expected" ? today : "";
    if (el.tagName === "SELECT") { value !== "" ? (el.value = value) : (el.selectedIndex = 0); } else { el.value = value; }
    markError(el, "");
  });
  $("#formDialog").showModal();
}

// Shows (or clears) an error message under a field
function markError(el, message) {
  el.classList.toggle("bad", !!message);
  el.closest(".field").querySelector(".error").textContent = message;
}

// Rules that go beyond "required"; returns [fieldName, message] or null
function extraRule(kind, rec, id) {
  if (kind === "crops" && rec.expected && rec.planted && rec.expected < rec.planted)
    return ["expected", "Harvest date must be on or after the planting date."];
  if (kind === "sales" && rec.crop && rec.qty > 0) {
    const sold = sum(data.sales.filter((s) => s.crop == rec.crop && s.id != id), (s) => s.qty);
    const available = harvestedOf(rec.crop) - sold;
    if (rec.qty > available) return ["qty", `Only ${kg(Math.max(available, 0))} of this crop is available. Record the harvest first.`];
  }
  return null;
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const kind = form.dataset.kind, id = form.dataset.id;
  const group = $(`#form .fields[data-entity="${kind}"]`);
  const record = {}, invalid = [];

  group.querySelectorAll("input, select").forEach((el) => {
    const text = el.value.trim();
    record[el.name] = el.type === "number" && text !== "" ? Number(text) : text;
    let message = "";
    if (el.required && text === "") message = "This field is required.";
    else if (el.type === "number" && text !== "" && !(Number(text) > 0)) message = "Enter a number greater than 0.";
    markError(el, message);
    if (message) invalid.push(el);
  });

  const extra = extraRule(kind, record, id);
  if (extra && !invalid.length) {
    const el = group.querySelector(`[name="${extra[0]}"]`);
    markError(el, extra[1]);
    invalid.push(el);
  }
  if (invalid.length) { invalid[0].focus(); return; }

  if (id) Object.assign(data[kind].find((x) => x.id == id), record);
  else data[kind].push({ id: uid(), ...record, ...(kind === "acts" ? { done: false } : {}) });
  save();
  $("#formDialog").close();
  render();
});

function confirmDelete(message, onYes) {
  setText("confirmText", message);
  $("#confirmDialog").showModal();
  $("#confirmYes").onclick = () => { $("#confirmDialog").close(); onYes(); };
}

function showCropDetails(id) {
  const c = data.crops.find((x) => x.id == id);
  showInfo(c.name, `<dl>
    <dt>Variety</dt><dd>${esc(c.variety)}</dd><dt>Location</dt><dd>${esc(c.location)}</dd>
    <dt>Planted</dt><dd>${fmtDate(c.planted)}</dd><dt>Expected harvest</dt><dd>${fmtDate(c.expected)}</dd>
    <dt>Status</dt><dd>${statusBadge(c)}</dd><dt>Harvested</dt><dd>${kg(harvestedOf(id))}</dd>
    <dt>Expenses</dt><dd>${money(sum(data.exp.filter((x) => x.crop == id), (x) => x.amount))}</dd>
    <dt>Sales revenue</dt><dd>${money(sum(data.sales.filter((x) => x.crop == id), (x) => x.qty * x.price))}</dd>
    <dt>Open activities</dt><dd>${data.acts.filter((x) => x.crop == id && !x.done).length}</dd></dl>
    <div class="actions"><button class="btn outline" data-a="close">Close</button><button class="btn" data-a="edit" data-k="crops" data-id="${id}">Edit crop</button></div>`);
}

function loadSample() {
  const crop = (id, name, variety, location, planted, expected) => ({ id, name, variety, location, planted: dayFromNow(planted), expected: dayFromNow(expected) });
  data.crops = [
    crop("c1", "Maize", "SAMMAZ 16", "Plot A, Gwagwalada", -85, 10),
    crop("c2", "Tomato", "Roma VF", "Plot B, Kuje", -60, 5),
    crop("c3", "Yam", "White yam", "Plot C, Bwari", -120, 60),
    crop("c4", "Cassava", "TME 419", "Plot D, Abaji", 14, 200)
  ];
  data.acts = [["Irrigation", "c1", 1], ["Fertilizer application", "c3", 3], ["Harvesting", "c2", 5], ["Planting", "c4", 14], ["Irrigation", "c2", -2]]
    .map(([type, crop, n], i) => ({ id: "a" + i, type, crop, date: dayFromNow(n), notes: "", done: false }));
  data.exp = [["Seeds", 85000, "c1", -85], ["Fertilizer", 120000, "c1", -70], ["Labour", 150000, "c2", -40], ["Equipment", 95000, "", -30], ["Fertilizer", 60000, "c3", -20], ["Labour", 80000, "c3", -12], ["Seeds", 45000, "c2", -60]]
    .map(([category, amount, crop, n], i) => ({ id: "e" + i, category, amount, crop, date: dayFromNow(n), desc: "" }));
  data.harv = [{ id: "h1", crop: "c3", qty: 1200, date: dayFromNow(-25) }];
  data.sales = [
    { id: "s1", crop: "c3", qty: 800, price: 450, date: dayFromNow(-18), buyer: "Wuse Market" },
    { id: "s2", crop: "c3", qty: 300, price: 500, date: dayFromNow(-5), buyer: "Local trader" }
  ];
  save(); render();
}

/* ---------- 6. CLICKS AND START-UP ---------- */
// One listener handles every button that has a data-a="..." attribute
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-a]");
  if (!btn) return;
  const action = btn.dataset.a, kind = btn.dataset.k, id = btn.dataset.id;

  if (action === "nav") { currentView = btn.dataset.v; render(); scrollTo(0, 0); }
  else if (action === "close") btn.closest("dialog").close();
  else if (action === "sample") loadSample();
  else if (action === "add" || action === "edit") { $$("dialog[open]").forEach((d) => d.close()); openForm(kind, id); }
  else if (action === "view") showCropDetails(id);
  else if (action === "done") { const a = data.acts.find((x) => x.id == id); a.done = !a.done; save(); render(); }
  else if (action === "del") {
    const msg = kind === "crops" ? "Delete this crop and its activities, harvests and sales? This cannot be undone." : `Delete this ${NAMES[kind]}? This cannot be undone.`;
    confirmDelete(msg, () => {
      if (kind === "crops") {
        ["acts", "harv", "sales"].forEach((t) => { data[t] = data[t].filter((x) => x.crop != id); });
        data.exp.forEach((x) => { if (x.crop == id) x.crop = ""; });   // expenses stay as "General"
      }
      data[kind] = data[kind].filter((x) => x.id != id);
      save(); render();
    });
  }
  else if (action === "clear") confirmDelete("Delete all farm records stored on this device?", () => { Object.keys(data).forEach((k) => { data[k] = []; }); save(); render(); });
});

// Re-draw the crop table whenever a search or filter changes
$("#cropFilters").addEventListener("input", renderCrops);

render();