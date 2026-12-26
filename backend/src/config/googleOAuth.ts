import { google } from "googleapis";
import { env } from "./env.js";

export const createOAuth2Client = () =>
  new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    "postmessage"
  );
