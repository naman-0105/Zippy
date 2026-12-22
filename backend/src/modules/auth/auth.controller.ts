import axios from "axios";
import jwt from "jsonwebtoken";
import User from "./auth.model.js";
import TryCatch from "../../shared/middlewares/tryCatch.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import { createOAuth2Client } from "../../config/googleOAuth.js";
import { env } from "../../config/env.js";
import { getCookieOptions } from "../../shared/utils/cookies.js";

const signAccessToken = (user: { _id: unknown; role: string | null }) =>
  jwt.sign({ user: { _id: user._id, role: user.role } }, env.jwtSecret, {
    expiresIn: "15d",
  });

export const loginUser = TryCatch(async (req, res) => {
  const { code } = req.body;

  if (!code) {
    return res.status(400).json({
      message: "Authorization code is required",
    });
  }

  const oauth2client = createOAuth2Client();
  const googleRes = await oauth2client.getToken(code);

  const userRes = await axios.get(
    `https://www.googleapis.com/oauth2/v1/userinfo?alt=json&access_token=${googleRes.tokens.access_token}`
  );

  const { email, name, picture } = userRes.data;

  let user = await User.findOne({ email });

  if (!user) {
    user = await User.create({
      name,
      email,
      image: picture || "https://cdn-icons-png.flaticon.com/512/149/149071.png",
    });
  }

  const token = signAccessToken(user);

  res.cookie("accessToken", token, getCookieOptions());

  res.status(200).json({
    message: "Log in successful",
    user,
  });
});

export const demoLogin = TryCatch(async (req, res) => {
  const { role = "customer" } = req.body || {};
  const email =
    role === "seller"
      ? "seller@zippy.demo"
      : role === "rider"
      ? "rider@zippy.demo"
      : "customer@zippy.demo";

  const name =
    role === "seller"
      ? "Zippy Demo Seller"
      : role === "rider"
      ? "Zippy Demo Rider"
      : "Demo Customer";

  let user = await User.findOne({ email });

  if (!user) {
    user = await User.create({
      name,
      email,
      image: "https://cdn-icons-png.flaticon.com/512/149/149071.png",
      role,
    });
  } else if (!user.role || (role && user.role !== role)) {
    user.role = role;
    await user.save();
  }

  const token = signAccessToken(user);

  res.cookie("accessToken", token, getCookieOptions());

  res.status(200).json({
    message: "Demo login successful",
    user,
  });
});

const allowedRoles = ["customer", "rider", "seller"] as const;
type Role = (typeof allowedRoles)[number];

export const addUserRole = TryCatch(async (req: AuthenticatedRequest, res) => {
  if (!req.user?._id) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  const { role } = req.body as { role: Role };

  if (!allowedRoles.includes(role)) {
    return res.status(400).json({
      message: "Invalid role",
    });
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { role },
    { new: true }
  );

  if (!user) {
    return res.status(404).json({
      message: "User not found",
    });
  }

  const token = signAccessToken(user);

  res.cookie("accessToken", token, getCookieOptions());

  res.json({ message: "Role updated successfully", user });
});

export const logoutUser = TryCatch(async (_req, res) => {
  res.clearCookie("accessToken", getCookieOptions());
  res.status(200).json({
    message: "Logged out successfully",
  });
});

export const myProfile = TryCatch(async (req, res) => {
  const token = req.cookies?.accessToken;

  if (!token) {
    return res.status(200).json(null);
  }

  if (!env.jwtSecret) {
    return res.status(500).json({
      message: "Server configuration error",
    });
  }

  try {
    const decodedValue = jwt.verify(token, env.jwtSecret) as jwt.JwtPayload;

    if (!decodedValue || !decodedValue.user) {
      return res.status(200).json(null);
    }

    const user = await User.findById(decodedValue.user._id);
    return res.status(200).json(user || null);
  } catch {
    return res.status(200).json(null);
  }
});
