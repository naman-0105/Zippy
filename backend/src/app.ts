import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { isDBConnected } from "./config/db.js";
import authRoutes from "./modules/auth/auth.routes.js";
import restaurantRoutes from "./modules/restaurant/restaurant.routes.js";
import itemRoutes from "./modules/restaurant/menuItem.routes.js";
import cartRoutes from "./modules/restaurant/cart.routes.js";
import addressRoutes from "./modules/restaurant/address.routes.js";
import orderRoutes from "./modules/order/order.routes.js";
import paymentRoutes from "./modules/payment/payment.routes.js";
import riderRoutes from "./modules/rider/rider.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import { razorpayWebhook } from "./modules/payment/payment.controller.js";

const app = express();

app.use(
  cors({
    origin: env.frontendUrl,
    credentials: true,
  })
);
app.use(cookieParser());

app.post(
  "/api/payment/webhook",
  express.raw({ type: "application/json" }),
  razorpayWebhook
);

app.use(express.json({ limit: "10mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    dbConnected: isDBConnected(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/restaurant", restaurantRoutes);
app.use("/api/item", itemRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/address", addressRoutes);
app.use("/api/order", orderRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/rider", riderRoutes);
app.use("/api/v1", adminRoutes);

export default app;
