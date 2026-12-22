import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

let configured = false;

export const getCloudinary = () => {
  if (!configured) {
    if (!env.cloudName || !env.cloudApiKey || !env.cloudSecretKey) {
      throw new Error("Missing Cloudinary environment variables");
    }

    cloudinary.config({
      cloud_name: env.cloudName,
      api_key: env.cloudApiKey,
      api_secret: env.cloudSecretKey,
    });
    configured = true;
  }

  return cloudinary;
};
