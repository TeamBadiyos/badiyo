import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCustomerCityId } from "@/lib/customerCity";
import { isServiceVisible, visibleTabs, type AppVisibility } from "./appVisibilityRules";

const CACHE_KEY = "bdy_app_visibility";

function readCache(): AppVisibility | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as AppVisibility) : undefined;
  } catch { return undefined; }
}

/** Command Center service status + "Show Contest in Rewards", read on app open. */
async function fetchVisibility(): Promise<AppVisibility> {
  const { data, error } = await supabase.rpc("app_visibility_settings" as never);
  if (error) throw error;
  const d = (data ?? {}) as Partial<AppVisibility>;
  const vis: AppVisibility = {
    show_contest_in_rewards: Boolean(d.show_contest_in_rewards),
    services: Array.isArray(d.services) ? d.services : [],
  };
  try { window.localStorage.setItem(CACHE_KEY, JSON.stringify(vis)); } catch { /* ignore */ }
  return vis;
}

async function fetchCityNames(): Promise<Record<string, string>> {
  const { data } = await supabase.from("cities").select("id, name");
  const map: Record<string, string> = {};
  for (const r of data ?? []) map[r.id] = r.name;
  return map;
}

export function useAppVisibility() {
  const cityId = useCustomerCityId();
  const vis = useQuery({
    queryKey: ["app_visibility"],
    queryFn: fetchVisibility,
    initialData: readCache,
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
  const cities = useQuery({ queryKey: ["city_names"], queryFn: fetchCityNames, staleTime: 30 * 60_000 });
  const cityName = cityId ? cities.data?.[cityId] ?? null : null;
  const data = vis.data ?? null;
  return {
    loaded: !!data,
    showContest: data ? data.show_contest_in_rewards : false,
    tabs: visibleTabs(data, cityName),
    isVisible: (key: string) => isServiceVisible(data, key, cityName),
  };
}
