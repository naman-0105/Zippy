import http from "http";
import mongoose from "mongoose";
import app from "./app.js";
import { env } from "./config/env.js";
import connectDB from "./config/db.js";
import { getIO, initSocket } from "./realtime/socket.js";
import { isOwnerOfRestaurant } from "./modules/restaurant/restaurant.service.js";
import { findRiderByUserId } from "./modules/rider/rider.service.js";
import {
  getOrderCustomerIfAssignedToRider,
  registerOrderReadyHandler,
} from "./modules/order/order.service.js";
import {
  closeRiderMatching,
  enqueueRiderMatching,
  startRiderMatchingWorker,
} from "./workers/riderMatching.worker.js";

const server = http.createServer(app);

initSocket(server, {
  verifyRestaurantOwner: isOwnerOfRestaurant,
  getOrderCustomerForAssignedRider: async (orderId, riderUserId) => {
    const rider = await findRiderByUserId(riderUserId);
    if (!rider) {
      return null;
    }
    return getOrderCustomerIfAssignedToRider(orderId, rider._id.toString());
  },
});

registerOrderReadyHandler(enqueueRiderMatching);

let shuttingDown = false;

const shutdown = async (signal: string): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nReceived ${signal}; shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    try {
      await getIO().close();
    } catch {
      // Socket.IO may not be initialized
    }

    await closeRiderMatching();

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    console.log("Shutdown complete");
    process.exit(0);
  } catch (error) {
    console.error("Error during shutdown:", error);
    process.exit(1);
  }
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

const startServer = async (): Promise<void> => {
  if (env.mongoUri) {
    try {
      await connectDB();
    } catch (error) {
      console.error("Failed to connect to MongoDB:", error);
      process.exit(1);
    }
  } else {
    console.warn("MONGO_URI is not set; starting without database connection");
  }

  if (env.redisUrl) {
    startRiderMatchingWorker();
  } else {
    console.warn("REDIS_URL is not set; rider-matching worker not started");
  }

  server.listen(env.port, () => {
    console.log(`Zippy backend running on port ${env.port}`);
  });
};

startServer();
