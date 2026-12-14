// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Staff accounts: the Admin page (staff list and activity log) and the "case opened" entries in the activity log.
// Everything here goes through Lovable Cloud's table rules with the signed-in person's own session, so the rules,
// not this code, decide who may see or change what: only the admin can read the log or change the staff list.
import { esc } from "./util.js";
import { ROLES } from "./rules.js";
import { account, accountsSettings, accessToken } from "./auth.js";

export const ACTIONS = ["Signed in", "Account created", "Review saved", "Staff added", "Staff changed", "Staff removed", "Case opened"];
const PAGE = 200;

// A call to one of the Cloud's tables with the signed-in person's session. Returns { data, total }.
async function table(path, { method = "GET", body, count = false, prefer } = {}) {
  const c = await accountsSettings();
  if (!c) throw new Error("Staff accounts aren't switched on for this app.");
  const token = await accessToken();
  if (!token) throw new Error("Your sign-in has ended. Reload the page and sign in again.");
  const headers = { apikey: c.key, Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const p = [prefer, count ? "count=exact" : ""].filter(Boolean).join(",");
  if (p) headers.Prefer = p;
  let res;
  try {
    res = await fetch(`${c.url}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  } catch {
    throw new Error("Couldn't reach Lovable Cloud. Check the internet connection.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const m = String(data?.message || data?.error || `HTTP ${res.status}`);
    if (res.status === 401 || res.status === 403 || data?.code === "42501" || /row-level security|permission denied/i.test(m)) {
      throw new Error("Lovable Cloud refused this: only the admin can do it, and only while signed in.");
    }
    if (data?.code === "23505") throw new Error("That email is already on the staff list.");
    if (data?.code === "23514" || data?.code === "P0001") throw new Error(`Lovable Cloud refused the change: ${m}`);
    throw new Error(`Lovable Cloud refused the request: ${m}`);
  }
  const total = Number((res.headers.get("Content-Range") || "").split("/")[1]);
  return { data, total: Number.isFinite(total) ? total : null };
}

// ---------- "Case opened" ----------
// Called by the case page and the chat. Recorded at most once per case, place and 15 minutes in this browser tab,
// so following up on the same case doesn't fill the log. Never blocks or breaks the page if it can't be saved.
const recent = new Map();
export function logCaseOpened(ids, where = "case page") {
  if (!account()) return;
  const place = where === "chat" ? "chat" : "case page";
  const now = Date.now();
  const rows = [...new Set([].concat(ids || []).map(x => String(x).toUpperCase()))]
    .filter(id => /^(APN|AP)-\d{4}$/.test(id))
    .filter(id => !(recent.get(id + place) > now - 15 * 60e3))
    .map(id => { recent.set(id + place, now); return { action: "Case opened", application_id: id, detail: place }; });
  if (rows.length) table("activity_log", { method: "POST", body: rows, prefer: "return=minimal" }).catch(() => {});
}

// ---------- Admin page ----------
const fmtTime = v => {
  const d = new Date(v);
  if (isNaN(d)) return esc(v ?? "");
  const two = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
const roleOptions = sel => ROLES.map(r => `<option${r === sel ? " selected" : ""}>${esc(r)}</option>`).join("");

// Fills el with the Admin page. For anyone but the admin it shows a short refusal and asks the Cloud for nothing.
// The page's dark hero, the same panel every page opens with (render.js pageHero, without the numbers).
const adminHero = lead => `<header class="hero page-hero no-stats"><div class="hero-copy"><p class="hero-eyebrow">Admin · staff accounts and activity</p><h1 class="hero-title">Admin</h1><p class="hero-lead">${lead}</p></div><div class="hero-art" aria-hidden="true"><span class="hero-glow"></span><span class="glass-stack files"><i></i><i></i><i></i></span></div></header>`;

export async function renderAdmin(el, { me = account() } = {}) {
  if (!me?.is_admin) {
    el.innerHTML = `${adminHero("Staff accounts and the activity log.")}<div class="notice">Only the admin can open this page. The staff list and the activity log are kept by Lovable Cloud, whose table rules show them to the admin only.</div>`;
    return;
  }
  const state = { staff: [], lastSignIn: new Map(), log: [], total: null, filters: {}, editing: "", caseIgnored: "" };
  el.innerHTML = `${adminHero("Staff accounts and the activity log. Only you see this page: Lovable Cloud's table rules show the staff list and the log to the admin only, whichever app you use.")}
    <div class="card" id="staff-card"><div class="card-title">Staff</div>
      <p class="muted small">Only emails on this list can create an account and use Nabat. Each person's name and role are recorded on every review they save. Removing someone stops their access at once; their reviews stay. Ask new staff to open Nabat and choose “Create your account” with the email you added.</p>
      <form class="staff-add" novalidate>
        <label>Email<input name="email" type="email" autocomplete="off" required maxlength="200" placeholder="name@example.com"></label>
        <label>Name<input name="full_name" autocomplete="off" required minlength="2" maxlength="80"></label>
        <label>Role<select name="job_role">${roleOptions(ROLES[0])}</select></label>
        <label class="chk"><input type="checkbox" name="is_admin"> Admin</label>
        <button type="submit" class="primary">Add to staff list</button>
      </form>
      <div class="form-err" id="staff-err" hidden></div>
      <div id="staff-list"><p class="muted">Loading the staff list…</p></div>
    </div>
    <div class="card" id="log-card"><div class="card-title">Activity log</div>
      <p class="muted small">Sign-ins, new accounts, reviews saved and staff changes are recorded by Lovable Cloud itself, so they can't be skipped or edited. “Case opened” is recorded by the app when a case page or a chat answer about a case is shown (once per case every 15 minutes). No entry can be changed or deleted.</p>
      <form class="log-filters filters" novalidate>
        <label>Person<select name="actor"><option value="">Everyone</option></select></label>
        <label>Action<select name="action"><option value="">All actions</option>${ACTIONS.map(a => `<option>${esc(a)}</option>`).join("")}</select></label>
        <label>Case<input name="case" placeholder="APN-0018" maxlength="8" autocomplete="off"></label>
        <label>From<input name="from" type="date"></label>
        <label>To<input name="to" type="date"></label>
        <button type="button" class="btn" id="log-csv">Download CSV</button>
      </form>
      <div id="log-list"><p class="muted">Loading the activity log…</p></div>
    </div>`;
  const $ = s => el.querySelector(s);
  const staffErr = $("#staff-err");
  const showErr = (box, m) => { box.hidden = !m; box.textContent = m || ""; };

  const drawStaff = () => {
    const rows = state.staff.map(s => {
      const editing = state.editing === s.email;
      const last = state.lastSignIn.get(s.email);
      if (editing) {
        return `<tr data-email="${esc(s.email)}" class="editing"><td><input name="full_name" value="${esc(s.full_name)}" maxlength="80" aria-label="Name"></td>
          <td>${esc(s.email)}</td><td><select name="job_role" aria-label="Role">${roleOptions(s.job_role)}</select></td>
          <td><label class="chk"><input type="checkbox" name="is_admin"${s.is_admin ? " checked" : ""}> Admin</label></td>
          <td>${s.active ? "Active" : "Removed"}</td><td colspan="2"></td>
          <td class="actions"><button type="button" class="primary" data-do="save">Save</button> <button type="button" class="btn" data-do="cancel">Cancel</button></td></tr>`;
      }
      return `<tr data-email="${esc(s.email)}"${s.active ? "" : ' class="removed"'}><td>${esc(s.full_name)}</td><td>${esc(s.email)}</td><td>${esc(s.job_role)}</td>
        <td>${s.is_admin ? "<b>Admin</b>" : "—"}</td><td>${s.active ? "Active" : "Removed"}</td>
        <td>${fmtTime(s.added_at)}<div class="muted small">by ${esc(s.added_by || "—")}</div></td><td>${last ? fmtTime(last) : '<span class="muted">never</span>'}</td>
        <td class="actions"><button type="button" class="btn" data-do="edit">Change</button>
          ${s.active ? `<button type="button" class="btn danger" data-do="remove">Remove</button>` : `<button type="button" class="btn" data-do="readd">Add back</button>`}</td></tr>`;
    }).join("");
    $("#staff-list").innerHTML = state.staff.length
      ? `<div class="table-wrap"><table class="t staff"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Admin</th><th>Status</th><th>Added</th><th>Last sign-in</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
         <p class="muted small">${state.staff.filter(s => s.active).length} active of ${state.staff.length} on the list.</p>`
      : `<p class="muted">Nobody is on the staff list yet.</p>`;
    const sel = $(".log-filters select[name=actor]"), cur = sel.value;
    sel.innerHTML = `<option value="">Everyone</option>` + state.staff.map(s => `<option value="${esc(s.email)}"${s.email === cur ? " selected" : ""}>${esc(s.full_name)} (${esc(s.email)})</option>`).join("");
  };

  const loadStaff = async () => {
    try {
      const [{ data: staff }, { data: ins }] = await Promise.all([
        table("staff?select=email,full_name,job_role,is_admin,active,added_at,added_by&order=added_at.asc"),
        table(`activity_log?select=actor_email,at&action=eq.${encodeURIComponent("Signed in")}&order=at.desc&limit=2000`),
      ]);
      state.staff = staff || [];
      state.lastSignIn = new Map();
      for (const r of ins || []) if (!state.lastSignIn.has(r.actor_email)) state.lastSignIn.set(r.actor_email, r.at);
      drawStaff();
    } catch (e) {
      $("#staff-list").innerHTML = `<div class="notice">${esc(e.message)}</div>`;
    }
  };

  // The role each person had when the entry was made. A database without the actor_role column (before the
  // roles update) still works: the log is read without it and the Role column says so.
  let logCols = "at,actor_email,actor_role,action,application_id,detail";
  const logTable = async (offset, limit, opts) => {
    try {
      return await table(logQuery(offset, limit), opts);
    } catch (e) {
      if (!logCols.includes("actor_role") || !/actor_role|column/i.test(e.message)) throw e;
      logCols = logCols.replace(",actor_role", "");
      state.noRole = true;
      return table(logQuery(offset, limit), opts);
    }
  };
  const logQuery = (offset, limit) => {
    const f = state.filters, q = [`select=${logCols}`, "order=at.desc", `offset=${offset}`, `limit=${limit}`];
    if (f.actor) q.push(`actor_email=eq.${encodeURIComponent(f.actor)}`);
    if (f.action) q.push(`action=eq.${encodeURIComponent(f.action)}`);
    if (f.case) q.push(`application_id=eq.${encodeURIComponent(f.case)}`);
    if (f.from) q.push(`at=gte.${encodeURIComponent(new Date(f.from + "T00:00:00").toISOString())}`);
    if (f.to) q.push(`at=lt.${encodeURIComponent(new Date(new Date(f.to + "T00:00:00").getTime() + 864e5).toISOString())}`);
    return "activity_log?" + q.join("&");
  };
  const logRow = r => `<tr><td>${fmtTime(r.at)}</td><td>${esc(r.actor_email || "—")}</td><td>${esc(r.actor_role || "—")}</td><td>${esc(r.action)}</td>
    <td>${r.application_id ? `<a class="mono" href="#/case/${esc(r.application_id)}">${esc(r.application_id)}</a>` : "—"}</td><td>${esc(r.detail || "")}</td></tr>`;
  const drawLog = () => {
    const desc = Object.entries(state.filters).filter(([, v]) => v).map(([k, v]) => `${k === "actor" ? "person" : k} ${v}`).join("; ");
    $("#log-list").innerHTML = state.log.length
      ? `<p class="small">${state.total == null ? state.log.length : state.total.toLocaleString("en-US")} entr${(state.total ?? state.log.length) === 1 ? "y" : "ies"}${desc ? ` (${esc(desc)})` : ""}; newest first.</p>
         <div class="table-wrap"><table class="t log"><thead><tr><th>When</th><th>Who</th><th>Role</th><th>Action</th><th>Case</th><th>Detail</th></tr></thead><tbody>${state.log.map(logRow).join("")}</tbody></table></div>
         ${state.noRole ? `<p class="small muted">Roles aren't recorded yet: the database update that adds them hasn't been run.</p>` : `<p class="small muted">Role is the person's role on the staff list when the entry was made; “· Admin” marks the decision owner. Entries from before roles were recorded show —.</p>`}
         ${state.total != null && state.log.length < state.total ? `<button type="button" class="btn" id="log-more">Show ${Math.min(PAGE, state.total - state.log.length)} older entries</button>` : ""}`
      : `<p class="muted">No entries${desc ? ` for ${esc(desc)}` : " yet"}.</p>`;
    if (state.caseIgnored) $("#log-list").insertAdjacentHTML("afterbegin", `<p class="small warn-text">The case filter is off: “${esc(state.caseIgnored)}” isn't a full ID. Type one like APN-0018 or AP-0042.</p>`);
  };
  const loadLog = async (more = false) => {
    try {
      const { data, total } = await logTable(more ? state.log.length : 0, PAGE, { count: true });
      state.log = more ? state.log.concat(data || []) : data || [];
      state.total = total;
      drawLog();
    } catch (e) {
      $("#log-list").innerHTML = `<div class="notice">${esc(e.message)}</div>`;
    }
  };

  $(".staff-add").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.currentTarget, btn = f.querySelector("button");
    const row = { email: f.email.value.trim().toLowerCase(), full_name: f.full_name.value.trim(), job_role: f.job_role.value, is_admin: f.is_admin.checked };
    const problems = [];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) problems.push("Enter a valid email address.");
    if (row.full_name.length < 2 || row.full_name.length > 80) problems.push("Enter the person's name (2–80 characters).");
    if (!ROLES.includes(row.job_role)) problems.push("Choose a role.");
    if (state.staff.some(s => s.email === row.email)) problems.push("That email is already on the list; use Change or Add back.");
    if (problems.length) return showErr(staffErr, problems.join(" "));
    showErr(staffErr, "");
    btn.disabled = true; btn.textContent = "Adding…";
    try {
      await table("staff", { method: "POST", body: row, prefer: "return=minimal" });
      f.reset();
      await Promise.all([loadStaff(), loadLog()]);
    } catch (ex) { showErr(staffErr, ex.message); }
    btn.disabled = false; btn.textContent = "Add to staff list";
  });

  $("#staff-list").addEventListener("click", async e => {
    const b = e.target.closest("button[data-do]");
    if (!b) return;
    const tr = b.closest("tr"), email = tr.dataset.email, s = state.staff.find(x => x.email === email);
    if (!s) return;
    const change = async (patch, confirmText) => {
      if (confirmText && !confirm(confirmText)) return;
      b.disabled = true;
      try {
        await table(`staff?email=eq.${encodeURIComponent(email)}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
        state.editing = "";
        showErr(staffErr, "");
        await Promise.all([loadStaff(), loadLog()]);
      } catch (ex) { showErr(staffErr, ex.message); b.disabled = false; }
    };
    if (b.dataset.do === "edit") { state.editing = email; drawStaff(); return; }
    if (b.dataset.do === "cancel") { state.editing = ""; drawStaff(); return; }
    if (b.dataset.do === "save") {
      const full_name = tr.querySelector("[name=full_name]").value.trim(), job_role = tr.querySelector("[name=job_role]").value, is_admin = tr.querySelector("[name=is_admin]").checked;
      if (full_name.length < 2 || full_name.length > 80) return showErr(staffErr, "Enter the person's name (2–80 characters).");
      if (!ROLES.includes(job_role)) return showErr(staffErr, "Choose a role.");
      return change({ full_name, job_role, is_admin });
    }
    if (b.dataset.do === "remove") return change({ active: false }, `Remove ${s.full_name} (${email})? They can't sign in or use Nabat after this. Their reviews stay, and you can add them back later.`);
    if (b.dataset.do === "readd") return change({ active: true });
  });

  const filtersForm = $(".log-filters");
  const applyFilters = () => {
    const f = new FormData(filtersForm);
    const c = String(f.get("case") || "").trim().toUpperCase();
    const next = { actor: f.get("actor") || "", action: f.get("action") || "", case: /^(APN|AP)-\d{4}$/.test(c) ? c : "", from: f.get("from") || "", to: f.get("to") || "" };
    state.caseIgnored = c && !next.case ? c : "";
    if (JSON.stringify(next) === JSON.stringify(state.filters) && !state.caseIgnored) return drawLog();
    state.filters = next;
    loadLog();
  };
  filtersForm.addEventListener("change", applyFilters);
  filtersForm.addEventListener("submit", e => { e.preventDefault(); applyFilters(); });
  // The case box applies as soon as it holds a full ID (or is emptied), and on Enter.
  filtersForm.case.addEventListener("input", e => { if (!e.target.value.trim() || /^(APN|AP)-\d{4}$/i.test(e.target.value.trim())) applyFilters(); });
  filtersForm.case.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); applyFilters(); } });
  $("#log-list").addEventListener("click", e => { if (e.target.id === "log-more") { e.target.disabled = true; loadLog(true); } });
  $("#log-csv").addEventListener("click", async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Preparing…";
    try {
      const all = [];
      for (let from = 0; ; from += 1000) {
        const { data } = await logTable(from, 1000);
        all.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      download(activityCsv(all), "nabat_activity_log.csv");
    } catch (ex) { alert(ex.message); }
    b.disabled = false; b.textContent = "Download CSV";
  });

  await Promise.all([loadStaff(), loadLog()]);
}

// The activity log as CSV. Cells that start with = + - @ get a leading ' so a spreadsheet never runs them as formulas.
export const LOG_FIELDS = ["at", "actor_email", "actor_role", "action", "application_id", "detail"];
export function activityCsv(rows) {
  const cell = v => {
    let t = String(v ?? "").replace(/\r\n?/g, "\n");
    if (/^[=+\-@\t]/.test(t)) t = "'" + t;
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [LOG_FIELDS.join(","), ...rows.map(r => LOG_FIELDS.map(k => cell(r[k])).join(","))].join("\r\n") + "\r\n";
}

function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
