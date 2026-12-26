import {
  MapContainer,
  TileLayer,
  Marker,
  useMapEvents,
  useMap,
} from "react-leaflet";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { restaurantService } from "../main";
import L from "leaflet";
import { LuLocateFixed } from "react-icons/lu";
import {
  BiBriefcase,
  BiCompass,
  BiEditAlt,
  BiHomeAlt,
  BiLoaderAlt,
  BiMapPin,
  BiPlus,
  BiSearch,
  BiTrash,
} from "react-icons/bi";
import { useAppData } from "../context/AppContext";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type AddressType = "home" | "work" | "other";

interface SavedAddress {
  _id: string;
  formattedAddress: string;
  mobile: number;
  houseNo?: string;
  street?: string;
  landmark?: string;
  city?: string;
  state?: string;
  pincode?: string;
  addressType?: AddressType;
  label?: string;
  location?: {
    type: "Point";
    coordinates: [number, number]; // [longitude, latitude]
  };
}

interface NominatimAddress {
  house_number?: string;
  building?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
}

interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: NominatimAddress;
}

interface FormFields {
  houseNo: string;
  street: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  mobile: string;
  addressType: AddressType;
  customLabel: string;
}

type FormErrors = Partial<Record<keyof FormFields | "location", string>>;

const DUPLICATE_OTHER_MSG =
  "An address with this name already exists. Please choose a different name.";

const INITIAL_FORM: FormFields = {
  houseNo: "",
  street: "",
  landmark: "",
  city: "",
  state: "",
  pincode: "",
  mobile: "",
  addressType: "home",
  customLabel: "",
};

const extractStructuredFields = (addr?: NominatimAddress) => {
  if (!addr) return {};
  const houseNo = addr.house_number || addr.building || "";
  const streetParts = [
    addr.road,
    addr.neighbourhood || addr.suburb || addr.quarter,
  ].filter(Boolean);
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.county ||
    addr.state_district ||
    "";
  const state = addr.state || "";
  const pincode = (addr.postcode || "").replace(/\D/g, "").slice(0, 6);

  return {
    ...(houseNo ? { houseNo } : {}),
    ...(streetParts.length > 0 ? { street: streetParts.join(", ") } : {}),
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(pincode ? { pincode } : {}),
  };
};

