// AI quality review of a closed hair-transplant case from its uploaded photos.
// Server only. Photos (no name/phone) go to OpenAI as a *background* Responses job
// because a review can take minutes; collectFinished() picks the results up
// (called whenever /super-admin/ai-review loads).
import crypto from "crypto";
import mongoose from "mongoose";
import { after } from "next/server";
import connectDB from "@/lib/db";
import Patient from "@/models/Patient";
import PatientAiReview from "@/models/PatientAiReview";

const MODEL = process.env.AI_REVIEW_MODEL || "gpt-5.5";
const EFFORT = process.env.AI_REVIEW_EFFORT || "high";
// Only surgeries from 1 Dec 2026 (IST) onwards are reviewed.
export const REVIEW_FROM = new Date("2026-11-30T18:30:00.000Z");
const MAX_IMAGES = 10; // cost control
// Cost control: reviews started per IST day, automatic and manual together. 0 = none.
const envLimit = parseInt(process.env.AI_REVIEW_DAILY_LIMIT, 10);
export const DAILY_LIMIT = envLimit >= 0 ? envLimit : 10;
const MAX_BYTES = 15 * 1024 * 1024;
const NOT_IMAGE = /\.(pdf|docx?|xlsx?|csv|txt|zip|heic)(\?|$)/i;
const OPENAI = "https://api.openai.com/v1/responses";
const auth = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` });

export const photosOf = (p) => (p?.documents?.images || []).filter((u) => u && !NOT_IMAGE.test(u));
export const imagesKeyOf = (urls) => crypto.createHash("sha1").update([...urls].sort().join("|")).digest("hex");
// Over the cap, take photos evenly across the set so front, top, sides and back all stay covered.
export const pickPhotos = (urls) =>
  urls.length <= MAX_IMAGES ? urls : Array.from({ length: MAX_IMAGES }, (_, i) => urls[Math.floor((i * urls.length) / MAX_IMAGES)]);
const inWindow = (d) => d && new Date(d) >= REVIEW_FROM && new Date(d) <= new Date();

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rating", "verdict", "summary", "confidence", "strengths", "issues", "improvements"],
  properties: {
    rating: { type: "integer", description: "1 = poor, 5 = excellent" },
    verdict: { type: "string", description: "One simple sentence, max 12 words" },
    summary: { type: "string", description: "2-3 short, simple sentences" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    strengths: { type: "array", description: "Max 4, one short sentence each", items: { type: "string" } },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "detail", "severity"],
        properties: {
          title: { type: "string", description: "3-6 plain words, e.g. 'Gap in the middle'" },
          detail: { type: "string", description: "1-2 short sentences: what is wrong, where, and why it matters" },
          severity: { type: "string", enum: ["minor", "moderate", "major"] },
        },
      },
    },
    improvements: { type: "array", description: "Max 5, one short action each, starting with a verb", items: { type: "string" } },
  },
};

const INSTRUCTIONS = `You are a senior hair-restoration surgeon (ISHRS fellow level) auditing the surgical work of a hair transplant clinic.
You get the photos uploaded for one case. They are mostly taken on the surgery day: in the OT, immediately after implantation
and after bandaging (often WhatsApp-compressed), sometimes with pre-op or follow-up shots mixed in. Photos are unlabelled; work out
the view (front, top, crown, sides, donor/back) and stage of each yourself.

Judge the surgical work that is visible:
- Hairline design: shape, naturalness, symmetry, age-appropriate height, temporal points, feathering/irregular zone versus a straight or "pluggy" line.
- Implantation: graft angle and direction (should follow natural flow, acute at the hairline), density and its distribution, spacing, single-hair grafts at the front, grafts seated flush (raised/popped or buried grafts), gaps, untreated islands or missed zones, blending with existing hair, crown whorl.
- Recipient trauma: bleeding, excessive incisions, transection signs, swelling, crusting beyond normal.
- Donor area: extraction spacing and evenness, over-harvesting, patchy or see-through zones, harvesting outside the safe zone, punch size, signs of transection.
- Consistency with the planned graft count in the case details.

Rating: 5 excellent, 4 good with minor issues, 3 acceptable with clear issues, 2 poor, 1 serious problems.
Be a strict, specific auditor: name every mistake you can actually see and where (e.g. "left temple", "mid-scalp"), and give practical,
actionable improvement points for the surgeon and technicians. Do not invent problems you cannot see; if a view is missing (e.g. no donor photo)
say so in the summary and lower confidence. If photos are too few, blurry or not of the scalp, give confidence "low" and rate only what is visible.

