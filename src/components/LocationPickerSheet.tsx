import { getAuthUser } from "@/lib/authUser";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, LocateFixed, MapPin, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AddAddressMapScreen, type PickedAddress } from "./AddAddressMapScreen";
import {
  endSearchSession,
  resolveSuggestion,
  searchPlaceSuggestions,
  type AddressSuggestion,
} from "@/lib/addressSearch";
import { PlaceSuggestionList } from "./PlaceSuggestionList";
import { addRecentPlace, clearRecentPlaces, getRecentPlaces } from "@/lib/recentSearches";
import { useT } from "@/i18n";
import {
  getCurrentCoords,
  LocationDisabledError,
  LocationPermissionError,
} from "@/lib/nativeGeolocation";
import {
  LocationHelpDialog,
  type LocationHelpKind,
} from "./LocationHelpDialog";
import { toast } from "sonner";
import { pushBackHandler } from "@/lib/backHandler";
import { ADDRESS_SELECTION_FIELDS, hasAddressCoordinates, temporaryAddress } from "@/lib/addressSelection";
import { checkCourierServiceability } from "@/lib/serviceability";


export type SavedAddress = {
  id: string;
  label: string | null;
  full_address: string;
  area: string | null;
  city: string | null;
  is_default: boolean | null;
  latitude?: number | null;
  longitude?: number | null;
};

async function fetchAddresses(): Promise<SavedAddress[]> {
  const { data: userData } = await getAuthUser();
  const uid = userData.user?.id;
  if (!uid) return [];
  const { data, error } = await supabase
    .from("addresses")
    .select(ADDRESS_SELECTION_FIELDS)
    .eq("user_id", uid)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SavedAddress[];
}

