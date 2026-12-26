import express from "express";
import { isAuth, isSeller } from "../../shared/middlewares/isAuth.js";
import uploadFile from "../../shared/middlewares/multer.js";
import {
  addMenuItem,
  deleteMenuItem,
  getAllItems,
  toggleMenuItemAvailability,
  updateMenuItem,
} from "./menuItem.controller.js";

const router = express.Router();

router.post("/new", isAuth, isSeller, uploadFile, addMenuItem);
router.get("/all/:id", isAuth, getAllItems);
router.patch("/:itemId", isAuth, isSeller, uploadFile, updateMenuItem);
router.delete("/:itemId", isAuth, isSeller, deleteMenuItem);
router.put("/status/:itemId", isAuth, isSeller, toggleMenuItemAvailability);

export default router;
