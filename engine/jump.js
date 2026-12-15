// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Quick jump (⌘K or Ctrl+K), in the manner of a desktop search bar: one floating box to open a case by its exact ID,
// go to a page, search the policy library or ask Nabat a question. Results appear as you type, grouped under Top hit,
// Cases, Pages and Search. It only navigates: every answer still comes from the page it opens. Cases are matched by
// exact ID only (never by name), and the list shows IDs, not names.
import { esc, findIds } from "./util.js";
import { DB } from "./data.js";

const PAGES = [
  { href: "#/", title: "Files", words: "home files drawers start" },
  { href: "#/ask", title: "Ask Nabat", words: "ask chat question conversation" },
  { href: "#/attention", title: "Needs attention", words: "worklist flags flagged queue triage" },
  { href: "#/attention?lane=fix", nav: "#/attention", title: "Needs attention: Fix before Compliance", words: "fix lane relationship manager service officer" },
  { href: "#/attention?lane=approver", nav: "#/attention", title: "Needs attention: Route to approver", words: "approver lane human review senior compliance" },
  { href: "#/reviews", title: "Reviews and handover", words: "reviews handover waiting staff check" },
  { href: "#/policies", title: "Policy library", words: "policy policies documents rules price list eligibility" },
  { href: "#/metrics", title: "Metrics", words: "metrics 72 hours sla funnel fairness catch rate numbers" },
  { href: "#/evidence", title: "Tests and evidence", words: "tests evidence checks" },
  { href: "#/about", title: "About and sources", words: "about sources files limits" },
  { href: "#/admin", title: "Admin", words: "admin staff accounts activity log", admin: true },
];
const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
const ICON_CASE = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8.5h6M9 12h6M9 15.5h4"/></svg>`;
const ICON_SEARCH = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
const ICON_ASK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12Z"/></svg>`;

