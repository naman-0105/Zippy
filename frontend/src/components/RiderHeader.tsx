import { useState } from "react";
import { useAppData } from "../context/AppContext";
import { authService } from "../main";
import axios from "axios";
import toast from "react-hot-toast";
import {
  BiLogOut,
  BiVolumeFull,
  BiVolumeMute,
  BiCheckCircle,
  BiTime,
  BiCycling,
} from "react-icons/bi";

interface IRiderProfile {
  _id: string;
  phoneNumber: string;
  isVerified: boolean;
  isAvailble: boolean;
  picture: string;
}

interface RiderHeaderProps {
  profile: IRiderProfile | null;
  toggling: boolean;
  toggleAvailiblity: () => void;
  audioUnlocked: boolean;
  unlockAudio: () => void;
  hasActiveOrder: boolean;
}

const RiderHeader = ({
  profile,
  toggling,
  toggleAvailiblity,
  audioUnlocked,
  unlockAudio,
  hasActiveOrder,
}: RiderHeaderProps) => {
  const { user, setUser, setIsAuth } = useAppData();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await axios.post(`${authService}/api/auth/logout`);
      setUser(null);
      setIsAuth(false);
      toast.success("Logged out");
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to log out");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-600 text-sm font-extrabold text-white">
            Z
          </span>
          <span className="text-lg font-black tracking-tight text-stone-900">
            Zippy<span className="text-orange-600">.</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">
            <BiCycling className="h-3.5 w-3.5" />
            Rider
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {profile?.isVerified && !hasActiveOrder && (
            <button
              type="button"
              onClick={toggleAvailiblity}
              disabled={toggling}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                profile.isAvailble
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  profile.isAvailble ? "bg-emerald-500" : "bg-stone-400"
                }`}
              />
              <span>
                {toggling
                  ? "Updating..."
                  : profile.isAvailble
                  ? "Online"
                  : "Offline"}
              </span>
            </button>
          )}

          {hasActiveOrder && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-700">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              On Delivery
            </span>
          )}

          <button
            type="button"
            onClick={unlockAudio}
            title={audioUnlocked ? "Sound alerts enabled" : "Enable sound alerts"}
            aria-label={audioUnlocked ? "Sound alerts enabled" : "Enable sound alerts"}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              audioUnlocked
                ? "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                : "border-stone-200 bg-stone-50 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
            }`}
          >
            {audioUnlocked ? (
              <BiVolumeFull className="h-4 w-4" />
            ) : (
              <BiVolumeMute className="h-4 w-4" />
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white p-1 pr-2 hover:bg-stone-50 transition"
            >
              <img
                src={
                  profile?.picture ||
                  user?.image ||
                  "https://cdn-icons-png.flaticon.com/512/149/149071.png"
                }
                alt="Rider"
                className="h-6 w-6 rounded-md object-cover bg-stone-100"
              />
              <span className="hidden sm:inline-block max-w-[100px] truncate text-xs font-semibold text-stone-700">
                {user?.name || "Rider"}
              </span>
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-xl border border-stone-200 bg-white p-3 shadow-lg">
                  <div className="border-b border-stone-100 pb-2.5">
                    <p className="font-bold text-stone-800 text-xs truncate">
                      {user?.name || "Zippy Rider"}
                    </p>
                    <p className="text-[11px] text-stone-400 truncate">
                      {user?.email}
                    </p>
                    {profile && (
                      <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-stone-500">
                        {profile.isVerified ? (
                          <>
                            <BiCheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Verified partner</span>
                          </>
                        ) : (
                          <>
                            <BiTime className="h-3.5 w-3.5 text-amber-500" />
                            <span>Verification pending</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                    >
                      <BiLogOut className="h-4 w-4" />
                      {loggingOut ? "Signing out..." : "Logout"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default RiderHeader;