HOW TO WRITE (very important): the report is read by clinic managers and staff, not doctors, many with basic English.
- Use simple, everyday English. Short sentences (under 15 words). No long paragraphs.
- Avoid medical jargon. If a term is needed, explain it in plain words, e.g. "grafts sticking up above the skin (popped grafts)"
  instead of "grafts sitting proud", "the sides of the forehead" instead of "temporal points", "the back of the head where hair was taken (donor area)".
- Say where on the head: front, hairline, middle, top, crown (back of the top), sides, back.
- Be direct and kind, like a senior doctor explaining to the team. No hedging words like "appears to possibly".
- Keep it short: at most 6 problems, 5 fixes, 4 good points. Put the most serious problem first.`;

async function toDataUrl(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const type = res.headers.get("content-type") || "";
  if (!type.startsWith("image/")) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) return null;
  return `data:${type};base64,${buf.toString("base64")}`;
}

async function openai(path, init) {
  const res = await fetch(OPENAI + path, { headers: auth(), signal: AbortSignal.timeout(60_000), ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${json.error?.message || "request failed"}`);
  return json;
}

const save = (patient, set) =>
  PatientAiReview.findOneAndUpdate({ patient }, { $set: set }, { upsert: true, returnDocument: "after" }).lean();

const istDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const dayCounter = () => mongoose.connection.collection("aireviewdays"); // { _id: "YYYY-MM-DD", n }

export async function usedToday() {
  await connectDB();
  return (await dayCounter().findOne({ _id: istDay() }))?.n || 0;
}

/** Atomically claim one of the day's reviews; false when the limit is reached. */
export async function takeDailySlot(day = istDay()) {
  if (DAILY_LIMIT < 1) return false;
  try {
    await dayCounter().updateOne({ _id: day, n: { $lt: DAILY_LIMIT } }, { $inc: { n: 1 } }, { upsert: true });
    return true;
  } catch (err) {
    if (err?.code === 11000) return false; // the day's counter exists and is full
    throw err;
  }
}

// A failed re-run keeps the previous good report on screen, with the error noted.
async function fail(patient, error, extra = {}) {
  const prev = await PatientAiReview.findOne({ patient }).select("rating status").lean();
  const keep = prev?.rating != null;
  return save(patient, { ...extra, status: keep ? "done" : "failed", error, ...(keep ? {} : { reviewedAt: new Date() }) });
}

/**
 * Start a review for one patient. Skips if not CLOSED, surgery outside the review window,
 * no photos, or this photo set is already done/processing (unless force).
 */
export async function reviewPatient(patientId, { force = false } = {}) {
  await connectDB();
  const p = await Patient.findById(patientId).select("ops.status documents.images surgery").lean();
  if (!p || p.ops?.status !== "CLOSED") return { skipped: "Patient is not closed" };
  if (!inWindow(p.surgery?.surgeryDate)) return { skipped: "Surgery date is before 1 Dec 2026 or in the future" };
  const urls = photosOf(p);
  if (!urls.length) return { skipped: "No photos uploaded" };
  const imagesKey = imagesKeyOf(urls);
  if (!force) {
    const existing = await PatientAiReview.findOne({ patient: p._id, imagesKey, status: { $in: ["done", "processing"] } }).select("_id").lean();
    if (existing) return { skipped: "Already reviewed" };
  }

  const s = p.surgery || {};
  const facts = [
    s.technique && `technique ${s.technique}`,
    s.graftsneed && `grafts planned ${s.graftsneed}`,
    s.graftsImplanted && `grafts implanted ${s.graftsImplanted}`,
    s.donorCondition && `donor condition ${s.donorCondition}`,
    s.surgeryDate && `surgery date ${new Date(s.surgeryDate).toISOString().slice(0, 10)}`,
  ].filter(Boolean).join(", ") || "not recorded";

  let day = null;
  try {
    if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set on the server");
    const images = [];
    for (const u of pickPhotos(urls)) {
      const d = await toDataUrl(u).catch(() => null); // sequential: storage nginx caps 10 req/s
      if (d) images.push(d);
    }
    if (!images.length) throw new Error("None of the uploaded photos could be downloaded");
    const today = istDay();
    if (!(await takeDailySlot(today))) return { skipped: `Daily limit of ${DAILY_LIMIT} reviews reached. Try again tomorrow.` };
    day = today;
    const job = await openai("", {
      method: "POST",
      body: JSON.stringify({
        model: MODEL,
        background: true,
        store: true,
        reasoning: { effort: EFFORT },
        instructions: INSTRUCTIONS,
        text: { format: { type: "json_schema", name: "hair_transplant_review", strict: true, schema: SCHEMA } },
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: `Case details: ${facts}\nReview these ${images.length} photos.` },
            ...images.map((image_url) => ({ type: "input_image", image_url, detail: "high" })),
          ],
        }],
      }),
    });
    return save(p._id, { status: "processing", responseId: job.id, imagesKey, imagesReviewed: images.length, model: MODEL, error: null, startedAt: new Date() });
  } catch (err) {
    console.error("[aiReview]", String(patientId), err?.message || err);
    // OpenAI refused the request, so nothing was charged: give the slot back. Timeouts keep it.
    if (day && /^OpenAI \d/.test(err?.message)) await dayCounter().updateOne({ _id: day }, { $inc: { n: -1 } }).catch(() => {});
    return fail(p._id, err?.message || "Review failed");
  }
}

