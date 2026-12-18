import { reportUnexpected } from "./monitoring";
import axios from "axios";
export const api = axios.create({ baseURL: "/api", timeout: 20000 });
let csrf;
export async function session() {
  const { data } = await api.get("/session");
  csrf = data.csrf;
  return data;
}
api.interceptors.request.use((config) => {
  if (config.method !== "get") config.headers["X-CSRF-TOKEN"] = csrf;
  return config;
});
export const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
export function message(error) {
  reportUnexpected(error);
  return (
    error.response?.data?.detail ||
    {
      401: "Please sign in to continue.",
      403: "Session changed. Refresh the page and try again.",
    }[error.response?.status] ||
    "Could not complete the request. Please try again."
  );
}
export function read(key, fallback) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export const imageUrl = (key) =>
  key?.length === 36 ? "/api/media/" + key : "/products/" + key + ".webp";
