import { configFromEnv } from "../config";
import { openDb } from "./client";

const { dbPath } = configFromEnv();
openDb(dbPath).$client.close();
console.log(`Migrated ${dbPath}`);
