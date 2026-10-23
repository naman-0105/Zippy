import express from "express";
import { isAuth, isSeller } from "../middlewares/isAuth.js";
import {
  assignRiderToOrder,
  createOrder,
  fetchOrderForPayment,
  fetchRestaurantOrders,
  fetchSingleOrder,
  getCurrentOrderForRider,
  getMyOrders,
  updateOrderStatus,
  updateOrderStatusRider,
  verifyDeliveryOtp,
  getOrderInternalStatus,
  markOrderDelayed,
  internalPaymentSuccess,
  storeRazorpayOrderId,
} from "../controllers/order.js";

const router = express.Router();

router.get("/myorder", isAuth, getMyOrders);
router.post("/internal/payment-success", internalPaymentSuccess);
router.put("/internal/razorpay-order/:orderId", storeRazorpayOrderId);
router.get("/internal/status/:orderId", getOrderInternalStatus);
router.put("/internal/delayed/:orderId", markOrderDelayed);
router.get("/:id", isAuth, fetchSingleOrder);
router.post("/new", isAuth, createOrder);
router.get("/payment/:id", fetchOrderForPayment);
router.get(
  "/restaurant/:restaurantId",
  isAuth,
  isSeller,
  fetchRestaurantOrders
);
router.put("/:orderId", isAuth, isSeller, updateOrderStatus);
router.put("/assign/rider", assignRiderToOrder);
router.get("/current/rider", getCurrentOrderForRider);
router.put("/update/status/rider", updateOrderStatusRider);
router.post("/verify-delivery", verifyDeliveryOtp);

export default router;
