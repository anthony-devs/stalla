import { createContext, useContext } from "react";

export interface Me {
  user: { id: string; email: string; name: string; role: "owner" | "admin" | "developer" | "viewer"; twoFactor: boolean };
  org: { id: string; name: string; plan: string; demo: boolean };
}
export const MeCtx = createContext<{ me: Me | null; refresh: () => Promise<void> }>({ me: null, refresh: async () => {} });
export const useMe = () => useContext(MeCtx);
const RANK = { viewer: 0, developer: 1, admin: 2, owner: 3 };
export const can = (me: Me | null, role: keyof typeof RANK) => !!me && RANK[me.user.role] >= RANK[role];
