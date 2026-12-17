// The real outside calls of the WhatsApp owner assistant (see whatsappAgent.js).
import OwnerAiInbound from "@/models/OwnerAiInbound";
import OwnerAiLog from "@/models/OwnerAiLog";
import { ask, booksOf, resetChat, setBooks } from "@/lib/owner/ai/ask";
import { buildAiFile } from "@/lib/owner/ai/files";
import { aiEnabled } from "@/lib/owner/ai/limits";
import { rateLimit } from "@/lib/rateLimit";
import { downloadMedia, markReadTyping, sendDocument, sendWhatsAppText } from "@/lib/whatsapp";

// The engine's share of the route's 120 s: a voice note is transcribed before, files are sent after.
const WHATSAPP_ENGINE_MS = 75_000;
const actor = (phone) => ({ name: "Owner (WhatsApp)", phone });

async function transcribe(message) {
  const media = await downloadMedia(message.audio?.id);
  if (!media) return null;
  const form = new FormData();
  form.append("model", process.env.OWNER_AI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe"); // no language: Hindi and English both work
  form.append("file", new Blob([media.buffer], { type: media.mimeType }), `voice.${media.mimeType.includes("mpeg") ? "mp3" : "ogg"}`);
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  const json = await res?.json().catch(() => null);
  if (!res?.ok) {
    console.error("[owner-wa] transcription failed", res?.status, json?.error?.message);
    return null;
  }
  return String(json?.text || "").trim() || null;
}

export function whatsappDeps() {
  return {
    enabled: aiEnabled,
    voiceOn: () => process.env.OWNER_AI_VOICE === "true",
    inbound: {
      create: (doc) => OwnerAiInbound.create(doc),
      update: (waMessageId, set) => OwnerAiInbound.updateOne({ waMessageId }, { $set: set }),
    },
    rateLimit,
    markReadTyping,
    sendText: sendWhatsAppText,
    sendFile: async (to, file) => {
      const built = await buildAiFile(file.fileId, { entity: "ALL", actor: actor(to) }); // the file keeps the books it was made in
      const sent = await sendDocument(to, { buffer: built.buffer, fileName: built.fileName, mimeType: built.contentType.split(";")[0], caption: `${built.rowCount.toLocaleString("en-IN")} rows` });
      if (!sent) throw new Error("WhatsApp document send failed");
    },
    transcribe,
    ask: ({ question, userKey, phone }) => ask({ question, channel: "whatsapp", userKey, ctx: { entity: "ALL", actor: actor(phone) }, totalMs: WHATSAPP_ENGINE_MS }),
    setBooks, booksOf, resetChat,
    logError: (doc) => OwnerAiLog.create({ channel: "whatsapp", ...doc }),
  };
}
