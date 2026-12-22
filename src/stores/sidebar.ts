import { create } from "zustand";

export interface DisplayUser {
  username: string;
}

const SIDEBAR_COLLAPSED_KEY = "drawy-sidebar-collapsed";

function readSidebarCollapsed(): boolean {
  if (import.meta.env.SSR) return false;
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

interface SidebarState {
  /** Canvas list, loading, and CRUD state live in TanStack Query. */
  isCollapsed: boolean;
  user: DisplayUser | null;
  signingOut: boolean;

  setIsCollapsed: (collapsed: boolean) => void;
  setUser: (user: DisplayUser | null) => void;
  setSigningOut: (signingOut: boolean) => void;
}

export const useSidebarStore = create<SidebarState>((set) => ({
  isCollapsed: readSidebarCollapsed(),
  user: null,
  signingOut: false,

  setIsCollapsed: (isCollapsed) => {
    if (!import.meta.env.SSR) {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isCollapsed));
    }
    set({ isCollapsed });
  },
  setUser: (user) => set({ user }),
  setSigningOut: (signingOut) => set({ signingOut }),
}));
