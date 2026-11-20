"use client";

import { useCallback, useEffect, useState } from "react";
import { getProjectRepository, type ProjectListItem, type ProjectQuery } from "@/lib/persistence";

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
