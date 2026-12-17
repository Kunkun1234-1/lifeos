import { create } from "zustand";
import type { EnergyReceipt } from "@lifeos/contracts/energy";

export const useEnergyEvents = create<{
  queue: EnergyReceipt[];
  diagnosis: number;
  heavyScheduled: number;
  receive: (receipt?: EnergyReceipt | null) => void;
  dismiss: () => void;
}>((set) => ({
  queue: [], diagnosis: 0, heavyScheduled: 0,
  receive: receipt => {
    if (!receipt) return;
    set(s => ({
      queue: receipt.core ? [...s.queue, receipt] : s.queue,
      diagnosis: receipt.redLine ? Date.now() : s.diagnosis,
    }));
  },
  dismiss: () => set(s => ({ queue: s.queue.slice(1) })),
}));
