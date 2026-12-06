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
      maxPoolSize: 10,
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
