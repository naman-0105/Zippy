import axios from "axios";
import { useEffect, useState } from "react";
import { restaurantService } from "../main";
import toast from "react-hot-toast";
import { BiUpload } from "react-icons/bi";
import type { IMenuItem } from "../types";

interface AddMenuItemProps {
  onItemAdded?: () => void;
  editingItem?: IMenuItem | null;
  onItemUpdated?: (item: IMenuItem) => void;
  onCancel?: () => void;
}

const AddMenuItem = ({
  onItemAdded,
  editingItem = null,
  onItemUpdated,
  onCancel,
}: AddMenuItemProps) => {
  const isEdit = Boolean(editingItem);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (editingItem) {
      setName(editingItem.name || "");
      setDescription(editingItem.description || "");
      setPrice(String(editingItem.price ?? ""));
      setIsAvailable(Boolean(editingItem.isAvailable));
      setImage(null);
      setPreviewUrl(editingItem.image || null);
    } else {
      setName("");
      setDescription("");
      setPrice("");
      setIsAvailable(true);
      setImage(null);
      setPreviewUrl(null);
    }
  }, [editingItem]);

  useEffect(() => {
    if (!image) return;
    const objectUrl = URL.createObjectURL(image);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [image]);

  const resetForm = () => {
    setName("");
    setDescription("");
    setPrice("");
    setIsAvailable(true);
    setImage(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const trimmedName = name.trim();
    const parsedPrice = Number(price);

    if (!trimmedName) {
      toast.error("Dish name is required");
      return;
    }

    if (!price || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      toast.error("Price must be a valid positive number");
      return;
    }

    if (!isEdit && !image) {
      toast.error("Name, price and image are required");
      return;
    }

    const formData = new FormData();
    formData.append("name", trimmedName);
    formData.append("description", description.trim());
    formData.append("price", String(parsedPrice));
    if (isEdit) {
      formData.append("isAvailable", String(isAvailable));
    }
    if (image) {
      formData.append("file", image);
    }

    try {
      setLoading(true);

      if (isEdit && editingItem) {
        const { data } = await axios.patch(
          `${restaurantService}/api/item/${editingItem._id}`,
          formData
        );
        toast.success(data?.message || "Menu item updated successfully");
        onItemUpdated?.(data.item);
      } else {
        await axios.post(`${restaurantService}/api/item/new`, formData);
        toast.success("Item added successfully");
        resetForm();
        onItemAdded?.();
      }
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          (isEdit ? "Failed to update item" : "Failed to add item")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? "Edit Menu Item" : "Add Menu Item"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEdit
              ? "Update dish details, price, availability, or photo."
              : "Add a new dish to your restaurant's live catalog."}
          </p>
        </div>
        {isEdit && onCancel && (
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition"
          >
            Back to Menu
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="space-y-3 md:col-span-5">
          <div className="h-44 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={name || "Menu item preview"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-xs font-medium text-slate-400">
                No image selected
              </span>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-orange-400 hover:bg-orange-50/30">
            <BiUpload className="h-4 w-4 shrink-0 text-orange-600" />
            <span className="truncate">
              {image
                ? image.name
                : isEdit
                ? "Replace image (optional)"
                : "Upload dish image *"}
            </span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => setImage(e.target.files?.[0] || null)}
            />
          </label>

          {isEdit && (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-slate-700">
                Available for ordering
              </span>
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="h-4 w-4 accent-orange-600"
              />
            </label>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 md:col-span-7">
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Dish name *
                </label>
                <input
                  type="text"
                  placeholder="Dish name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 outline-none transition focus:border-orange-600 focus:bg-white focus:ring-4 focus:ring-orange-50"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Price (₹) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="250"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 outline-none transition focus:border-orange-600 focus:bg-white focus:ring-4 focus:ring-orange-50"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Description{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <textarea
                placeholder="Description (optional)"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 outline-none transition focus:border-orange-600 focus:bg-white focus:ring-4 focus:ring-orange-50"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            {isEdit && onCancel && (
              <button
                type="button"
                disabled={loading}
                onClick={onCancel}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-orange-600 px-6 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-orange-700 disabled:opacity-50 transition"
            >
              {loading
                ? isEdit
                  ? "Saving..."
                  : "Adding..."
                : isEdit
                ? "Save Changes"
                : "Add Item"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};

export default AddMenuItem;
