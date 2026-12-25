import { useEffect, useState } from "react";
import { getMarket, setMarket, type Market } from "@/services/market";

/** Current market selection; re-renders when the switch changes. */
export function useMarket(): [Market, (m: Market) => void] {
  const [market, setLocal] = useState<Market>(() => getMarket());
  useEffect(() => {
    const update = () => setLocal(getMarket());
    update();
    window.addEventListener("daytrader-market", update);
    return () => window.removeEventListener("daytrader-market", update);
  }, []);
  return [market, setMarket];
}
