"use client";
// Lets any screen open the crisis help panel (the red banner's "Get help now"),
// e.g. the crisis button inside a co-production meeting.
import { create } from "zustand";

export const useCrisisPanel = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
