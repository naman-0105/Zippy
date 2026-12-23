import express from "express";
import { isAuth } from "../../shared/middlewares/isAuth.js";
import uploadFile from "../../shared/middlewares/multer.js";
import {
  acceptOrder,
  addRiderProfile,
  fetchMyCurrentOrder,
  fetchMyProfile,
  rejectOrder,
  toggleRiderAvailablity,
  updateOrderStatus,
  updateRiderLocation,
  verifyDeliveryOtp,
} from "./rider.controller.js";

const router = express.Router();

router.post("/new", isAuth, uploadFile, addRiderProfile);
router.get("/myprofile", isAuth, fetchMyProfile);
router.patch("/toggle", isAuth, toggleRiderAvailablity);
router.patch("/location", isAuth, updateRiderLocation);

router.post("/accept/:orderId", isAuth, acceptOrder);
router.post("/reject/:orderId", isAuth, rejectOrder);
router.get("/order/current", isAuth, fetchMyCurrentOrder);
router.put("/order/update/:orderId", isAuth, updateOrderStatus);
router.post("/order/verify-delivery/:orderId", isAuth, verifyDeliveryOtp);
router.post("/orders/:orderId/verify-delivery", isAuth, verifyDeliveryOtp);

export default router;
