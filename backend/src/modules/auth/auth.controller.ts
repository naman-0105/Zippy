import crypto from "crypto";
import axios from "axios";
import { Response } from "express";
import jwt from "jsonwebtoken";
import User from "./auth.model.js";
import RefreshToken from "./refreshToken.model.js";
import Restaurant from "../restaurant/restaurant.model.js";
import TryCatch from "../../shared/middlewares/tryCatch.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import { createOAuth2Client } from "../../config/googleOAuth.js";
import { env } from "../../config/env.js";
import {
  getAccessCookieOptions,
  getClearAccessCookieOptions,
  getClearRefreshCookieOptions,
  getRefreshCookieOptions,
  REFRESH_TOKEN_MAX_AGE_MS,
} from "../../shared/utils/cookies.js";

const hashToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");

const signAccessToken = (user: {
  _id: unknown;
  role: string | null;
  restaurantId?: unknown;
}) => {
  const payloadUser: { _id: unknown; role: string | null; restaurantId?: unknown } = {
    _id: user._id,
    role: user.role,
  };
  if (user.restaurantId) {
    payloadUser.restaurantId = user.restaurantId;
  }

  return jwt.sign({ user: payloadUser }, env.jwtSecret, {
    expiresIn: "15m",
  });
};

const signRefreshToken = (userId: string, familyId: string) =>
  jwt.sign(
    { sub: userId, familyId, jti: crypto.randomUUID() },
    env.jwtRefreshSecret,
    { expiresIn: "7d" }
  );

const clearAuthCookies = (res: Response) => {
  res.clearCookie("accessToken", getClearAccessCookieOptions());
  res.clearCookie("refreshToken", getClearRefreshCookieOptions());
};

const issueAuthTokens = async (
  res: Response,
  user: { _id: unknown; role: string | null; restaurantId?: unknown },
  existingFamilyId?: string
): Promise<{ tokenHash: string }> => {
  if (!env.jwtSecret || !env.jwtRefreshSecret) {
    throw new Error("JWT secrets are not configured");
  }

  const userId = String(user._id);
  const familyId = existingFamilyId || crypto.randomUUID();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(userId, familyId);
  const tokenHash = hashToken(refreshToken);

  await RefreshToken.create({
    userId,
    tokenHash,
    familyId,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_MAX_AGE_MS),
  });

  res.cookie("accessToken", accessToken, getAccessCookieOptions());
  res.cookie("refreshToken", refreshToken, getRefreshCookieOptions());

  return { tokenHash };
};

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

  await issueAuthTokens(res, user);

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

  await issueAuthTokens(res, user);

  res.status(200).json({
    message: "Demo login successful",
    user,
  });
});

export const refreshAccessToken = TryCatch(async (req, res) => {
  const rawToken = req.cookies?.refreshToken;

  if (!rawToken) {
    return res.status(401).json({ message: "Refresh token required" });
  }

  if (!env.jwtSecret || !env.jwtRefreshSecret) {
    return res.status(500).json({ message: "Server configuration error" });
  }

  try {
    jwt.verify(rawToken, env.jwtRefreshSecret);
  } catch {
    clearAuthCookies(res);
    return res.status(401).json({ message: "Invalid or expired refresh token" });
  }

  const tokenHash = hashToken(rawToken);
  const storedToken = await RefreshToken.findOne({ tokenHash });

  if (!storedToken) {
    clearAuthCookies(res);
    return res.status(401).json({ message: "Invalid refresh token" });
  }

  // Replaying an already-revoked token revokes the entire token family.
  if (storedToken.revokedAt) {
    await RefreshToken.updateMany(
      { familyId: storedToken.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    clearAuthCookies(res);
    return res.status(401).json({ message: "Refresh token has been revoked" });
  }

  if (storedToken.expiresAt <= new Date()) {
    await RefreshToken.updateOne(
      { _id: storedToken._id },
      { $set: { revokedAt: new Date() } }
    );
    clearAuthCookies(res);
    return res.status(401).json({ message: "Refresh token expired" });
  }

  const claimedToken = await RefreshToken.findOneAndUpdate(
    {
      _id: storedToken._id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { revokedAt: new Date() } },
    { new: true }
  );

  if (!claimedToken) {
    return res.status(401).json({ message: "Refresh token already used" });
  }

  const user = await User.findById(claimedToken.userId);
  if (!user) {
    clearAuthCookies(res);
    return res.status(401).json({ message: "User not found" });
  }

  let restaurantId: unknown;
  if (user.role === "seller") {
    const restaurant = await Restaurant.findOne({ ownerId: String(user._id) })
      .select("_id")
      .lean();
    restaurantId = restaurant?._id;
  }

  const { tokenHash: nextHash } = await issueAuthTokens(
    res,
    { _id: user._id, role: user.role, restaurantId },
    claimedToken.familyId
  );

  await RefreshToken.updateOne(
    { _id: claimedToken._id },
    { $set: { replacedByHash: nextHash } }
  );

  return res.status(200).json({
    message: "Token refreshed",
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

  res.cookie("accessToken", token, getAccessCookieOptions());

  res.json({ message: "Role updated successfully", user });
});

export const logoutUser = TryCatch(async (req, res) => {
  const rawRefreshToken = req.cookies?.refreshToken;

  if (rawRefreshToken && typeof rawRefreshToken === "string") {
    const tokenHash = hashToken(rawRefreshToken);
    await RefreshToken.updateOne(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  clearAuthCookies(res);
  res.status(200).json({
    message: "Logged out successfully",
  });
});

export const myProfile = TryCatch(async (req, res) => {
  const token = req.cookies?.accessToken;
  const hasRefreshToken = Boolean(req.cookies?.refreshToken);

  if (!token) {
    if (hasRefreshToken) {
      return res.status(401).json({ message: "Access token expired" });
    }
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
      if (hasRefreshToken) {
        return res.status(401).json({ message: "Invalid access token" });
      }
      return res.status(200).json(null);
    }

    const user = await User.findById(decodedValue.user._id);
    return res.status(200).json(user || null);
  } catch {
    if (hasRefreshToken) {
      return res.status(401).json({ message: "Access token expired" });
    }
    return res.status(200).json(null);
  }
});
