// Nabat engine: copied from the local Nabat website by Lovable/build_upload_folder.py and served from GitHub Pages.
// The Lovable app loads it at startup. Do not edit it here: rebuild and publish again.
// Applicant message drafts (D06), rule-based: what the applicant can act on, taken from the precheck, in the language
// they chose (P01 Q1.4). Every draft is an unsent draft for staff to review and send: Nabat sends nothing.
// Only items the applicant can fix go in (missing answers, figures to confirm, documents to send again). Approvals,
// referrals and anything a person must first check on the document stay internal. Names stay out of anything sent to
// Gemini: assist.js may reword the body from these items with placeholders, then fills the placeholders in on screen.
import { DB } from "./data.js";
import { esc } from "./util.js";
import { precheckById, DOC_RULES } from "./rules.js";
import * as R from "./render.js";

// Placeholders, per language. Nabat fills name, role and company from P01 Q1.1, Q1.2 and the legal name when they're
// recorded; staff fill the rest.
export const PH = {
  en: { name: "[Contact name]", role: "[Role]", company: "[Company]", staff: "[Your name]", contact: "[How to reach your relationship manager]", stop: "[How to stop reminders]" },
  ar: { name: "[اسم جهة الاتصال]", role: "[المنصب]", company: "[اسم الشركة]", staff: "[اسمك]", contact: "[طريقة التواصل مع مدير العلاقة]", stop: "[طريقة إيقاف التذكيرات]" },
};

// Document names in Arabic (D07 §3 table, by document code)
const DOC_AR = {
  TL: "الرخصة التجارية", MOA: "عقد التأسيس والنظام الأساسي", SHR: "سجل المساهمين", RES: "قرار مجلس الإدارة أو التوكيل",
  ADR: "إثبات عنوان الشركة", BNK: "كشوف الحساب المصرفي", IDO: "جواز سفر المالك أو هويته الإماراتية", IDS: "جواز سفر مشغّل الحساب أو هويته الإماراتية",
  CGS: "شهادة حسن القيد", LIC: "الترخيص الصادر عن الجهة الرقابية المالية", AML: "سياسة مكافحة غسل الأموال", FIN: "البيانات المالية المدققة",
  FOD: "نشرة إصدار الصندوق", FML: "ترخيص مدير الصندوق", SOF: "بيان مصدر الأموال",
};
// Pre-form questions in the applicant's words: [English, Arabic]
const LABELS = {
  "Trade licence number": ["your trade licence number", "رقم الرخصة التجارية"],
  "Country of incorporation": ["the country where your business is incorporated", "بلد تأسيس شركتكم"],
  "Business type": ["your type of business", "نوع نشاط شركتكم"],
  "Business description": ["the description of your business", "وصف نشاط شركتكم"],
  "Owner countries": ["the countries of your business's owners", "دول ملاك شركتكم"],
  "Holds a financial licence": ["whether your business holds a financial licence", "ما إذا كانت شركتكم تحمل ترخيصًا ماليًا"],
  "Regulator": ["the regulator that issued your financial licence", "الجهة الرقابية التي أصدرت ترخيصكم المالي"],
  "Financial licence number": ["your financial licence number", "رقم ترخيصكم المالي"],
  "Countries outside the UAE": ["the countries outside the UAE that you work with", "الدول التي تتعاملون معها خارج الإمارات"],
  "Sectors": ["your business sectors", "قطاعات نشاط شركتكم"],
  "Payments received per month": ["the number of payments you expect to receive each month", "عدد المدفوعات الواردة المتوقع شهريًا"],
  "Value received per month": ["the total value you expect to receive each month", "قيمة المدفوعات الواردة المتوقعة شهريًا"],
  "Average payment received": ["the average payment you expect to receive", "متوسط الدفعة الواردة المتوقع"],
  "Payments sent per month": ["the number of payments you expect to send each month", "عدد المدفوعات الصادرة المتوقع شهريًا"],
  "Value sent per month": ["the total value you expect to send each month", "قيمة المدفوعات الصادرة المتوقعة شهريًا"],
  "Average payment sent": ["the average payment you expect to send", "متوسط الدفعة الصادرة المتوقع"],
};
const LEGAL_NAME = ["Confirmation of your company's legal name, exactly as it appears on your trade licence.", "تأكيد الاسم القانوني لشركتكم كما يظهر تمامًا في الرخصة التجارية."];

