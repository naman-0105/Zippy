import { useSearchParams } from "react-router-dom";
import { useAppData } from "../context/AppContext";
import { useEffect, useState } from "react";
import type { IRestaurant } from "../types";
import axios from "axios";
import { restaurantService } from "../main";
import RestaurantCard from "../components/RestaurantCard";
import { BiCompass, BiMapPin, BiRefresh } from "react-icons/bi";

const Home = () => {
  const {
    location,
    loadingLocation,
    isDemoLocation,
    setDemoLocation,
    restoreRealLocation,
    requestUserLocation,
    locationError,
  } = useAppData();
  const [searchParams, setSearchParams] = useSearchParams();

  const search = searchParams.get("search") || "";

  const [restaurants, setRestaurants] = useState<IRestaurant[]>([]);
  const [loading, setLoading] = useState(false);

  const getDistanceKm = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return +(R * c).toFixed(2);
  };

  const fetchRestaurants = async () => {
    if (!location?.latitude || !location?.longitude) {
      return;
    }

    try {
      setLoading(true);

      const { data } = await axios.get(
        `${restaurantService}/api/restaurant/all`,
        {
          params: {
            latitude: location.latitude,
            longitude: location.longitude,
            search,
          },
        }
      );

      setRestaurants(data.restaurants ?? []);
    } catch (error) {
      console.error("Failed to fetch restaurants:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRestaurants();
  }, [location, search]);

  if (loadingLocation && !location) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-stone-200 border-t-orange-600"></div>
        <p className="text-sm font-semibold tracking-wide text-slate-600">
          Detecting your location...
        </p>
      </div>
    );
  }

  const switchToDemoButton = (
    <button
      onClick={setDemoLocation}
      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
    >
      <BiCompass className="h-3.5 w-3.5 text-orange-600" />
      Switch to Demo
    </button>
  );

  if (!location) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <BiMapPin className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-800">
            Location Access Required
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {locationError ||
              "Location access is currently unavailable or was denied in your browser."}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            You can explore our predefined demo restaurants to experience the full ordering flow, menu browsing, cart, and checkout.
          </p>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={requestUserLocation}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <BiRefresh className="h-4 w-4" />
              Retry Location
            </button>
            {switchToDemoButton}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {isDemoLocation && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-xs">
          <div className="flex min-w-0 items-center gap-2 text-xs text-stone-600 sm:text-sm">
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
              aria-hidden="true"
            />
            <span className="font-semibold text-stone-900">Sri City</span>
            <span className="text-stone-300" aria-hidden="true">
              ·
            </span>
            <span className="truncate text-xs text-stone-500">
              Browsing demo restaurants within 5 km
            </span>
          </div>
          <button
            type="button"
            onClick={restoreRealLocation}
            className="shrink-0 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
          >
            Return to My Location
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-stone-200 border-t-orange-600"></div>
          <p className="text-sm font-semibold tracking-wide text-slate-500">
            Finding restaurants near you...
          </p>
        </div>
      ) : restaurants.length > 0 ? (
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:gap-8">
          {restaurants.map((res) => {
            const [resLng, resLat] = res.autoLocation.coordinates;

            const distance = getDistanceKm(
              location.latitude,
              location.longitude,
              resLat,
              resLng
            );

            return (
              <RestaurantCard
                key={res._id}
                id={res._id}
                name={res.name}
                image={res.image ?? ""}
                distance={`${distance}`}
                isOpen={res.isOpen}
              />
            );
          })}
        </div>
      ) : (
        <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-8 text-center transition-all hover:bg-slate-50">
          <p className="text-xl font-extrabold text-slate-800">
            {isDemoLocation
              ? "No demo restaurants matched your search"
              : "No restaurants found nearby"}
          </p>
          <p className="mt-2 max-w-md text-sm font-medium text-slate-500">
            {isDemoLocation
              ? `We couldn't find any demo spots matching "${search}". Try searching for pizza, biryani, or burger.`
              : "We couldn't find any active restaurants within the search radius of your location."}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {search ? (
              <button
                onClick={() => setSearchParams({})}
                className="rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-orange-700"
              >
                Clear Search
              </button>
            ) : null}
            {!isDemoLocation && (
              <button
                onClick={requestUserLocation}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Retry Location
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && !isDemoLocation && (
        <div className="mt-8 flex justify-center">{switchToDemoButton}</div>
      )}
    </div>
  );
};

export default Home;
