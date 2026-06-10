import { ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_TOKEN } from "./admin-auth.shared";

const SESSION_KEY = "krishi_admin_session";

export { ADMIN_USERNAME, ADMIN_PASSWORD };

export function login(username: string, password: string): boolean {
  if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
    sessionStorage.setItem(SESSION_KEY, ADMIN_TOKEN);
    return true;
  }
  return false;
}

export function isAdminLoggedIn(): boolean {
  return sessionStorage.getItem(SESSION_KEY) === ADMIN_TOKEN;
}

export function logout(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

export function getAdminToken(): string | null {
  return isAdminLoggedIn() ? ADMIN_TOKEN : null;
}
