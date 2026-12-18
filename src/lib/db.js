import mongoose from "mongoose";
import { loadLegacySettlements } from "./legacySettlements.js";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Please add your Mongo URI to .env.local");
}

let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

// La Dolce cutover: legacy settlement ids must be loaded before any entity filter is built.
async function withLegacyIds(conn) {
  try {
    await loadLegacySettlements(conn.connection.db);
  } catch (e) {
    console.error("legacy settlement ids:", e);
  }
  return conn;
}

async function dbConnect() {
  if (cached.conn) {
    return withLegacyIds(cached.conn);
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI, {
      // 20 (was 10): one owner Home half runs ~50 queries at once and queued behind 10 connections.
      // Opened on demand only; Atlas allows ~500 on this tier (24 in use when checked, 18 Dec 2026).
      maxPoolSize: 20,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      bufferCommands: false,
    }).then((mongoose) => {
      return mongoose;
    });
  }

  cached.conn = await cached.promise;
  return withLegacyIds(cached.conn);
}

export default dbConnect;
