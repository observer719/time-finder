// Run on the server by hand: node dist/admin-grant.js <account-id>
import { configFromEnv } from "./config";
import { openDb } from "./db/client";
import { grantAdmin } from "./services/admin-grant";

const id = process.argv[2];
if (!id) { console.error("Usage: node dist/admin-grant.js <account-id>"); process.exit(1); }
const db = openDb(configFromEnv().dbPath);
const done = grantAdmin(db, id);
db.$client.close();
if (!done) { console.error("There's no account with that id. Nothing changed."); process.exit(1); }
console.log(`${new Date().toISOString()} ${id} is now an organiser account and won't be deleted for being idle`);
