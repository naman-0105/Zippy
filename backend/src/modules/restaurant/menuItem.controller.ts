import mongoose from "mongoose";
import Restaurant from "./restaurant.model.js";
import MenuItems from "./menuItem.model.js";
import TryCatch from "../../shared/middlewares/tryCatch.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import {
  deleteCloudinaryImageByUrl,
  uploadFileToCloudinary,
} from "../../shared/services/upload.service.js";

export const addMenuItem = TryCatch(async (req: AuthenticatedRequest, res) => {
  if (!req.user) {
    return res.status(401).json({
      message: "Please login",
    });
  }

  const restaurant = await Restaurant.findOne({ ownerId: req.user._id });

  if (!restaurant) {
    return res.status(404).json({
      message: "NO Restaurant found",
    });
  }

  const { name, description, price } = req.body;

  if (!name || !price) {
    return res.status(400).json({
      message: "Name and price are required",
    });
  }

  const file = req.file;

  if (!file) {
    return res.status(400).json({
      message: "Please give image",
    });
  }

  const imageUrl = await uploadFileToCloudinary(file);

  const item = await MenuItems.create({
    name,
    description,
    price,
    restaurantId: restaurant._id,
    image: imageUrl,
  });

  res.json({
    message: "Item Added Successfully",
    item,
  });
});

export const getAllItems = TryCatch(async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  if (!id) {
    return res.status(400).json({
      message: "Id is required",
    });
  }
  const items = await MenuItems.find({ restaurantId: id });
  res.json(items);
});

export const deleteMenuItem = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Please login",
      });
    }

    const { itemId } = req.params;
    if (!itemId) {
      return res.status(400).json({
        message: "Id is required",
      });
    }

    const item = await MenuItems.findById(itemId);

    if (!item) {
      return res.status(404).json({
        message: "No item found",
      });
    }

    const restaraunt = await Restaurant.findOne({
      _id: item.restaurantId,
      ownerId: req.user._id,
    });

    if (!restaraunt) {
      return res.status(404).json({
        message: "NO Restaurant found",
      });
    }

    await item.deleteOne();

    res.json({
      message: "Menu item deleted successfully",
    });
  }
);

export const updateMenuItem = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Please login",
      });
    }

    const { itemId } = req.params;
    if (
      !itemId ||
      typeof itemId !== "string" ||
      !mongoose.Types.ObjectId.isValid(itemId)
    ) {
      return res.status(400).json({
        message: "Valid item id is required",
      });
    }

    const item = await MenuItems.findById(itemId);
    if (!item) {
      return res.status(404).json({
        message: "No item found",
      });
    }

    const restaurant = await Restaurant.findOne({
      _id: item.restaurantId,
      ownerId: req.user._id,
    });

    if (!restaurant) {
      return res.status(403).json({
        message: "You are not authorized to edit this menu item",
      });
    }

    const { name, description, price, isAvailable } = req.body;

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          message: "Item name cannot be empty",
        });
      }
      item.name = name.trim();
    }

    if (description !== undefined) {
      item.description = typeof description === "string" ? description.trim() : "";
    }

    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        return res.status(400).json({
          message: "Price must be a valid positive number",
        });
      }
      item.price = parsedPrice;
    }

    if (isAvailable !== undefined) {
      if (typeof isAvailable === "boolean") {
        item.isAvailable = isAvailable;
      } else if (isAvailable === "true" || isAvailable === "false") {
        item.isAvailable = isAvailable === "true";
      } else {
        return res.status(400).json({
          message: "isAvailable must be a boolean",
        });
      }
    }

    const previousImageUrl = item.image;
    let uploadedNewImageUrl: string | null = null;

    if (req.file) {
      uploadedNewImageUrl = await uploadFileToCloudinary(req.file);
      item.image = uploadedNewImageUrl;
    }

    try {
      await item.save();
    } catch (err) {
      if (uploadedNewImageUrl) {
        await deleteCloudinaryImageByUrl(uploadedNewImageUrl);
      }
      throw err;
    }

    // Only delete the old Cloudinary image after the DB update succeeds.
    if (uploadedNewImageUrl && previousImageUrl && previousImageUrl !== uploadedNewImageUrl) {
      await deleteCloudinaryImageByUrl(previousImageUrl);
    }

    return res.json({
      message: "Menu item updated successfully",
      item,
    });
  }
);

export const toggleMenuItemAvailability = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Please login",
      });
    }

    const { itemId } = req.params;
    if (!itemId) {
      return res.status(400).json({
        message: "Id is required",
      });
    }

    const item = await MenuItems.findById(itemId);

    if (!item) {
      return res.status(404).json({
        message: "No item found",
      });
    }

    const restaraunt = await Restaurant.findOne({
      _id: item.restaurantId,
      ownerId: req.user._id,
    });

    if (!restaraunt) {
      return res.status(404).json({
        message: "NO Restaurant found",
      });
    }

    item.isAvailable = !item.isAvailable;
    await item.save();

    res.json({
      message: `Item Marked as ${
        item.isAvailable ? "available" : "unavailable"
      }`,
      item,
    });
  }
);
