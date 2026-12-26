import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { AppProvider } from "./context/AppContext.tsx";
import "leaflet/dist/leaflet.css";
import { SocketProvider } from "./context/SocketContext.tsx";
import axios from "axios";

axios.defaults.withCredentials = true;

const apiUrl = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

const SKIP_REFRESH_PATHS = [
  "/api/auth/refresh",
  "/api/auth/login",
  "/api/auth/demo-login",
  "/api/auth/logout",
];

let refreshPromise: Promise<void> | null = null;

axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const url: string = originalRequest?.url || "";

    const shouldSkip =
      !originalRequest ||
      status !== 401 ||
      originalRequest._retry ||
      SKIP_REFRESH_PATHS.some((path) => url.includes(path));

    if (shouldSkip) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = axios
          .post(`${apiUrl}/api/auth/refresh`)
          .then(() => undefined)
          .finally(() => {
            refreshPromise = null;
          });
      }

      await refreshPromise;
      return axios(originalRequest);
    } catch {
      return Promise.reject(error);
    }
  }
);

export const authService = apiUrl;
export const restaurantService = apiUrl;
export const utilsService = apiUrl;
export const realtimeService = apiUrl;
export const riderService = apiUrl;
export const adminService = apiUrl;

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <GoogleOAuthProvider clientId={googleClientId}>
      <AppProvider>
        <SocketProvider>
          <App />
        </SocketProvider>
      </AppProvider>
    </GoogleOAuthProvider>
  </StrictMode>
);
