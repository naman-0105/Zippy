import { getCloudinary } from "../../config/cloudinary.js";
import getBuffer from "../utils/datauri.js";

export const uploadFileToCloudinary = async (
  file: Express.Multer.File
): Promise<string> => {
  const fileBuffer = getBuffer(file);

  if (!fileBuffer?.content) {
    throw new Error("Failed to generate image buffer");
  }

  const cloudinary = getCloudinary();
  const result = await cloudinary.uploader.upload(fileBuffer.content);
  return result.secure_url;
};

const extractCloudinaryPublicId = (imageUrl: string): string | null => {
  if (!imageUrl || !imageUrl.includes("res.cloudinary.com")) {
    return null;
  }

  const match = imageUrl.match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[^./?]+)?(?:\?.*)?$/);
  return match?.[1] || null;
};

export const deleteCloudinaryImageByUrl = async (
  imageUrl?: string | null
): Promise<void> => {
  if (!imageUrl) return;
  const publicId = extractCloudinaryPublicId(imageUrl);
  if (!publicId) return;

  try {
    const cloudinary = getCloudinary();
    await cloudinary.uploader.destroy(publicId);
  } catch (err: any) {
    console.warn("Failed to clean up Cloudinary image:", err?.message || err);
  }
};
