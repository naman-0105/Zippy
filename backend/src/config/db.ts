import mongoose from "mongoose";
import { env } from "./env.js";

const connectDB = async (): Promise<void> => {
  if (!env.mongoUri) {
    throw new Error("MONGO_URI environment variable is required");
  }

  await mongoose.connect(env.mongoUri, {
    dbName: env.dbName,
  });

  console.log(`Connected to MongoDB (db: ${env.dbName})`);
};

export const isDBConnected = (): boolean => mongoose.connection.readyState === 1;

export default connectDB;
