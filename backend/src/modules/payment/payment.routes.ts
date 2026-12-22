import express from "express";
import { isAuth } from "../../shared/middlewares/isAuth.js";
import {
  createRazorpayOrder,
  verifyRazorpayPayment,
} from "./payment.controller.js";

const router = express.Router();

router.post("/create", isAuth, createRazorpayOrder);
router.post("/verify", isAuth, verifyRazorpayPayment);

export default router;
