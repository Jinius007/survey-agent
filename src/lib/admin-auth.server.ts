import { ADMIN_TOKEN } from "./admin-auth.shared";

export function isValidAdminToken(token: string | null | undefined): boolean {
  return token === ADMIN_TOKEN;
}
