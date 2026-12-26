import { useEffect, useRef, useState } from "react";
import { useAppData } from "../context/AppContext";
import { useSocket } from "../context/SocketContext";
import axios from "axios";
import { riderService } from "../main";
import toast from "react-hot-toast";
import {
  BiUpload,
  BiCycling,
  BiShieldQuarter,
} from "react-icons/bi";
import type { IOrder } from "../types";
import RiderHeader from "../components/RiderHeader";
import RiderOrderRequest, {
  type IncomingOffer,
} from "../components/RiderOrderRequest";
import RiderCurrentOrder from "../components/RiderCurrentOrder";
import RiderOrderMap from "../components/RiderOrderMap";

interface IRider {
  _id: string;
  phoneNumber: string;
  aadharNumber: string;
  drivingLicenseNumber: string;
  picture: string;
  isVerified: boolean;
  isAvailble: boolean;
  location?: {
    type: "Point";
    coordinates: [number, number];
  };
}

const DEMO_RIDER_EMAIL = "rider@zippy.demo";
const DEMO_RIDER_COORDS = {
  latitude: 13.5558,
  longitude: 80.0272,
};

const RiderDashboard = () => {
  const { user } = useAppData();
  const { socket } = useSocket();
  const isDemoRider = user?.email === DEMO_RIDER_EMAIL;

  const [profile, setProfile] = useState<IRider | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  const [incomingOrders, setIncomingOrders] = useState<IncomingOffer[]>([]);
  const [currentOrder, setCurrentOrder] = useState<IOrder | null>(null);

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    audioRef.current = new Audio("/notif.mp3");
    audioRef.current.preload = "auto";
  }, []);

  const unlockAudio = async () => {
    try {
      if (!audioRef.current) return;
      await audioRef.current.play();
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setAudioUnlocked(true);
      toast.success("Sound alerts enabled");
    } catch {
      toast.error("Tap to enable browser sound permission");
    }
  };

  useEffect(() => {
    if (!profile?.isAvailble || isDemoRider) {
      return;
    }
    if (!navigator.geolocation) {
      return;
    }

    let lastSentTime = 0;

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;

        const now = Date.now();
        if (now - lastSentTime >= 3000) {
          lastSentTime = now;
          try {
            await axios.patch(`${riderService}/api/rider/location`, {
              latitude,
              longitude,
            });
          } catch (err) {
            console.error("Failed to update rider location in backend:", err);
          }
        }
      },
      (err) => {
        console.error("Error watching rider location:", err);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 20000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [profile?.isAvailble, isDemoRider]);

  useEffect(() => {
    if (!socket) return;

    const onOrderAvailable = (offer: IncomingOffer) => {
      if (!offer?.orderId) return;

      setIncomingOrders((prev) =>
        prev.some((o) => o.orderId === offer.orderId) ? prev : [...prev, offer]
      );

      if (audioUnlocked && audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {});
      }

      const timeoutMs = offer.offerExpiresAt
        ? Math.max(1000, new Date(offer.offerExpiresAt).getTime() - Date.now())
        : 20000;

      setTimeout(() => {
        setIncomingOrders((prev) =>
          prev.filter((o) => o.orderId !== offer.orderId)
        );
      }, timeoutMs);
    };

    socket.on("order:available", onOrderAvailable);

    return () => {
      socket.off("order:available", onOrderAvailable);
    };
  }, [socket, audioUnlocked]);

  const fetchProfile = async () => {
    try {
      const { data } = await axios.get(`${riderService}/api/rider/myprofile`);
      setProfile(data || null);
    } catch {
      setProfile(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === "rider") fetchProfile();
    else setLoading(false);
  }, [user]);

  const fetchCurrentOrder = async () => {
    try {
      const { data } = await axios.get(
        `${riderService}/api/rider/order/current`
      );
      setCurrentOrder(data.order || null);
    } catch (error) {
      console.log("No active order:", error);
      setCurrentOrder(null);
    }
  };

  useEffect(() => {
    fetchCurrentOrder();
  }, []);

  const toggleAvailiblity = async () => {
    const submitToggle = async (latitude: number, longitude: number) => {
      try {
        await axios.patch(`${riderService}/api/rider/toggle`, {
          isAvailble: !profile?.isAvailble,
          latitude,
          longitude,
        });

        const goingOnline = !profile?.isAvailble;
        toast.success(
          goingOnline
            ? "You are now Online and ready for orders!"
            : "You are now Offline"
        );
        fetchProfile();
      } catch (error: any) {
        toast.error(
          error.response?.data?.message || "Failed to toggle status"
        );
      } finally {
        setToggling(false);
      }
    };

    if (isDemoRider) {
      setToggling(true);
      await submitToggle(
        DEMO_RIDER_COORDS.latitude,
        DEMO_RIDER_COORDS.longitude
      );
      return;
    }

    if (!navigator.geolocation) {
      toast.error("Location access is required to go online");
      return;
    }

    setToggling(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        await submitToggle(latitude, longitude);
      },
      () => {
        setToggling(false);
        toast.error("Location permission is required to go online");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const [phoneNumber, setPhoneNumber] = useState("");
  const [aadharNumber, setaadharNumber] = useState("");
  const [drivingLicenseNumber, setDrivingLicenseNumber] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleProfileSubmit = async () => {
    if (!phoneNumber || !aadharNumber || !drivingLicenseNumber) {
      toast.error("Please fill in all profile fields");
      return;
    }
    if (!image) {
      toast.error("Please select a profile photo");
      return;
    }

    if (!navigator.geolocation) {
      toast.error("Location Access Required");
      return;
    }

    setSubmitting(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const formData = new FormData();
        formData.append("phoneNumber", phoneNumber);
        formData.append("aadharNumber", aadharNumber);
        formData.append("drivingLicenseNumber", drivingLicenseNumber);
        formData.append("latitude", pos.coords.latitude.toString());
        formData.append("longitude", pos.coords.longitude.toString());
        if (image) formData.append("file", image);

        try {
          const { data } = await axios.post(
            `${riderService}/api/rider/new`,
            formData
          );

          toast.success(data.message || "Rider profile registered!");
          fetchProfile();
        } catch (error: any) {
          toast.error(
            error.response?.data?.message || "Failed to register profile"
          );
        } finally {
          setSubmitting(false);
        }
      },
      () => {
        setSubmitting(false);
        toast.error("Location permission required to register profile");
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  if (user?.role !== "rider") {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-stone-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <BiShieldQuarter className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-stone-900">
            Courier Access Only
          </h2>
          <p className="mt-1.5 text-sm text-stone-500">
            This portal is reserved for registered Zippy delivery partners.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-stone-50">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-stone-200 border-t-orange-600" />
        <p className="text-xs font-semibold text-stone-500">
          Loading dashboard...
        </p>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-stone-50">
        <RiderHeader
          profile={null}
          toggling={false}
          toggleAvailiblity={() => {}}
          audioUnlocked={audioUnlocked}
          unlockAudio={unlockAudio}
          hasActiveOrder={false}
        />
        <div className="mx-auto max-w-lg px-4 py-12 sm:px-6">
          <div className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-900">
                Complete Registration
              </h1>
              <p className="mt-1 text-xs text-stone-500">
                Provide your identification and contact details to start delivering with Zippy.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Aadhar Number
                </label>
                <input
                  type="text"
                  maxLength={12}
                  placeholder="12-digit Aadhar number"
                  value={aadharNumber}
                  onChange={(e) => setaadharNumber(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Contact Phone Number
                </label>
                <input
                  type="text"
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Driving License Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. DL-0420110012345"
                  value={drivingLicenseNumber}
                  onChange={(e) => setDrivingLicenseNumber(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm text-stone-800 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Courier Photo / ID
                </label>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-3.5 transition hover:border-orange-400 hover:bg-orange-50/20">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
                    <BiUpload className="h-5 w-5" />
                  </div>
                  <span className="truncate text-xs font-semibold text-stone-600">
                    {image ? image.name : "Select photo to upload"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => setImage(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleProfileSubmit}
                className="w-full rounded-xl bg-orange-600 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
              >
                {submitting ? "Submitting Registration..." : "Register as Rider"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50/60 pb-16">
      <RiderHeader
        profile={profile}
        toggling={toggling}
        toggleAvailiblity={toggleAvailiblity}
        audioUnlocked={audioUnlocked}
        unlockAudio={unlockAudio}
        hasActiveOrder={Boolean(currentOrder)}
      />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {!profile.isVerified && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs font-medium text-amber-900">
            Your rider account is pending admin verification. You&apos;ll be able to go online once approved.
          </div>
        )}

        {profile.isAvailble && incomingOrders.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Available Requests ({incomingOrders.length})
            </h2>
            <div className="space-y-3">
              {incomingOrders.map((offer) => (
                <RiderOrderRequest
                  key={offer.orderId}
                  offer={offer}
                  onAccepted={() => {
                    setIncomingOrders((prev) =>
                      prev.filter((o) => o.orderId !== offer.orderId)
                    );
                    fetchProfile();
                    fetchCurrentOrder();
                  }}
                  onDeclined={() => {
                    setIncomingOrders((prev) =>
                      prev.filter((o) => o.orderId !== offer.orderId)
                    );
                  }}
                />
              ))}
            </div>
          </section>
        )}

        {currentOrder ? (
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Active Delivery
            </h2>

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <RiderCurrentOrder
                  order={currentOrder}
                  onStatusUpdate={() => {
                    fetchCurrentOrder();
                    fetchProfile();
                  }}
                />
              </div>

              <div className="lg:col-span-5">
                <RiderOrderMap order={currentOrder} />
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-stone-200 bg-white px-6 py-12 text-center shadow-xs">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-stone-100 text-stone-500">
              <BiCycling
                className={`h-5 w-5 ${
                  profile.isAvailble ? "text-emerald-600" : "text-stone-400"
                }`}
              />
            </div>
            <h2 className="text-sm font-bold text-stone-900">
              {profile.isAvailble
                ? "Waiting for delivery requests"
                : "You're currently offline"}
            </h2>
            <p className="mx-auto mt-1 max-w-xs text-xs text-stone-500">
              {profile.isAvailble
                ? "You're online and ready to receive nearby orders."
                : "Go online to start receiving delivery requests."}
            </p>

            {!profile.isAvailble && profile.isVerified && (
              <button
                type="button"
                onClick={toggleAvailiblity}
                disabled={toggling}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
              >
                {toggling ? "Updating..." : "Go Online"}
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  );
};

export default RiderDashboard;