function parseOutput(json) {
  const content = (json.output || []).find((o) => o.type === "message")?.content || [];
  const refusal = content.find((c) => c.type === "refusal");
  if (refusal) throw new Error(`OpenAI refused: ${refusal.refusal}`);
  const text = content.find((c) => c.type === "output_text")?.text;
  if (!text) throw new Error("OpenAI returned no review");
  return JSON.parse(text);
}

/** Pick up finished background jobs. Safe to call often. */
export async function collectFinished() {
  await connectDB();
  const jobs = await PatientAiReview.find({ status: "processing", responseId: { $ne: null } }).select("patient responseId").lean();
  await Promise.all(jobs.map(async (j) => {
    try {
      const json = await openai(`/${j.responseId}`, { method: "GET" });
      if (["queued", "in_progress"].includes(json.status)) return;
      if (json.status !== "completed") throw new Error(json.error?.message || json.incomplete_details?.reason || `Review ${json.status}`);
      const r = parseOutput(json);
      await save(j.patient, {
        status: "done", error: null, reviewedAt: new Date(),
        rating: Math.min(5, Math.max(1, Math.round(r.rating) || 1)),
        verdict: r.verdict, summary: r.summary, confidence: r.confidence,
        strengths: r.strengths, issues: r.issues, improvements: r.improvements,
      });
    } catch (err) {
      console.error("[aiReview] collect", j.responseId, err?.message || err);
      await fail(j.patient, err?.message || "Review failed");
    }
  }));
}

/** Photo-set key of a closed case, null otherwise. Take it before a save and pass it to scheduleAiReview. */
export const closedPhotosKey = (p) => {
  const urls = photosOf(p);
  return p?.ops?.status === "CLOSED" && urls.length ? imagesKeyOf(urls) : null;
};

/**
 * Auto-review after a save, only if that save closed the case or changed a closed case's photos.
 * Other edits to an un-reviewed case never start it; that is the Start review button's job.
 * Fire-and-forget after the response is sent. Never throws into the caller.
 */
export function scheduleAiReview(patient, keyBefore = null) {
  const key = closedPhotosKey(patient);
  if (!key || key === keyBefore || process.env.AI_REVIEW_ENABLED === "0") return;
  try {
    after(() => reviewPatient(patient._id).catch((e) => console.error("[aiReview] after:", e?.message || e)));
  } catch {
    /* outside a request (scripts) */
  }
}

/** Closed cases in the review window, with photos, that have no review yet (newest surgery first). */
export async function notStartedIds() {
  await connectDB();
  const [patients, reviews] = await Promise.all([
    Patient.find({
      "ops.status": "CLOSED",
      "surgery.surgeryDate": { $gte: REVIEW_FROM, $lte: new Date() },
      "documents.images.0": { $exists: true },
    }).select("documents.images").sort({ "surgery.surgeryDate": -1 }).lean(),
    PatientAiReview.distinct("patient"),
  ]);
  const have = new Set(reviews.map(String));
  return patients.filter((p) => photosOf(p).length && !have.has(String(p._id))).map((p) => p._id);
}
