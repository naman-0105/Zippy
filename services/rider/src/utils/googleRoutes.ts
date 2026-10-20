import axios from "axios";

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface ComputeRoadDistanceParams {
  origin: LatLng;
  destination: LatLng;
  travelMode?: string;
  timeoutMs?: number;
}

export interface RoadDistanceResult {
  distanceMeters: number;
  durationSeconds: number;
  isFallback: boolean;
  status: "OK" | "FALLBACK" | "ZERO_RESULTS" | "ERROR";
  errorMessage?: string;
}

export interface CandidateWithRoadDistance<T = any> {
  candidate: T;
  roadDistanceMeters: number;
  durationSeconds: number;
  isFallback: boolean;
  status: string;
}

const GOOGLE_ROUTES_API_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";

export const getGoogleRoutesApiKey = (): string => {
  return (
    process.env.GOOGLE_ROUTES_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ""
  ).trim();
};

export const getGoogleRoutesTravelMode = (): string => {
  return (process.env.GOOGLE_ROUTES_TRAVEL_MODE || "DRIVE").trim().toUpperCase();
};

export const calculateHaversineDistanceMeters = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
};

const parseDurationSeconds = (durationStr?: string, fallbackDistanceMeters = 0): number => {
  if (durationStr) {
    const match = durationStr.match(/^([\d.]+)s?$/);
    if (match && match[1]) {
      const parsed = parseFloat(match[1]);
      if (!isNaN(parsed)) {
        return Math.round(parsed);
      }
    }
  }

  return Math.round(fallbackDistanceMeters / 7);
};

export const calculateRoadDistance = async (
  params: ComputeRoadDistanceParams
): Promise<RoadDistanceResult> => {
  const { origin, destination, timeoutMs = 5000 } = params;
  const travelMode = params.travelMode || getGoogleRoutesTravelMode();
  const apiKey = getGoogleRoutesApiKey();

  const straightLineDistance = calculateHaversineDistanceMeters(
    origin.latitude,
    origin.longitude,
    destination.latitude,
    destination.longitude
  );

  if (!apiKey) {
    return {
      distanceMeters: straightLineDistance,
      durationSeconds: Math.round(straightLineDistance / 7),
      isFallback: true,
      status: "FALLBACK",
      errorMessage: "GOOGLE_ROUTES_API_KEY is not configured",
    };
  }

  try {
    const requestBody = {
      origin: {
        location: {
          latLng: {
            latitude: origin.latitude,
            longitude: origin.longitude,
          },
        },
      },
      destination: {
        location: {
          latLng: {
            latitude: destination.latitude,
            longitude: destination.longitude,
          },
        },
      },
      travelMode,
    };

    const response = await axios.post(GOOGLE_ROUTES_API_URL, requestBody, {
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
      },
      timeout: timeoutMs,
    });

    const route = response.data?.routes?.[0];

    if (route && typeof route.distanceMeters === "number") {
      const durationSeconds = parseDurationSeconds(route.duration, route.distanceMeters);
      return {
        distanceMeters: route.distanceMeters,
        durationSeconds,
        isFallback: false,
        status: "OK",
      };
    }

    return {
      distanceMeters: straightLineDistance,
      durationSeconds: Math.round(straightLineDistance / 7),
      isFallback: true,
      status: "ZERO_RESULTS",
      errorMessage: "No route returned by Google Routes API",
    };
  } catch (error: any) {
    const errorMsg =
      error?.response?.data?.error?.message ||
      error?.message ||
      "Unknown Google Routes API error";

    console.warn(
      `[GoogleRoutes] Road distance calculation failed for [${origin.latitude}, ${origin.longitude}] -> [${destination.latitude}, ${destination.longitude}]: ${errorMsg}. Falling back to straight-line distance.`
    );

    return {
      distanceMeters: straightLineDistance,
      durationSeconds: Math.round(straightLineDistance / 7),
      isFallback: true,
      status: "FALLBACK",
      errorMessage: errorMsg,
    };
  }
};

export const calculateRoadDistancesForCandidates = async <
  T extends { _id: any; userId?: string; phoneNumber?: string; location?: { coordinates: [number, number] } }
>(
  restaurantCoords: [number, number], // [longitude, latitude]
  candidates: T[]
): Promise<CandidateWithRoadDistance<T>[]> => {
  if (!candidates || candidates.length === 0) {
    return [];
  }

  const restaurantLat = restaurantCoords[1];
  const restaurantLng = restaurantCoords[0];

  const calculationPromises = candidates.map(async (candidate) => {
    const rawCoords = candidate.location?.coordinates;
    const riderLng = rawCoords?.[0];
    const riderLat = rawCoords?.[1];

    if (riderLat === undefined || riderLng === undefined) {
      return {
        candidate,
        roadDistanceMeters: Number.MAX_SAFE_INTEGER,
        durationSeconds: 0,
        isFallback: true,
        status: "INVALID_COORDINATES",
      };
    }

    const result = await calculateRoadDistance({
      origin: { latitude: restaurantLat, longitude: restaurantLng },
      destination: { latitude: riderLat, longitude: riderLng },
    });

    return {
      candidate,
      roadDistanceMeters: result.distanceMeters,
      durationSeconds: result.durationSeconds,
      isFallback: result.isFallback,
      status: result.status,
    };
  });

  const results = await Promise.all(calculationPromises);

  results.sort((a, b) => a.roadDistanceMeters - b.roadDistanceMeters);

  return results;
};

