import mongoose from "mongoose";

// MongoDB Atlas free-tier clusters (M0) pause after 60 days with no activity.
// The API normally keeps the cluster active through its connection pool, but if the
// container is ever idle/restarted often this small in-process ping guarantees
// at least one database operation per interval. Runs inside the pollify-api process
// (no host cron, no extra container).

const ONE_HOUR_MS = 60 * 60 * 1000;
const DEFAULT_INTERVAL_HOURS = 7 * 24; // weekly

function getIntervalMs() {
  const hours = Number(process.env.ATLAS_KEEPALIVE_INTERVAL_HOURS);
  if (Number.isFinite(hours) && hours > 0) return hours * ONE_HOUR_MS;
  return DEFAULT_INTERVAL_HOURS * ONE_HOUR_MS;
}

export async function pingAtlas(reason = "ping") {
  if (mongoose.connection.readyState !== 1) {
    // Connection dropped (e.g. cluster was paused and resumed) — reconnect first.
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  }
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB is not connected");
  // A single tiny read counts as cluster activity.
  await db.collection("polls").findOne({}, { projection: { _id: 1 } });
  return db.databaseName;
}

export function startAtlasKeepalive({ initialDelayMs } = {}) {
  if (String(process.env.ATLAS_KEEPALIVE_DISABLED).toLowerCase() === "true") {
    console.log("[atlas-keepalive] disabled via ATLAS_KEEPALIVE_DISABLED");
    return null;
  }

  const intervalMs = getIntervalMs();

  const tick = async () => {
    try {
      const dbName = await pingAtlas("scheduled");
      console.log(`[atlas-keepalive] scheduled ping ok (db=${dbName})`);
    } catch (err) {
      console.error(`[atlas-keepalive] scheduled ping failed: ${err.message}`);
    }
  };

  // Run one ping shortly after startup (proves the wiring on every deploy/restart),
  // then on a fixed interval for as long as the process stays up.
  const startDelay = Number.isFinite(initialDelayMs) ? initialDelayMs : 60 * 1000;
  const initialTimer = setTimeout(tick, startDelay);
  if (typeof initialTimer.unref === "function") initialTimer.unref();

  const timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === "function") timer.unref();

  console.log(
    `[atlas-keepalive] enabled — pings Atlas every ${Math.round(intervalMs / ONE_HOUR_MS)}h (first ping in ${Math.round(startDelay / 1000)}s)`,
  );
  return { timer, initialTimer, intervalMs };
}
