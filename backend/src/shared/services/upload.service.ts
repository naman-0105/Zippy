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
