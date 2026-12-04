import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";

export type PagedResult<T> = {
  items: T[];
  lastPage: number;
  total?: number | null;
};

/**
 * "initial": spinner, list cleared (first load / filter change).
 * "refresh": pull to refresh. "quiet": focus / signal, no spinner.
 */
export type PagedLoadMode = "initial" | "refresh" | "quiet";

function mergeUnique<T>(
  prev: T[],
  next: T[],
  getKey: (item: T) => string | number,
): T[] {
  const seen = new Set(prev.map(getKey));
  const out = [...prev];
  for (const item of next) {
    const key = getKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Page-number list (the affiliate endpoints use `page` + `pagination`).
 * `fetchPage` must be stable (useCallback): a new one (filter / search
 * change) reloads from page 1. Stale answers are dropped by request id.
 */
export function usePagedList<T>({
  fetchPage,
  getKey,
  enabled = true,
  refreshOnFocus = true,
  onRefreshError,
  logLabel,
}: {
  fetchPage: (page: number) => Promise<PagedResult<T>>;
  getKey: (item: T) => string | number;
  enabled?: boolean;
  refreshOnFocus?: boolean;
  /** Pull to refresh failed while the list already shows items. */
  onRefreshError?: (err: unknown) => void;
  logLabel: string;
}) {
  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const requestRef = useRef(0);
  const pageRef = useRef(1);
  pageRef.current = page;
  const loadingMoreRef = useRef(false);
  const hasItemsRef = useRef(false);
  hasItemsRef.current = items.length > 0;
  const onRefreshErrorRef = useRef(onRefreshError);
  onRefreshErrorRef.current = onRefreshError;

  const reload = useCallback(
    async (mode: PagedLoadMode = "quiet") => {
      if (!enabled) return;
      const request = ++requestRef.current;
      if (mode === "refresh") {
        setRefreshing(true);
      } else if (mode === "initial") {
        setLoading(true);
        setLoaded(false);
        setItems([]);
        setPage(1);
        setLastPage(1);
      }
      setError(null);
      try {
        const result = await fetchPage(1);
        if (request !== requestRef.current) return;
        const fresh = mergeUnique([], result.items, getKey);
        const loadedPages = pageRef.current;
        if (mode === "quiet" && loadedPages > 1) {
          // Quiet refresh past page 1: reload every page already shown, so
          // the list keeps its length (no scroll jump) and an item pushed
          // down or moved between pages is never lost or shown twice
          let all = fresh;
          let last = Math.max(1, result.lastPage || 1);
          let total = result.total ?? null;
          const upTo = Math.min(loadedPages, last);
          for (let p = 2; p <= upTo; p += 1) {
            const next = await fetchPage(p);
            if (request !== requestRef.current) return;
            all = mergeUnique(all, next.items, getKey);
            last = Math.max(1, next.lastPage || last);
            if (next.total != null) total = next.total;
          }
          setItems(all);
          setPage(Math.max(1, upTo));
          setLastPage(Math.max(upTo, last));
          setTotal(total);
          setLoaded(true);
          return;
        } else {
          setItems(fresh);
          setPage(1);
          setLastPage(Math.max(1, result.lastPage || 1));
        }
        setTotal(result.total ?? null);
        setLoaded(true);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.warn(`${logLabel} failed:`, err);
        if (mode !== "initial" && hasItemsRef.current) {
          if (mode === "refresh") onRefreshErrorRef.current?.(err);
        } else {
          setError(err);
        }
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [enabled, fetchPage, getKey, logLabel],
  );

  const loadMore = useCallback(async () => {
    if (
      !enabled ||
      loadingMoreRef.current ||
      loading ||
      refreshing ||
      !loaded ||
      page >= lastPage
    ) {
      return;
    }
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const result = await fetchPage(nextPage);
      if (request !== requestRef.current) return;
      setItems((prev) => mergeUnique(prev, result.items, getKey));
      setPage(nextPage);
      setLastPage(Math.max(nextPage, result.lastPage || nextPage));
      if (result.total != null) setTotal(result.total);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn(`${logLabel} next page failed:`, err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [enabled, fetchPage, getKey, lastPage, loaded, loading, logLabel, page, refreshing]);

  // First load, and again from page 1 whenever the query changes
  useEffect(() => {
    void reload("initial");
  }, [reload]);

  // Quiet refresh when coming back to the screen (not on the first focus)
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const focusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      if (refreshOnFocus) void reloadRef.current("quiet");
    }, [refreshOnFocus]),
  );

  return {
    items,
    setItems,
    total,
    loaded,
    loading,
    error,
    refreshing,
    loadingMore,
    hasMore: page < lastPage,
    reload,
    loadMore,
  };
}
