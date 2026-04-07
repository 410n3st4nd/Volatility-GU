import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
  type QueryKey,
} from "@tanstack/react-query";
import { apiFetch, getApiBase } from "./apiBase";

export interface Session {
  id: number;
  name: string;
  fileName: string | null;
  filePath: string | null;
  profile: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface PluginParam {
  name: string;
  flag: string;
  description: string;
  required: boolean;
  default: string | null;
}

export interface PluginInfo {
  name: string;
  category: string;
  description: string;
  usage: string;
  parameters: PluginParam[];
  outputType: "table" | "text" | "list" | "tree";
  os: string[];
}

export interface PluginRun {
  id: number;
  sessionId: number;
  pluginName: string;
  category: string;
  profile: string | null;
  args: string | null;
  status: string;
  output: string | null;
  parsedOutput: string | null;
  durationMs: number | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TimelineEvent {
  id: number;
  sessionId: number;
  timestamp: string | null;
  eventType: string;
  description: string;
  source: string;
  data: string | null;
}

export interface SessionSummary {
  sessionId: number;
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  pluginsByCategory: Record<string, number>;
  profile: string | null;
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { message?: string }).message ?? `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const getListSessionsQueryKey = (): QueryKey => ["sessions"];
export const getGetSessionQueryKey = (id: number): QueryKey => ["session", id];
export const getListRunsQueryKey = (sessionId: number): QueryKey => ["runs", sessionId];
export const getGetRunQueryKey = (sessionId: number, runId: number): QueryKey => [
  "run",
  sessionId,
  runId,
];
export const getGetSessionSummaryQueryKey = (id: number): QueryKey => ["session-summary", id];
export const getGetTimelineQueryKey = (id: number): QueryKey => ["timeline", id];

export function useListSessions(opts?: Partial<UseQueryOptions<Session[]>>) {
  return useQuery<Session[]>({
    queryKey: getListSessionsQueryKey(),
    queryFn: () => json<Session[]>("/api/sessions"),
    ...opts,
  });
}

export function useGetSession(id: number, opts?: Partial<UseQueryOptions<Session>>) {
  return useQuery<Session>({
    queryKey: getGetSessionQueryKey(id),
    queryFn: () => json<Session>(`/api/sessions/${id}`),
    enabled: !!id,
    ...opts,
  });
}

export function useCreateSession() {
  const queryClient = useQueryClient();
  return useMutation<Session, Error, { name: string }>({
    mutationFn: (body) =>
      json<Session>("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
    },
  });
}

export function useDeleteSession() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: async (id) => {
      await apiFetch(`/api/sessions/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
    },
  });
}

export function useDetectProfile() {
  const queryClient = useQueryClient();
  return useMutation<
    { profile: string | null; suggestions: string[]; confidence: string | null },
    Error,
    { id: number }
  >({
    mutationFn: ({ id }) =>
      json(`/api/sessions/${id}/profile`, { method: "POST" }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(vars.id) });
    },
  });
}

export function useGetSessionSummary(
  id: number,
  opts?: Partial<UseQueryOptions<SessionSummary>>,
) {
  return useQuery<SessionSummary>({
    queryKey: getGetSessionSummaryQueryKey(id),
    queryFn: () => json<SessionSummary>(`/api/sessions/${id}/summary`),
    enabled: !!id,
    ...opts,
  });
}

export function useListPlugins(opts?: Partial<UseQueryOptions<PluginInfo[]>>) {
  return useQuery<PluginInfo[]>({
    queryKey: ["plugins"],
    queryFn: () => json<PluginInfo[]>("/api/plugins"),
    staleTime: Infinity,
    ...opts,
  });
}

export function useListRuns(sessionId: number, opts?: Partial<UseQueryOptions<PluginRun[]>>) {
  return useQuery<PluginRun[]>({
    queryKey: getListRunsQueryKey(sessionId),
    queryFn: () => json<PluginRun[]>(`/api/sessions/${sessionId}/runs`),
    enabled: !!sessionId,
    ...opts,
  });
}

export function useRunPlugin() {
  const queryClient = useQueryClient();
  return useMutation<
    PluginRun,
    Error,
    { id: number; body: { pluginName: string; profile?: string | null; args?: string | null } }
  >({
    mutationFn: ({ id, body }) =>
      json<PluginRun>(`/api/sessions/${id}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: getListRunsQueryKey(vars.id) });
      queryClient.invalidateQueries({ queryKey: getGetSessionSummaryQueryKey(vars.id) });
    },
  });
}

export function useGetRun(
  sessionId: number,
  runId: number,
  opts?: Partial<UseQueryOptions<PluginRun>>,
) {
  return useQuery<PluginRun>({
    queryKey: getGetRunQueryKey(sessionId, runId),
    queryFn: () => json<PluginRun>(`/api/sessions/${sessionId}/runs/${runId}`),
    enabled: !!sessionId && !!runId,
    ...opts,
  });
}

export function useGetTimeline(
  sessionId: number,
  opts?: Partial<UseQueryOptions<TimelineEvent[]>>,
) {
  return useQuery<TimelineEvent[]>({
    queryKey: getGetTimelineQueryKey(sessionId),
    queryFn: () => json<TimelineEvent[]>(`/api/sessions/${sessionId}/timeline`),
    enabled: !!sessionId,
    ...opts,
  });
}

export const CHUNK_SIZE = 10 * 1024 * 1024;

export async function uploadChunked(
  sessionId: number,
  file: File,
  onProgress: (pct: number) => void,
): Promise<{ profile: string | null; profileSuggestions: string[] }> {
  const base = getApiBase();
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const blob = file.slice(start, end);

    const formData = new FormData();
    formData.append("chunk", blob, file.name);
    formData.append("chunkIndex", String(i));
    formData.append("totalChunks", String(totalChunks));
    formData.append("fileName", file.name);

    const res = await fetch(`${base}/api/sessions/${sessionId}/upload-chunk`, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { message?: string }).message ?? `Chunk ${i} upload failed`);
    }

    onProgress(Math.round(((i + 1) / totalChunks) * 90));
  }

  const finalRes = await fetch(`${base}/api/sessions/${sessionId}/upload-finalize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: file.name, totalChunks }),
  });

  if (!finalRes.ok) {
    const err = await finalRes.json().catch(() => ({}));
    throw new Error((err as { message?: string }).message ?? "Failed to finalize upload");
  }

  onProgress(100);
  const result = (await finalRes.json()) as { profile?: string | null; profileSuggestions?: string[] };
  return {
    profile: result.profile ?? null,
    profileSuggestions: result.profileSuggestions ?? [],
  };
}
