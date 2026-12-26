import dotenv from "dotenv";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";
const defaultFrontendOrigin =
  nodeEnv === "production"
    ? "https://zippy.namangoyal.dev"
    : "http://localhost:5173";

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProduction: nodeEnv === "production",
  frontendUrl: process.env.FRONTEND_URL || defaultFrontendOrigin,
  cookieDomain: process.env.COOKIE_DOMAIN || "",

  mongoUri: process.env.MONGO_URI || "",
  dbName: process.env.DB_NAME || "Zippy",

  redisUrl: (process.env.REDIS_URL || "").trim(),

  jwtSecret: process.env.JWT_SEC || "",
  jwtRefreshSecret: process.env.JWT_REFRESH_SEC || "",

  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",

  cloudName: process.env.CLOUD_NAME || "",
  cloudApiKey: process.env.CLOUD_API_KEY || "",
  cloudSecretKey: process.env.CLOUD_SECRET_KEY || "",

  razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  razorpayWebhookSecret:
    process.env.RAZORPAY_WEBHOOK_SECRET ||
    process.env.RAZORPAY_KEY_SECRET ||
    "",

  googleRoutesApiKey:
    (
      process.env.GOOGLE_ROUTES_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      ""
    ).trim(),
  googleRoutesTravelMode: (
    process.env.GOOGLE_ROUTES_TRAVEL_MODE || "DRIVE"
  )
    .trim()
    .toUpperCase(),
} as const;