let BY_ID = null;
const docById = id => {
  if (!BY_ID) BY_ID = new Map((DB.documents || []).map(d => [d.document_id, d]));
  return BY_ID.get(id);
};
const docNames = (codes, ar) => [...new Set(codes)].map(c => (ar ? DOC_AR[c] : DOC_RULES[c]?.short) || null).filter(Boolean);
const codesOf = item => (item.docs || []).map(id => docById(id)?.document_code).filter(Boolean);
const missingCodes = item => item.evidence.map(e => /document_code ([A-Z]{2,3})$/.exec(e.label)?.[1]).filter(Boolean);

// The applicant's requests, from the precheck items: [{ key, en, ar, from }] (from: the precheck item's title).
export function requestsFor(res) {
  const out = new Map();
  const put = (key, en, ar, item) => { if (!out.has(key)) out.set(key, { key, en, ar, from: [] }); out.get(key).from.push(item.title); };
  const docLine = (key, item, codes, en, ar, extra = ["", ""]) => {
    const e = docNames(codes, false), a = docNames(codes, true);
    if (e.length) put(key, `${en} ${e.join("; ")}.${extra[0]}`, `${ar} ${a.join("؛ ")}.${extra[1]}`, item);
  };
  for (const item of res.items) {
    switch (item.code) {
      case "COUNTRY_BLANK": put("country", "The country where your business is incorporated.", "بلد تأسيس شركتكم.", item); break;
      case "Q210_BLANK": put("owners", "The countries your business is owned or managed from.", "الدول التي تُملك شركتكم أو تُدار منها.", item); break;
      case "LICENCE_DETAILS_BLANK": case "LICENSED_TYPE_NO_LICENCE": case "CLIENT_PAY_NO_LICENCE":
        put("licence", "Your financial licence details: the regulator and the licence number.", "بيانات ترخيصكم المالي: الجهة الرقابية ورقم الترخيص.", item); break;
      case "REGULATOR_NOT_UAE": put("regulator", "Confirmation of the regulator that issued your financial licence.", "تأكيد الجهة الرقابية التي أصدرت ترخيصكم المالي.", item); break;
      case "TREASURY_NO_VOLUME": put("volumes", "Your expected monthly payments received and sent: the number of payments, the average amount and the total value.", "المدفوعات الشهرية المتوقعة الواردة والصادرة: عدد المدفوعات ومتوسط المبلغ والقيمة الإجمالية.", item); break;
      case "CLIENT_PAY_FX": put("fx", "Confirmation of whether you plan to convert currencies, and on which account.", "تأكيد ما إذا كنتم تخططون لتحويل العملات، وعلى أي حساب.", item); break;
      case "ARITHMETIC": {
        const sent = /\bsent\b/.test(item.title);
        put(`arith-${sent ? "s" : "r"}`, `Confirmation of your expected monthly payments ${sent ? "sent" : "received"}: the number of payments multiplied by the average amount does not match the monthly total in your application.`,
          `تأكيد المدفوعات الشهرية المتوقعة ${sent ? "الصادرة" : "الواردة"}: عدد المدفوعات مضروبًا في متوسط المبلغ لا يساوي الإجمالي الشهري الوارد في طلبكم.`, item);
        break;
      }
      case "VOLUME_RANGE": {
        const label = item.title.split(" on the application")[0], l = LABELS[label];
        if (l) put(`range-${label}`, `Confirmation of ${l[0]}: the figure in your application is outside the range you chose on the pre-application form.`, `تأكيد ${l[1]}: الرقم الوارد في طلبكم خارج النطاق الذي اخترتموه في نموذج ما قبل الطلب.`, item);
        break;
      }
      case "DESC_COUNTRY": case "SECTOR_UNKNOWN":
        put("describe", "A short description of your business activities, your main customers and suppliers, and the countries you work with.", "وصف موجز لأنشطة شركتكم وعملائكم ومورديكم الرئيسيين والدول التي تتعاملون معها.", item); break;
      case "PREFORM_DIFF": {
        const label = item.title.split(" differs")[0];
        if (label === "Legal name") { put("legal", ...LEGAL_NAME, item); break; }
        const l = LABELS[label];
        if (l) put(`pre-${label}`, `Confirmation of ${l[0]}: your pre-application form and your application give different answers.`, `تأكيد ${l[1]}: تختلف الإجابة في نموذج ما قبل الطلب عن الإجابة في طلبكم.`, item);
        break;
      }
      case "DOC_NAME": case "DOC_NAME_PREFORM": put("legal", ...LEGAL_NAME, item); break;
      case "DOC_UNREADABLE": docLine("unreadable", item, codesOf(item), "A clear and complete copy of:", "نسخة واضحة وكاملة من:"); break;
      case "DOC_EXPIRED": {
        const codes = codesOf(item);
        docLine("expired", item, codes, "A current copy of:", "نسخة سارية من:", codes.includes("TL")
          ? [" A trade licence needs 30 days or more before it expires.", " يجب أن يتبقى على انتهاء الرخصة التجارية 30 يومًا أو أكثر."] : ["", ""]);
        break;
      }
      case "DOC_TOO_OLD": docLine("old", item, codesOf(item), "A more recent copy of:", "نسخة أحدث من:"); break;
      case "DOC_LANGUAGE": docLine("language", item, codesOf(item), "A certified Arabic or English translation of:", "ترجمة قانونية مصدّقة إلى العربية أو الإنجليزية لـ:"); break;
      case "DOC_MISSING": docLine("missing", item, missingCodes(item), "A copy of:", "نسخة من:"); break;
      case "DOC_OWNER_IDS": put("owner-ids", "A passport or Emirates ID for each person who owns or controls 25% or more of the business.", "جواز سفر أو هوية إماراتية لكل شخص يملك 25% أو أكثر من الشركة أو يسيطر عليها.", item); break;
      default: break;   // approvals, referrals, items a person must check first, not checked, information only
    }
  }
  return [...out.values()];
}