export function LocationPickerSheet({
  open,
  activeId,
  title,
  serviceCheck = "home",
  onClose,
  onSelect,
}: {
  open: boolean;
  activeId: string | null;
  /** Optional heading override (e.g. "Select pickup location"). */
  title?: string;
  serviceCheck?: "home" | "courier";
  onClose: () => void;
  onSelect: (a: SavedAddress) => void;
}) {
  const qc = useQueryClient();
  const [showMap, setShowMap] = useState(false);
  /** Where the map picker should start (search hit or GPS position). */
  const [mapPoint, setMapPoint] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const t = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [locHelp, setLocHelp] = useState<LocationHelpKind>(null);
  const [editing, setEditing] = useState<SavedAddress | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SavedAddress | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [recents, setRecents] = useState<AddressSuggestion[]>([]);
  const [checkingAddress, setCheckingAddress] = useState<string | null>(null);
  const selectSavedAddress = async (address: SavedAddress) => {
    if (checkingAddress) return;
    if (serviceCheck !== "courier") return onSelect(address);
    if (!hasAddressCoordinates(address)) {
      toast("Confirm this address on the map to add its location.");
      setEditing(address);
      return;
    }
    setCheckingAddress(address.id);
    try {
      const result = await checkCourierServiceability(address.latitude, address.longitude);
      if (!result.serviceable) {
        toast.error("Outside our parcel delivery area. Choose another location.");
        return;
      }
      onSelect(address);
    } catch {
      toast.error("Couldn't check this location. Please try again.");
    } finally {
      setCheckingAddress(null);
    }
  };
  useEffect(() => {
    if (open) setRecents(getRecentPlaces());
  }, [open]);

  const { data: addresses = [], isLoading } = useQuery({
    queryKey: ["addresses"],
    queryFn: fetchAddresses,
    enabled: open,
  });

  useEffect(() => {
    if (!open) {
      setShowMap(false);
      setEditing(null);
      setConfirmDelete(null);
      setMapPoint(null);
      setQuery("");
      setResults([]);
      setSearchError(null);
      setLocError(null);
    }
  }, [open]);

  // Native back: the map layer registers its own handler, so skip it here.
  // Otherwise back clears an active search first, then closes the sheet.
  const searchActive = query.trim().length > 0;
  useEffect(() => {
    if (!open || showMap || editing) return;
    if (confirmDelete) return pushBackHandler(() => setConfirmDelete(null));
    if (searchActive)
      return pushBackHandler(() => {
        setQuery("");
        setResults([]);
        setSearchError(null);
        (document.activeElement as HTMLElement | null)?.blur?.();
      });
    return pushBackHandler(() => onClose());
  }, [open, showMap, editing, confirmDelete, searchActive, onClose]);

  // Live place search (Geocoding API) alongside the saved-address filter.
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 3) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      endSearchSession();
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    const timer = setTimeout(() => {
      searchPlaceSuggestions(q)
        .then((r) => {
          if (cancelled) return;
          setResults(r);
          setSearchError(r.length === 0 ? t("search.noResults") : null);
        })
        .catch((e) => {
          if (cancelled) return;
          console.error("[address] search failed:", e);
          setResults([]);
          setSearchError(t("search.failed"));
        })
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open, t]);

  const handlePickSuggestion = (s: AddressSuggestion) => {
    setResolvingId(s.id);
    resolveSuggestion(s)
      .then((p) => {
        addRecentPlace(s, p.lat, p.lng);
        // Close the suggestion list as soon as a place is chosen.
        setQuery("");
        setResults([]);
        setSearchError(null);
        (document.activeElement as HTMLElement | null)?.blur?.();
        openMapAt({ lat: p.lat, lng: p.lng });
      })
      .catch((e) => {
        console.error("[address] place details failed:", e);
        toast.error(t("search.detailFailed"));
      })
      .finally(() => setResolvingId(null));
  };

  const addMutation = useMutation({
    mutationFn: async (input: PickedAddress) => {
      const { data: userData } = await getAuthUser();
      const uid = userData.user?.id;
      if (!hasAddressCoordinates(input)) throw new Error("Please confirm a valid map location.");
      if (!uid) {
        if (serviceCheck === "courier") return temporaryAddress(input, crypto.randomUUID());
        throw new Error("Please sign in to save an address.");
      }
      await supabase.from("users").upsert({ id: uid }, { onConflict: "id" });

      const { data, error } = await supabase
        .from("addresses")
        .insert({
          user_id: uid,
          label: input.label,
          full_address: input.full_address,
          area: input.area,
          city: input.city ?? undefined,
          pincode: input.pincode ?? undefined,
          latitude: input.latitude,
          longitude: input.longitude,
          is_default: addresses.length === 0,
        })
        .select(ADDRESS_SELECTION_FIELDS)
        .single();
      if (error) throw error;
      const created = data as SavedAddress;

      if (input.photo) {
        const ext = (input.photo.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${uid}/${created.id}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("address-photos")
          .upload(path, input.photo, {
            upsert: true,
            contentType: input.photo.type || "image/jpeg",
          });
        if (!upErr) {
          const { data: pub } = supabase.storage
            .from("address-photos")
            .getPublicUrl(path);
          await supabase
            .from("addresses")
            .update({ landmark_photo_url: pub.publicUrl })
            .eq("id", created.id);
        }
      }
      return created;
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["addresses"] });
      setShowMap(false);
      setMapPoint(null);
      onSelect(created);
    },
  });

  const editMutation = useMutation({
    mutationFn: async (input: PickedAddress & { id: string }) => {
      const { data: userData } = await getAuthUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Please sign in to save an address.");
      let photoUrl: string | null = null;
      if (input.photo) {
        const ext = (input.photo.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${uid}/${input.id}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("address-photos")
          .upload(path, input.photo, { upsert: true, contentType: input.photo.type || "image/jpeg" });
        if (!upErr) photoUrl = supabase.storage.from("address-photos").getPublicUrl(path).data.publicUrl;
      }
      const { error } = await supabase.rpc("customer_update_address", {
        p_address_id: input.id,
        p_label: input.label,
        p_full_address: input.full_address,
        p_area: input.area as unknown as string,
        p_city: input.city as unknown as string,
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_landmark_photo_url: photoUrl ?? undefined,
      });
      if (error) throw error;
      return {
        id: input.id, label: input.label, full_address: input.full_address, area: input.area,
        city: input.city, is_default: editing?.is_default ?? null, latitude: input.latitude, longitude: input.longitude,
      } as SavedAddress;
    },
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ["addresses"] });
      setEditing(null);
      toast.success("Address updated");
      onSelect(updated);
    },
  });

  const deleteAddress = async (a: SavedAddress) => {
    setDeleting(true);
    const { error } = await supabase.rpc("customer_delete_address", { p_address_id: a.id });
    setDeleting(false);
    if (error) {
      console.error("[address] delete failed:", error);
      toast.error("Couldn't delete this address.");
      return;
    }
    setConfirmDelete(null);
    toast.success("Address deleted");
    await qc.invalidateQueries({ queryKey: ["addresses"] });
    if (a.id === activeId) {
      const rest = addresses.filter((x) => x.id !== a.id);
      const next = rest.find((x) => x.is_default) ?? rest[0];
      if (next) onSelect(next);
    }
  };

  const openMapAt = (point: { lat: number; lng: number } | null) => {
    setMapPoint(point);
    setShowMap(true);
  };

  // Current location no longer creates a throwaway address — it opens the map
  // picker at the customer's position so the address is actually saved.
  const handleUseCurrentLocation = async () => {
    setLocError(null);
    setLocLoading(true);
    try {
      const coords = await getCurrentCoords();
      openMapAt({ lat: coords.lat, lng: coords.lng });
    } catch (e) {
      console.error("[location] current location failed:", e);
      if (e instanceof LocationPermissionError) {
        setLocError(null);
        setLocHelp("denied");
      } else if (e instanceof LocationDisabledError) {
        setLocError(null);
        setLocHelp("disabled");
      } else {
        setLocError((e as Error).message || "Could not resolve location.");
      }
    } finally {
      setLocLoading(false);
    }
  };

  if (!open) return null;

  if (editing) {
    return (
      <div className="fixed inset-0 z-50 bg-background">
        <AddAddressMapScreen
          serviceCheck={serviceCheck}
          initial={{
            id: editing.id,
            label: editing.label,
            full_address: editing.full_address,
            latitude: editing.latitude ?? null,
            longitude: editing.longitude ?? null,
          }}
          onBack={() => setEditing(null)}
          onSave={(a) => editMutation.mutate({ ...a, id: editing.id })}
          isSaving={editMutation.isPending}
          error={editMutation.error ? (editMutation.error as Error).message : null}
        />
      </div>
    );
  }

  if (showMap) {
    return (
      <div className="fixed inset-0 z-50 bg-background">
        <AddAddressMapScreen
          serviceCheck={serviceCheck}
          initialPoint={mapPoint}
          onBack={() => {
            setShowMap(false);
            setMapPoint(null);
          }}
          onSave={(a) => addMutation.mutate(a)}
          isSaving={addMutation.isPending}
          error={addMutation.error ? (addMutation.error as Error).message : null}
        />
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const filtered = q
    ? addresses.filter((a) =>
        [a.label, a.full_address, a.area, a.city]
          .filter(Boolean)
          .some((v) => (v as string).toLowerCase().includes(q)),
      )
    : addresses;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <LocationHelpDialog kind={locHelp} onClose={() => setLocHelp(null)} />
      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-6">
          <div className="w-full max-w-sm rounded-[20px] bg-card p-5 shadow-lg">
            <p className="text-base font-extrabold text-foreground">Delete this address?</p>
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{confirmDelete.full_address}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmDelete(null)} className="rounded-[14px] border border-border py-3 text-sm font-bold text-foreground">Cancel</button>
              <button disabled={deleting} onClick={() => void deleteAddress(confirmDelete)} className="rounded-[14px] bg-destructive py-3 text-sm font-bold text-destructive-foreground disabled:opacity-50">
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
      <button
        aria-label="Close"
        className="flex-1 bg-black/40"
        onClick={onClose}
      />
      <div className="mx-auto flex h-[85vh] max-h-[85vh] w-full max-w-md flex-col rounded-t-[24px] bg-card p-5 pb-[calc(var(--app-safe-bottom)+24px)] shadow-lg animate-in slide-in-from-bottom duration-200">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border" />
        <div className="mt-4 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-foreground">
            {title ?? "Select delivery location"}
          </h2>
          <button
            aria-label="Close"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-muted"
          >
            <X className="h-4 w-4 text-foreground" />
          </button>
        </div>

        <div className="mt-4">
          <button
            onClick={() => { setLocLoading(true); getCurrentCoords().then((c) => openMapAt({ lat: c.lat, lng: c.lng })).catch(() => openMapAt(null)).finally(() => setLocLoading(false)); }}
            className="flex w-full items-center gap-3 rounded-[14px] border border-dashed border-primary/60 bg-primary/5 p-3 text-left transition active:scale-[0.99]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15">
              <Plus className="h-4 w-4 text-primary" />
            </div>
            <div className="text-sm font-bold text-primary">+ Add new address</div>
          </button>
        </div>

        {/* Search */}
        <div className="mt-3 flex items-center gap-2 rounded-[14px] border border-border bg-background px-3 py-2.5">
          {searching ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <Search className="h-4 w-4 text-muted-foreground" />
          )}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search.placeholder")}
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
          )}
        </div>

        {/* Actions */}
        <div className="mt-3 space-y-2">
          <button
            onClick={handleUseCurrentLocation}
            disabled={locLoading}
            className="flex w-full items-start gap-3 rounded-[14px] border border-border bg-card p-3 text-left transition active:scale-[0.99] disabled:opacity-60"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
              {locLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              ) : (
                <LocateFixed className="h-4 w-4 text-primary" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-primary">
                Use current location
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {locError ?? "Get your exact location automatically"}
              </div>
            </div>
          </button>


        </div>

        <div className="mt-5 flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            {/* Live search results */}
            {q.length >= 3 && (
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {t("search.results")}
                </div>
                <div className="mt-2 overflow-hidden rounded-[16px] border border-border bg-card">
                  <PlaceSuggestionList
                    suggestions={results}
                    searching={searching}
                    message={searchError}
                    busyId={resolvingId}
                    onPick={handlePickSuggestion}
                  />
                </div>
              </div>
            )}

            {q.length < 3 && recents.length > 0 && (
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Recent searches</span>
                  <button type="button" className="text-xs font-semibold text-primary" onClick={() => { clearRecentPlaces(); setRecents([]); }}>
                    Clear
                  </button>
                </div>
                <div className="mt-2 overflow-hidden rounded-[16px] border border-border bg-card">
                  <PlaceSuggestionList suggestions={recents} searching={false} message={null} busyId={resolvingId} onPick={handlePickSuggestion} />
                </div>
              </div>
            )}

            {/* Saved */}
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Your saved addresses
              </div>
              <div className="mt-2 space-y-2">
                {isLoading ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Loading…
                  </p>
                ) : filtered.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    {addresses.length === 0
                      ? "No saved addresses yet"
                      : "No saved addresses match your search"}
                  </p>
                ) : (
                  filtered.map((a) => {
                    const active = a.id === activeId;
                    return (
                      <div
                        key={a.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => void selectSavedAddress(a)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void selectSavedAddress(a); } }}
                        aria-disabled={checkingAddress !== null}
                        className={`flex w-full items-start gap-3 rounded-[16px] border p-3 text-left transition ${
                          active
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card"
                        }`}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
                          {checkingAddress === a.id ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <MapPin className="h-4 w-4 text-primary" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-foreground">
                            {a.label ?? "Address"}
                            {a.area ? <span className="font-semibold text-muted-foreground"> · {a.area}</span> : null}
                          </div>
                          <div className="line-clamp-2 text-xs text-muted-foreground">
                            {a.full_address}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" aria-label="Edit address" onClick={(e) => { e.stopPropagation(); setEditing(a); }} className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
                            <Pencil className="h-3.5 w-3.5 text-foreground" />
                          </button>
                          <button type="button" aria-label="Delete address" onClick={(e) => { e.stopPropagation(); setConfirmDelete(a); }} className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </button>
                        </div>
                        {active && (
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary">
                            <Check className="h-3.5 w-3.5 text-primary-foreground" />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
