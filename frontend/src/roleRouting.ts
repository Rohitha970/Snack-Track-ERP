import type { UserRole } from "./types";

export type RoleHomeTab = "overview" | "orders" | "salesman" | "production" | "reports";

export const ROLE_HOME_TAB: Record<UserRole, RoleHomeTab> = {
  owner: "overview",
  admin: "orders",
  salesman: "salesman",
  production_supervisor: "production",
  auditor: "reports",
};

export function getRoleHomeTab(role: UserRole): RoleHomeTab {
  return ROLE_HOME_TAB[role];
}