// Everything a draft needs, without Gemini: { app, lang, langNote, to, fill, items, internal, res }
export function draftParts(app) {
  const res = precheckById(app.application_id);
  const pre = DB.preforms.get(app.applicant_id) || {};
  const chosen = pre.q1_4_preferred_language || "";
  const lang = chosen === "Arabic" ? "ar" : "en";
  const items = requestsFor(res);
  const counted = res.items.filter(i => !["NOT_CHECKED", "INFO"].includes(i.category));
  return {
    app, res, lang, items,
    langNote: chosen ? `${chosen} (P01 Q1.4)` : "English: Q1.4 is blank in the pre-form, so confirm the language before sending",
    to: pre.q1_3_work_email || "",
    fill: { name: pre.q1_1_full_name || "", role: pre.q1_2_position || "", company: app.legal_name || pre.q2_1_legal_name || "" },
    internal: counted.length - items.reduce((n, x) => n + x.from.length, 0),
  };
}

// Nabat's own wording (used when Gemini is off, or when its draft doesn't pass the check): { subject, body }
export function templateDraft(parts) {
  const p = PH[parts.lang], list = parts.items.map((x, i) => `${i + 1}. ${parts.lang === "ar" ? x.ar : x.en}`).join("\n");
  if (parts.lang === "ar") return {
    subject: "طلبكم لدى بنك غاف: ما نحتاجه منكم",
    body: `السادة ${p.company} المحترمون،\nعناية ${p.name}، ${p.role}\n\nشكرًا لتقديم طلبكم إلى بنك غاف. لمتابعة مراجعة الطلب، نحتاج إلى ما يلي:\n\n${list}\n\nيرجى الرد على هذه الرسالة مع المعلومات أو المستندات المطلوبة، وسيتابع أحد أعضاء فريقنا مراجعة طلبكم.\n\nمع خالص التحية،\n${p.staff}\nبنك غاف`,
  };
  return {
    subject: "Your Ghaf Bank application: what we need from you",
    body: `Dear ${p.name},\n${p.role}, ${p.company}\n\nThank you for your application to Ghaf Bank. To continue our review, we need the following:\n\n${list}\n\nPlease reply to this email with the information or documents above. A member of our team will then continue the review of your application.\n\nKind regards,\n${p.staff}\nGhaf Bank`,
  };
}

// The lines Nabat adds to every draft, whoever wrote the body (D06 A7: say an AI system wrote it and give a way to
// reach a person; A4: say how to stop reminders).
export function footer(lang) {
  const p = PH[lang];
  return lang === "ar"
    ? `كُتبت هذه الرسالة بمساعدة نظام ذكاء اصطناعي. للتواصل مع أحد موظفينا، يرجى الرد على هذه الرسالة أو ${p.contact}. لإيقاف التذكيرات: ${p.stop}.`
    : `This message was written with the help of an AI system. To reach a person, reply to this email or use ${p.contact}. To stop reminders: ${p.stop}.`;
}

