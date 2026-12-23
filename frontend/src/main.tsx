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
