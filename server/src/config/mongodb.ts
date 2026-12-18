import "dotenv/config";
import { MongoClient, type Db } from "mongodb";

let mongoClient: MongoClient | undefined;
let database: Db | undefined;

export function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error("MONGODB_URI is required.");
  }

  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    throw new Error("MONGODB_URI must use mongodb:// or mongodb+srv://.");
  }

  return uri;
}

export function createMongoClient(): MongoClient {
  mongoClient ??= new MongoClient(getMongoUri());
  return mongoClient;
}

export function getMongoDatabase(): Db {
  database ??= createMongoClient().db();
  return database;
}

export async function connectMongo(): Promise<void> {
  const client = createMongoClient();
  await client.connect();

  const users = getMongoDatabase().collection("users");
  await users.createIndex({ email: 1 }, { unique: true });
  await getMongoDatabase().collection("auth_users").createIndex({ email: 1 }, { unique: true, name: "auth_users_email_uidx" });
  const payments = getMongoDatabase().collection("payments");
  await payments.createIndex({ transactionId: 1 }, { unique: true });
  await payments.createIndex({ orderId: 1 }, {
    unique: true,
    partialFilterExpression: { status: "paid" },
  });
  await payments.createIndex({ orderId: 1 }, {
    unique: true,
    partialFilterExpression: { status: "pending" },
    name: "payments_order_pending_uidx",
  });
  await getMongoDatabase().collection("reviews").createIndex({ orderId: 1 }, { unique: true });
}

export async function closeMongo(): Promise<void> {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = undefined;
    database = undefined;
  }
}
