import express from "express";
import { isAuth } from "../../shared/middlewares/isAuth.js";
import {
  addAddress,
  deleteAddress,
  getMyAddresses,
  updateAddress,
} from "./address.controller.js";

const router = express.Router();

router.post("/new", isAuth, addAddress);
router.put("/:id", isAuth, updateAddress);
router.delete("/:id", isAuth, deleteAddress);
router.get("/all", isAuth, getMyAddresses);

export default router;
