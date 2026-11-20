"use client";

import { useCallback, useEffect, useState } from "react";
import { getProjectRepository, getThumbnailRepository, type ProjectListItem, type ProjectQuery } from "@/lib/persistence";

export type ProjectsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: ProjectListItem[] };

export function useProjects(query: ProjectQuery) {
  const [state, setState] = useState<ProjectsState>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const { search, kind } = query;

  useEffect(() => {
    let cancelled = false;
    getProjectRepository()
      .list({ search, kind })
      .then((items) => !cancelled && setState({ status: "ready", items }))
      .catch(
        (e: unknown) =>
          !cancelled &&
          setState({ status: "error", message: e instanceof Error ? e.message : "Could not load projects." }),
      );
    return () => {
      cancelled = true;
    };
  }, [search, kind, version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  return { state, refresh };
}

/** Preview images (data URLs) for the listed projects. Missing previews are simply absent from the map. */
export function useThumbnails(items: readonly ProjectListItem[]): ReadonlyMap<string, string> {
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, string>>(new Map());
  const key = items.map((i) => `${i.id}:${i.updatedAt}`).join("|");

  useEffect(() => {
    let cancelled = false;
    getThumbnailRepository()
      .getMany(items.map((i) => i.id))
      .then((map) => !cancelled && setThumbs(map))
      .catch(() => undefined); // previews are optional
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the relevant parts of `items`
  }, [key]);

  return thumbs;
}
