import type { LoginPayload, RegisterPayload, User } from "../types/api";
import { api } from "./http";

export function fetchMe(): Promise<{ user: User | null }> {
  return api.get("/api/auth/me");
}

export function login(payload: LoginPayload): Promise<{ user: User }> {
  return api.post("/api/auth/login", payload);
}

export function register(payload: RegisterPayload): Promise<{ user: User }> {
  return api.post("/api/auth/register", payload);
}

export function logout(): Promise<void> {
  return api.post("/api/auth/logout");
}