// Name, role and company go in on screen only (never to Gemini). Blank ones stay as placeholders for staff.
export function fillIn(text, parts) {
  const p = PH[parts.lang];
  let t = String(text);
  for (const k of ["name", "role", "company"]) if (parts.fill[k]) t = t.split(p[k]).join(parts.fill[k]);
  return t;
}

const D06 = (sec, page) => ({ doc: "D06", label: `Brand voice and applicant contact rules ${sec}`, page });

// The draft card. draft: { subject, body } (placeholders not yet filled); by: "nabat" or "gemini"; note: optional HTML.
export function draftCard(parts, draft, { by = "nabat", note = "", copy = false } = {}) {
  const ar = parts.lang === "ar";
  const id = parts.app.application_id;
  if (!parts.items.length) {
    return `<div class="card draft-card"><div class="draft-label">No applicant message needed for the items found</div>
      <p>Nabat found nothing on <b>${esc(id)}</b> that the applicant can act on${parts.internal > 0 ? `: the ${parts.internal} item${parts.internal === 1 ? "" : "s"} found ${parts.internal === 1 ? "is" : "are"} for staff (approvals, referrals or checks a person makes on the document)` : ""}.</p>
      <p class="muted small">Ask “precheck ${esc(id)}” for the items and who acts next.</p>
      ${R.references([R.refLink(D06("A7", 1)), R.refLink({ doc: "D07", label: "Eligibility policy §7", page: 4 })])}</div>`;
  }
  const text = `${fillIn(draft.body, parts)}\n\n${footer(parts.lang)}`;
  return `<div class="card draft-card" data-lang="${parts.lang}">
    <div class="draft-label">Unsent draft — staff to review and send</div>
    ${note}
    <dl class="draft-meta">
      <div><dt>To</dt><dd>${parts.to ? `${esc(parts.to)} <span class="muted small">work email, P01 Q1.3</span>` : `<span class="muted">Q1.3 is blank: find the work email before sending</span>`}</dd></div>
      <div><dt>Language</dt><dd>${esc(parts.langNote)}</dd></div>
      <div><dt>Type</dt><dd>Service message about the application (no marketing, so no marketing consent is needed)</dd></div>
      <div><dt>Subject</dt><dd${ar ? ' dir="rtl" lang="ar"' : ""}>${esc(fillIn(draft.subject, parts))}</dd></div>
    </dl>
    <div class="draft-body"${ar ? ' dir="rtl" lang="ar"' : ' lang="en"'}>${esc(text)}</div>
    ${copy ? `<div class="draft-actions"><button type="button" class="btn" data-copy-draft>Copy the draft</button><span class="muted small" data-copy-note aria-live="polite"></span></div>` : ""}
    <div class="draft-written muted small">${by === "gemini" ? "Body written by Gemini from the items below, then checked by Nabat. Nabat added the last paragraph." : "Written by Nabat's rules from the items below."} ${ar ? "Ask an Arabic-speaking colleague to read it before it is sent." : ""}</div>
    <p class="small"><b>Before sending:</b> a service officer confirms each document item on the document itself (D07 §3). Replace the placeholders in brackets. Record the message on the file (D06 A9).</p>
    <p class="muted small">Not checked: how many reminders were already sent, because the files have no contact records (D06 A2 allows at most three, no more than one a week).${parts.internal > 0 ? ` Left out: ${parts.internal} item${parts.internal === 1 ? "" : "s"} for staff only (approvals, referrals or checks a person makes on the document).` : ""}</p>
    <details><summary>The ${parts.items.length} item${parts.items.length === 1 ? "" : "s"} in this draft and the precheck items they come from</summary><ul class="small">
      ${parts.items.map(x => `<li>${esc(x.en)} <span class="muted">← ${esc([...new Set(x.from)].join("; "))}</span></li>`).join("")}</ul></details>
    ${R.references([D06("A5", 1), D06("A6", 1), D06("A7", 1), D06("A8", 1), D06("B4", 2), D06("B7", 2)].map(R.refLink).concat([R.fileLink("P01", "q1_3_work_email, q1_4_preferred_language"), R.refLink({ doc: "D07", label: "Eligibility policy §3 (documents)", page: 2 })]))}
  </div>`;
}

// The chat's answer to "draft a message to the applicant for APN-0018".
export function draftAnswerHtml(app) {
  const parts = draftParts(app);
  return R.caseHeader(app) + draftCard(parts, templateDraft(parts));
}
