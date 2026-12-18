import { createMongoClient } from "../dist/config/mongodb.js";

const client = createMongoClient();
await client.close();
console.log("MongoDB URI configuration is valid; no database connection was opened.");