const LocationPicker = ({
  onSelect,
}: {
  onSelect: (lat: number, lng: number) => void;
}) => {
  useMapEvents({
    click(e) {
      onSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
};

const MapRecenter = ({
  coords,
}: {
  coords: { lat: number; lng: number } | null;
}) => {
  const map = useMap();
  useEffect(() => {
    if (coords) {
      map.flyTo([coords.lat, coords.lng], 16, { animate: true });
    }
  }, [coords, map]);
  return null;
};

const DraggableMarker = ({
  position,
  onDragEnd,
}: {
  position: [number, number];
  onDragEnd: (lat: number, lng: number) => void;
}) => {
  const markerRef = useRef<L.Marker | null>(null);

  return (
    <Marker
      draggable
      position={position}
      ref={markerRef}
      eventHandlers={{
        dragend() {
          const marker = markerRef.current;
          if (marker) {
            const { lat, lng } = marker.getLatLng();
            onDragEnd(lat, lng);
          }
        },
      }}
    />
  );
};

const LocateMeButton = ({
  onLocate,
}: {
  onLocate: (lat: number, lng: number) => void;
}) => {
  const [locating, setLocating] = useState(false);

  const locateUser = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onLocate(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLocating(false);
        toast.error("Location permission denied");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <button
      type="button"
      onClick={locateUser}
      disabled={locating}
      className="absolute right-3 top-3 z-[1000] inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 shadow-xs transition hover:bg-stone-50 disabled:opacity-60"
    >
      {locating ? (
        <BiLoaderAlt className="h-3.5 w-3.5 animate-spin text-orange-600" />
      ) : (
        <LuLocateFixed className="h-3.5 w-3.5 text-orange-600" />
      )}
      {locating ? "Locating..." : "Use current location"}
    </button>
  );
};

const AddAddressPage = () => {
  const { isDemoLocation } = useAppData();

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState<FormFields>(INITIAL_FORM);
  const [errors, setErrors] = useState<FormErrors>({});

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [reverseLoading, setReverseLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [replacePrompt, setReplacePrompt] = useState<{
    category: "Home" | "Work";
    existingAddress: SavedAddress;
    payload: Record<string, unknown>;
  } | null>(null);

  const formTopRef = useRef<HTMLDivElement | null>(null);

  const defaultCenter: [number, number] = isDemoLocation
    ? [13.5558, 80.0272]
    : [28.6139, 77.209];

  const updateField = <K extends keyof FormFields>(
    key: K,
    value: FormFields[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key] && !prev.location) return prev;
      const next = { ...prev };
      delete next[key];
      delete next.location;
      return next;
    });
  };

  const resetForm = () => {
    setForm(INITIAL_FORM);
    setCoords(null);
    setSearchQuery("");
    setErrors({});
    setEditingId(null);
    setReplacePrompt(null);
  };

  const fetchAddresses = async () => {
    try {
      const { data } = await axios.get(`${restaurantService}/api/address/all`);
      setAddresses(data || []);
    } catch {
      toast.error("Failed to load saved addresses");
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchAddresses();
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(
            trimmed
          )}`,
          { signal: controller.signal }
        );
        const data: SearchResult[] = await res.json();
        setSuggestions(Array.isArray(data) ? data : []);
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        setSearching(false);
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const reverseGeocode = async (lat: number, lng: number) => {
    try {
      setReverseLoading(true);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`
      );
      const data = await res.json();
      const parsed = extractStructuredFields(data?.address);

      setForm((prev) => ({
        ...prev,
        houseNo: parsed.houseNo || prev.houseNo,
        street: parsed.street || prev.street,
        city: parsed.city || prev.city,
        state: parsed.state || prev.state,
        pincode: parsed.pincode || prev.pincode,
      }));
    } catch {
      toast.error(
        "Could not auto-fill address. Please enter details manually."
      );
    } finally {
      setReverseLoading(false);
    }
  };

  const handleMapSelect = (lat: number, lng: number) => {
    setCoords({ lat, lng });
    setErrors((prev) => {
      if (!prev.location) return prev;
      const next = { ...prev };
      delete next.location;
      return next;
    });
    reverseGeocode(lat, lng);
  };

  const handleSelectSuggestion = (item: SearchResult) => {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    setCoords({ lat, lng });
    setSearchQuery(item.display_name);
    setShowSuggestions(false);
    setSuggestions([]);

    const parsed = extractStructuredFields(item.address);
    setForm((prev) => ({
      ...prev,
      houseNo: parsed.houseNo || prev.houseNo,
      street: parsed.street || prev.street,
      city: parsed.city || prev.city,
      state: parsed.state || prev.state,
      pincode: parsed.pincode || prev.pincode,
    }));
    setErrors({});
  };

  const startEditing = (addr: SavedAddress) => {
    setEditingId(addr._id);
    setErrors({});
    setReplacePrompt(null);

    const rawCoords = addr.location?.coordinates;
    if (
      Array.isArray(rawCoords) &&
      rawCoords.length >= 2 &&
      Number.isFinite(rawCoords[0]) &&
      Number.isFinite(rawCoords[1])
    ) {
      setCoords({ lat: rawCoords[1], lng: rawCoords[0] });
    } else {
      setCoords(null);
    }

    setForm({
      houseNo: addr.houseNo || "",
      street: addr.street || addr.formattedAddress || "",
      landmark: addr.landmark || "",
      city: addr.city || "",
      state: addr.state || "",
      pincode: addr.pincode || "",
      mobile: String(addr.mobile || ""),
      addressType: addr.addressType || "home",
      customLabel: addr.addressType === "other" ? addr.label || "" : "",
    });
    setSearchQuery("");

    formTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const fillDemoHubAddress = () => {
    setCoords({ lat: 13.5558, lng: 80.0272 });
    setForm({
      houseNo: "Plot 12",
      street: "Gnan Marg",
      landmark: "Sri City Central Hub",
      city: "Sri City",
      state: "Andhra Pradesh",
      pincode: "517646",
      mobile: form.mobile || "9876543210",
      addressType: "home",
      customLabel: "",
    });
    setErrors({});
  };

  const validateForm = (): FormErrors => {
    const next: FormErrors = {};
    if (!form.houseNo.trim()) {
      next.houseNo = "House / flat / building number is required.";
    }
    if (!form.street.trim()) {
      next.street = "Street / area / locality is required.";
    }
    if (!form.city.trim()) {
      next.city = "City is required.";
    }
    if (!form.state.trim()) {
      next.state = "State is required.";
    }
    if (!/^\d{6}$/.test(form.pincode.trim())) {
      next.pincode = "Enter a valid 6-digit pincode.";
    }
    if (!/^\d{10}$/.test(form.mobile.trim())) {
      next.mobile = "Enter a valid 10-digit mobile number.";
    }
    if (form.addressType === "other") {
      const trimmedName = form.customLabel.trim();
      if (!trimmedName) {
        next.customLabel = "Please enter a name for this address.";
      } else {
        const lower = trimmedName.toLowerCase();
        const duplicate = addresses.some(
          (a) =>
            a._id !== editingId &&
            a.addressType === "other" &&
            (a.label || "").trim().toLowerCase() === lower
        );
        if (duplicate) {
          next.customLabel = DUPLICATE_OTHER_MSG;
        }
      }
    }
    return next;
  };

  const geocodeManualAddress = async (): Promise<{
    lat: number;
    lng: number;
  } | null> => {
    const candidateQueries = [
      [form.street, form.city, form.state, form.pincode, "India"],
      [form.city, form.state, form.pincode, "India"],
      [form.pincode, "India"],
      [form.city, form.state, "India"],
    ]
      .map((parts) => parts.map((s) => s.trim()).filter(Boolean).join(", "))
      .filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

    for (const query of candidateQueries) {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
            query
          )}`
        );
        if (!res.ok) continue;

        const data: SearchResult[] = await res.json();
        const first = data?.[0];
        if (!first) continue;

        const lat = Number(first.lat);
        const lng = Number(first.lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return { lat, lng };
        }
      } catch {
        continue;
      }
    }

    return null;
  };

  const submitPayload = async (
    payload: Record<string, unknown>,
    isEdit: boolean,
    replaceExisting = false
  ) => {
    setSaving(true);
    try {
      if (isEdit && editingId) {
        await axios.put(
          `${restaurantService}/api/address/${editingId}`,
          payload
        );
        toast.success("Address updated");
      } else {
        await axios.post(`${restaurantService}/api/address/new`, {
          ...payload,
          ...(replaceExisting ? { replaceExisting: true } : {}),
        });
        toast.success(replaceExisting ? "Address replaced" : "Address saved");
      }

      resetForm();
      fetchAddresses();
    } catch (error: any) {
      const status = error?.response?.status;
      const data = error?.response?.data;

      if (status === 409 && data?.code === "DUPLICATE_LABEL") {
        setErrors({ customLabel: DUPLICATE_OTHER_MSG });
        return;
      }

      if (
        !isEdit &&
        status === 409 &&
        data?.code === "ADDRESS_TYPE_EXISTS" &&
        data?.existingAddress
      ) {
        setReplacePrompt({
          category: payload.addressType === "work" ? "Work" : "Home",
          existingAddress: data.existingAddress,
          payload,
        });
        return;
      }

      toast.error(
        data?.message || "Failed to save address. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const validationErrors = validateForm();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    let targetCoords = coords;

    if (!targetCoords) {
      setSaving(true);
      const geocoded = await geocodeManualAddress();
      if (!geocoded) {
        setSaving(false);
        setErrors({
          location:
            "Could not locate this address automatically. Please pin it on the map or use your current location.",
        });
        return;
      }
      targetCoords = geocoded;
      setCoords(geocoded);
    }

    const formattedAddress = [
      form.houseNo.trim(),
      form.street.trim(),
      form.landmark.trim(),
      form.city.trim(),
      `${form.state.trim()} - ${form.pincode.trim()}`,
    ]
      .filter(Boolean)
      .join(", ");

    const payload: Record<string, unknown> = {
      formattedAddress,
      mobile: Number(form.mobile.trim()),
      latitude: targetCoords.lat,
      longitude: targetCoords.lng,
      houseNo: form.houseNo.trim(),
      street: form.street.trim(),
      landmark: form.landmark.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      addressType: form.addressType,
      label:
        form.addressType === "other" ? form.customLabel.trim() : "",
    };

    await submitPayload(payload, Boolean(editingId));
  };

  const deleteAddress = async (id: string) => {
    if (!window.confirm("Delete this address?")) return;
    try {
      setDeletingId(id);
      await axios.delete(`${restaurantService}/api/address/${id}`);
      if (editingId === id) {
        resetForm();
      }
      toast.success("Address deleted");
      fetchAddresses();
    } catch {
      toast.error("Failed to delete address");
    } finally {
      setDeletingId(null);
    }
  };

  const renderAddressTypeBadge = (addr: SavedAddress) => {
    const type = addr.addressType || "home";
    const text =
      type === "other" && addr.label
        ? addr.label
        : type.charAt(0).toUpperCase() + type.slice(1);
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
        {type === "home" && <BiHomeAlt className="h-3 w-3 text-orange-600" />}
        {type === "work" && <BiBriefcase className="h-3 w-3 text-orange-600" />}
        {type === "other" && <BiMapPin className="h-3 w-3 text-orange-600" />}
        {text}
      </span>
    );
  };

  return (
    <div
      ref={formTopRef}
      className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
            Select Delivery Address
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Search, pin on the map, or enter your delivery details manually.
          </p>
        </div>
        <button
          type="button"
          onClick={fillDemoHubAddress}
          className="inline-flex self-start sm:self-auto items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 shadow-xs transition hover:bg-stone-50"
        >
          <BiCompass className="h-4 w-4 text-orange-600" />
          Use Demo Hub (Sri City)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="relative z-10">
            <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-xs focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-100">
              <BiSearch className="h-4 w-4 shrink-0 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Search area, street name, or landmark..."
                className="w-full bg-transparent text-sm text-stone-800 outline-none placeholder:text-stone-400"
              />
              {searching && (
                <BiLoaderAlt className="h-4 w-4 shrink-0 animate-spin text-orange-600" />
              )}
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-[1100] mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-md">
                {suggestions.map((item) => (
                  <li key={item.place_id}>
                    <button
                      type="button"
                      onMouseDown={() => handleSelectSuggestion(item)}
                      className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left text-xs text-stone-700 transition hover:bg-stone-50"
                    >
                      <BiMapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-600" />
                      <span className="line-clamp-2">{item.display_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="relative isolate z-0 h-80 sm:h-[420px] w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-100 shadow-xs">
            <MapContainer
              center={defaultCenter}
              zoom={13}
              className="h-full w-full"
              style={{ height: "100%", width: "100%" }}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              />
              <LocationPicker onSelect={handleMapSelect} />
              <MapRecenter coords={coords} />
              <LocateMeButton onLocate={handleMapSelect} />
              {coords !== null && (
                <DraggableMarker
                  position={[coords.lat, coords.lng]}
                  onDragEnd={handleMapSelect}
                />
              )}
            </MapContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
            <span>
              Click the map or drag the pin to fine-tune the exact delivery spot.
            </span>
            {reverseLoading ? (
              <span className="inline-flex items-center gap-1 font-medium text-orange-600">
                <BiLoaderAlt className="h-3.5 w-3.5 animate-spin" />
                Fetching address...
              </span>
            ) : coords ? (
              <span className="inline-flex items-center gap-1 font-medium text-stone-700">
                <BiMapPin className="h-3.5 w-3.5 text-orange-600" />
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            ) : null}
          </div>

          {errors.location && (
            <p className="text-xs font-medium text-red-600">{errors.location}</p>
          )}
        </div>

        <form
          onSubmit={handleSaveAddress}
          noValidate
          className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-5 shadow-xs lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">
                {editingId ? "Edit Address" : "Address Details"}
              </h2>
              <p className="text-xs text-stone-500">
                {editingId
                  ? "Update the details or adjust the pin on the map."
                  : "Edit fields below or fill them in manually."}
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="shrink-0 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                House / Flat / Building No. *
              </label>
              <input
                type="text"
                value={form.houseNo}
                onChange={(e) => updateField("houseNo", e.target.value)}
                placeholder="e.g. Flat 402, Green Residency"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
              {errors.houseNo && (
                <p className="mt-1 text-xs text-red-600">{errors.houseNo}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Street / Area / Locality *
              </label>
              <input
                type="text"
                value={form.street}
                onChange={(e) => updateField("street", e.target.value)}
                placeholder="e.g. Gnan Marg, Central Boulevard"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
              {errors.street && (
                <p className="mt-1 text-xs text-red-600">{errors.street}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Landmark{" "}
                <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                type="text"
                value={form.landmark}
                onChange={(e) => updateField("landmark", e.target.value)}
                placeholder="e.g. Near Main Gate"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                City *
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => updateField("city", e.target.value)}
                placeholder="e.g. Sri City"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
              {errors.city && (
                <p className="mt-1 text-xs text-red-600">{errors.city}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                State *
              </label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => updateField("state", e.target.value)}
                placeholder="e.g. Andhra Pradesh"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
              {errors.state && (
                <p className="mt-1 text-xs text-red-600">{errors.state}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Pincode *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={form.pincode}
                onChange={(e) =>
                  updateField("pincode", e.target.value.replace(/\D/g, ""))
                }
                placeholder="517646"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
              {errors.pincode && (
                <p className="mt-1 text-xs text-red-600">{errors.pincode}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Mobile Number *
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={form.mobile}
                onChange={(e) =>
                  updateField("mobile", e.target.value.replace(/\D/g, ""))
                }
                placeholder="9876543210"
                className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
              {errors.mobile && (
                <p className="mt-1 text-xs text-red-600">{errors.mobile}</p>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700">
              Save As
            </label>
            <div className="flex gap-2">
              {(["home", "work", "other"] as const).map((type) => {
                const active = form.addressType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => updateField("addressType", type)}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold capitalize transition ${
                      active
                        ? "border-orange-600 bg-orange-50 text-orange-700"
                        : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                    }`}
                  >
                    {type === "home" && <BiHomeAlt className="h-3.5 w-3.5" />}
                    {type === "work" && <BiBriefcase className="h-3.5 w-3.5" />}
                    {type === "other" && <BiMapPin className="h-3.5 w-3.5" />}
                    {type}
                  </button>
                );
              })}
            </div>

            {form.addressType === "other" && (
              <div className="mt-2.5">
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Address Name *
                </label>
                <input
                  type="text"
                  value={form.customLabel}
                  onChange={(e) => updateField("customLabel", e.target.value)}
                  placeholder="e.g. Parents' House, College, Gym"
                  className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-3 py-2 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
                />
                {errors.customLabel && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.customLabel}
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <BiLoaderAlt className="h-4 w-4 animate-spin" />
            ) : editingId ? (
              <BiEditAlt className="h-4 w-4" />
            ) : (
              <BiPlus className="h-4 w-4" />
            )}
            {saving
              ? editingId
                ? "Updating Address..."
                : "Saving Address..."
              : editingId
              ? "Update Address"
              : "Save Address"}
          </button>
        </form>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-stone-900">Saved Addresses</h2>
        {loadingList ? (
          <p className="text-sm text-stone-500">Loading saved addresses...</p>
        ) : addresses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/50 p-6 text-center text-sm text-stone-500">
            No addresses saved yet. Add one above to get started.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {addresses.map((addr) => {
              const isBeingEdited = editingId === addr._id;
              return (
                <div
                  key={addr._id}
                  className={`flex items-start justify-between gap-3 rounded-xl border bg-white p-4 shadow-xs transition ${
                    isBeingEdited
                      ? "border-orange-400 ring-2 ring-orange-100"
                      : "border-stone-200"
                  }`}
                >
                  <div className="min-w-0 space-y-1.5">
                    {renderAddressTypeBadge(addr)}
                    <p className="text-sm font-medium text-stone-800">
                      {addr.formattedAddress}
                    </p>
                    <p className="text-xs text-stone-500">
                      Mobile: {addr.mobile}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEditing(addr)}
                      aria-label="Edit address"
                      className="rounded-lg p-2 text-stone-400 transition hover:bg-stone-100 hover:text-orange-600"
                    >
                      <BiEditAlt size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAddress(addr._id)}
                      disabled={deletingId === addr._id}
                      aria-label="Delete address"
                      className="rounded-lg p-2 text-stone-400 transition hover:bg-stone-100 hover:text-red-600 disabled:opacity-50"
                    >
                      {deletingId === addr._id ? (
                        <BiLoaderAlt size={16} className="animate-spin" />
                      ) : (
                        <BiTrash size={16} />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {replacePrompt && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-stone-900/40 px-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-stone-900">
              Replace existing {replacePrompt.category} address?
            </h3>
            <p className="mt-2 text-sm text-stone-600">
              You already have a saved {replacePrompt.category} address. Replacing
              it will update that address with your new details.
            </p>
            <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700">
              <p className="font-semibold text-stone-900">Current address</p>
              <p className="mt-0.5">{replacePrompt.existingAddress.formattedAddress}</p>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setReplacePrompt(null)}
                disabled={saving}
                className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const p = replacePrompt.payload;
                  setReplacePrompt(null);
                  void submitPayload(p, false, true);
                }}
                className="rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                {saving ? "Replacing..." : "Replace Address"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AddAddressPage;
