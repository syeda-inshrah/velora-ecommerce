"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Cart } from "@/lib/types";
import { api } from "./api";

type Panel = "cart" | "chat" | null;
type Store = {
  cart: Cart;
  panel: Panel;
  open: (p: Exclude<Panel, null>) => void;
  /** Closes this panel only. A panel that opened in the meantime stays open. */
  close: (p: Exclude<Panel, null>) => void;
  /** Opens the chat and sends this question. */
  ask: (q: string) => void;
  pendingQuestion: string | null;
  takeQuestion: () => void;
  add: (productId: string, quantity: number) => Promise<Cart>;
  setQuantity: (productId: string, quantity: number) => Promise<Cart>;
  remove: (productId: string) => Promise<Cart>;
  refresh: () => Promise<void>;
};
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ initialCart, children }: { initialCart: Cart; children: React.ReactNode }) {
  const [cart, setCart] = useState(initialCart);
  const [panel, setPanel] = useState<Panel>(null);
  const [pendingQuestion, setQuestion] = useState<string | null>(null);
  const write = useCallback(async (method: string, body: object) => {
    const next = await api<Cart>("/api/cart/items", method, body);
    setCart(next);
    return next;
  }, []);
  // The page behind stays still while any panel is open, including when one replaces another.
  useEffect(() => {
    document.documentElement.classList.toggle("locked", panel !== null);
    return () => document.documentElement.classList.remove("locked");
  }, [panel]);
  const value = useMemo<Store>(
    () => ({
      cart, panel, pendingQuestion,
      open: setPanel,
      close: (p) => setPanel((cur) => (cur === p ? null : cur)),
      ask: (q) => { setQuestion(q); setPanel("chat"); },
      takeQuestion: () => setQuestion(null),
      add: (productId, quantity) => write("POST", { productId, quantity }),
      setQuantity: (productId, quantity) => write("PATCH", { productId, quantity }),
      remove: (productId) => write("DELETE", { productId }),
      refresh: async () => setCart(await api<Cart>("/api/cart")),
    }),
    [cart, panel, pendingQuestion, write],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore needs StoreProvider");
  return s;
}
