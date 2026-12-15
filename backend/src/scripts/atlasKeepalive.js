// One-shot Atlas keep-alive ping (manual run / docker exec).
//   docker exec pollify-api node src/scripts/atlasKeepalive.js
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({ path: path.join(__dirname, "../../.env") });

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("[atlas-keepalive] MONGODB_URI is not set");
  process.exit(1);
}

try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;
  await db.collection("polls").findOne({}, { projection: { _id: 1 } });
  console.log(`[atlas-keepalive] ping ok (db=${db.databaseName})`);
  await mongoose.disconnect();
  process.exit(0);
} catch (err) {
  console.error(`[atlas-keepalive] ping failed: ${err.message}`);
  process.exit(1);
}
