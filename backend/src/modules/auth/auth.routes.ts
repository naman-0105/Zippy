import express from "express";
import {
  addUserRole,
  demoLogin,
  loginUser,
  logoutUser,
  myProfile,
  refreshAccessToken,
} from "./auth.controller.js";
import { isAuth } from "../../shared/middlewares/isAuth.js";

const router = express.Router();

router.post("/login", loginUser);
router.post("/demo-login", demoLogin);
router.post("/refresh", refreshAccessToken);
router.post("/logout", logoutUser);
router.get("/logout", logoutUser);
router.put("/add/role", isAuth, addUserRole);
router.get("/me", myProfile);

export default router;