// The sidebar's own icon for a page, so the list matches the menu. Links may be written "#/metrics", "/#/metrics" or
// "/metrics" (the Lovable app's router writes its own), so they are compared without the leading "/" and "#".
const bare = h => (h || "").replace(/^[/#]+/, "");
const navLink = href => [...document.querySelectorAll(".side nav a[href]")].find(a => bare(a.getAttribute("href")) === bare(href));
const navIcon = href => navLink(href)?.querySelector("svg")?.outerHTML || ARROW;
const adminShown = () => { const a = document.getElementById("nav-admin") || navLink("#/admin"); return !!a && !a.hidden && !a.closest("[hidden]"); };

// What an exact ID points at, from the loaded files (IDs only)
function caseItem(id) {
  if (!DB.appsById) return null;
  const c = { group: "Cases", kind: "case", icon: ICON_CASE };
  if (DB.appsById.has(id)) return { ...c, href: `#/case/${id}`, title: id, note: "Application" };
  const apps = DB.appsByApplicant?.get(id);
  if (apps?.length) return { ...c, href: `#/case/${id}`, title: id, note: apps.length > 1 ? `Applicant · ${apps.length} applications` : `Applicant · ${apps[0].application_id}` };
  if (DB.applicants?.has(id) || DB.preforms?.has(id)) return { ...c, href: `#/case/${id}`, title: id, note: "Applicant · no application" };
  return { ...c, title: id, note: "Not in the records: check the ID", off: true };
}

export function jumpItems(raw) {
  const q = raw.trim(), low = q.toLowerCase();
  const ids = findIds(q), idList = [...ids.apps, ...ids.applicants];
  const items = idList.slice(0, 5).map(caseItem).filter(Boolean);
  // Pages match on the words left once any IDs are taken out ("APN-0018 metrics" still finds Metrics)
  const rest = low.replace(/\b(apn|ap)[-\s]?\d{1,4}\b/g, " ").replace(/[\s,;/]+/g, " ").trim();
  const onlyIds = idList.length && !rest;
  const pages = (idList.length && !rest) ? [] : PAGES.filter(p => !p.admin || adminShown()).filter(p => {
    const hay = `${p.title} ${p.words}`.toLowerCase();
    return !rest || hay.includes(rest) || rest.split(" ").every(w => hay.includes(w));
  });
  items.push(...pages.map(p => ({ group: "Pages", kind: "page", href: p.href, title: p.title, note: "Page", icon: navIcon(p.nav || p.href) })));
  if (q && !onlyIds) {
    items.push({ group: "Search", kind: "ask", href: `#/ask?q=${encodeURIComponent(q)}`, title: `Ask Nabat “${q}”`, note: "Ask Nabat", icon: ICON_ASK });
    items.push({ group: "Search", kind: "search", href: `#/policies?q=${encodeURIComponent(q)}`, title: `Search the policies for “${q}”`, note: "Policy library", icon: ICON_SEARCH });
  }
  return items;
}

// The order shown: the first item that can be opened becomes the Top hit, then Cases, Pages and Search.
const GROUPS = ["Cases", "Pages", "Search"];
function arrange(found) {
  const top = found.find(i => !i.off);
  const rest = found.filter(i => i !== top);
  const sections = top ? [{ name: "Top hit", items: [{ ...top, top: true }] }] : [];
  for (const g of GROUPS) { const its = rest.filter(i => i.group === g); if (its.length) sections.push({ name: g, items: its }); }
  return sections;
}

let dlg, input, list, items = [], sel = 0, opener = null;
// Where a chosen item goes: by default the #/ address changes, like the engine's own links. (The Lovable app turns a
// changed #/ address into its own path.) A host app may pass its own go() to initJump instead.
let go = href => { if (location.hash === href) window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = href; };

function draw() {
  const q = input.value.trim();
  const sections = q ? arrange(jumpItems(q)) : [];      // like a search bar: nothing below the field until you type
  items = sections.flatMap(s => s.items);
  sel = items.findIndex(i => !i.off);
  let n = 0;
  list.innerHTML = sections.map((s, g) => `<div role="group" aria-labelledby="jump-g-${g}"><div class="jump-group" id="jump-g-${g}">${esc(s.name)}</div>${
    s.items.map(it => { const i = n++; return `<div role="option" id="jump-opt-${i}" class="jump-item${it.top ? " top" : ""}${it.off ? " off" : ""}" aria-selected="${i === sel}"${it.off ? ` aria-disabled="true"` : ""} data-i="${i}">
      <span class="jump-tile k-${it.kind}">${it.icon}</span><span class="jump-text"><span class="jump-title">${esc(it.title)}</span><span class="jump-note">${esc(it.note)}</span></span></div>`; }).join("")}</div>`).join("")
    || (q ? `<p class="jump-empty">Nothing matches. Type a case ID such as APN-0018, a page name, or a question.</p>` : "");
  list.hidden = !q;
  dlg.classList.toggle("has-results", !!q);
  input.setAttribute("aria-expanded", String(!!q));
  input.setAttribute("aria-activedescendant", sel >= 0 ? `jump-opt-${sel}` : "");
}

function move(step) {
  if (!items.some(i => !i.off)) return;
  let i = sel;
  do { i = (i + step + items.length) % items.length; } while (items[i].off);
  sel = i;
  list.querySelectorAll(".jump-item").forEach((li, n) => li.setAttribute("aria-selected", String(n === sel)));
  input.setAttribute("aria-activedescendant", `jump-opt-${sel}`);
  list.querySelector(`#jump-opt-${sel}`)?.scrollIntoView({ block: "nearest" });
}

function choose(i) {
  const it = items[i];
  if (!it || it.off) return;
  opener = null;          // the page that opens takes the focus, not the button that opened the box
  dlg.close();
  go(it.href);
}

export function openJump() {
  if (document.body.classList.contains("signed-out") || !dlg?.isConnected || dlg.open) return;
  opener = document.activeElement;
  input.value = "";
  draw();
  dlg.showModal();
  input.focus();
}

// The ⌘K label for this computer: "⌘K" on a Mac, "Ctrl K" elsewhere
export const jumpKeyLabel = () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");

// Wires the box (dialog#jumpbox), ⌘K / Ctrl K and any #jump-open button. Returns a function that removes it all, so
// it can be started again (the Lovable app starts it when its layout mounts). opts.go: see go above.
let stop = null;
export function initJump(opts = {}) {
  stop?.();
  dlg = document.getElementById("jumpbox");
  if (!dlg) return () => {};
  if (typeof opts.go === "function") go = opts.go;
  input = dlg.querySelector("input");
  list = dlg.querySelector("#jump-list");
  const ac = new AbortController(), on = { signal: ac.signal };
  document.querySelectorAll("[data-jump-key]").forEach(k => (k.textContent = jumpKeyLabel()));
  input.addEventListener("input", draw, on);
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Enter") { e.preventDefault(); choose(sel); }
  }, on);
  list.addEventListener("mousemove", e => {
    const li = e.target.closest(".jump-item:not(.off)");
    if (!li || Number(li.dataset.i) === sel) return;
    sel = Number(li.dataset.i);
    list.querySelectorAll(".jump-item").forEach((x, n) => x.setAttribute("aria-selected", String(n === sel)));
    input.setAttribute("aria-activedescendant", `jump-opt-${sel}`);
  }, on);
  list.addEventListener("click", e => { const li = e.target.closest(".jump-item"); if (li) choose(Number(li.dataset.i)); }, on);
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); }, on);   // a click on the faded page
  dlg.addEventListener("close", () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); opener = null; }, on);
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      if (document.body.classList.contains("signed-out") || !dlg.isConnected) return;
      e.preventDefault();
      if (dlg.open) dlg.close(); else openJump();
    }
  }, on);
  document.addEventListener("click", e => { if (e.target.closest?.("#jump-open")) openJump(); }, on);
  const mine = () => { ac.abort(); if (dlg?.open) dlg.close(); if (stop === mine) stop = null; };
  stop = mine;
  return mine;
}
