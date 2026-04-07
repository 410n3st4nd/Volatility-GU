import { useLocation } from "wouter";
import { AppLayout } from "@/components/layout/AppLayout";
import { MemoryDropzone } from "@/components/MemoryDropzone";
import { 
  useListSessions, 
  useCreateSession,
  getListSessionsQueryKey 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { 
  Card, 
  CardContent
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Terminal, Clock, HardDrive, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDeleteSession } from "@workspace/api-client-react";
import { toast } from "sonner";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

const CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB per chunk

async function uploadChunked(
  sessionId: number,
  file: File,
  onProgress: (pct: number) => void,
): Promise<{ profile: string | null; profileSuggestions: string[] }> {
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

    const res = await fetch(`/api/sessions/${sessionId}/upload-chunk`, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message ?? `Chunk ${i} upload failed`);
    }

    onProgress(Math.round(((i + 1) / totalChunks) * 90));
  }

  // Finalize
  const finalRes = await fetch(`/api/sessions/${sessionId}/upload-finalize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: file.name, totalChunks }),
  });

  if (!finalRes.ok) {
    const err = await finalRes.json().catch(() => ({}));
    throw new Error(err.message ?? "Failed to finalize upload");
  }

  onProgress(100);
  const result = await finalRes.json();
  return {
    profile: result.profile ?? null,
    profileSuggestions: result.profileSuggestions ?? [],
  };
}

export default function Home() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const { data: sessions, isLoading: isLoadingSessions } = useListSessions();
  const createSession = useCreateSession();
  const deleteSession = useDeleteSession();

  const handleFileSelect = async (file: File) => {
    try {
      setIsUploading(true);
      setUploadProgress(0);

      // 1. Create session
      const sessionName = file.name.replace(/\.[^/.]+$/, "") + ` - ${format(new Date(), 'MMM d, HH:mm')}`;
      const session = await createSession.mutateAsync({ data: { name: sessionName } });

      // 2. Upload in chunks with progress
      await uploadChunked(session.id, file, setUploadProgress);

      toast.success("Memory image uploaded successfully");
      queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
      setLocation(`/session/${session.id}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Upload failed: ${msg}`);
      console.error(error);
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const handleDelete = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteSession.mutateAsync({ id });
      toast.success("Session deleted");
      queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
    } catch {
      toast.error("Failed to delete session");
    }
  };

  return (
    <AppLayout>
      <div className="p-8 max-w-6xl mx-auto w-full space-y-8">
        
        <div>
          <h1 className="text-3xl font-bold tracking-tight mb-2">Forensics Dashboard</h1>
          <p className="text-muted-foreground">Manage your memory analysis sessions and create new ones.</p>
        </div>

        <div className="space-y-4">
          <h2 className="text-xl font-semibold">New Analysis</h2>
          <MemoryDropzone
            onFileSelect={handleFileSelect}
            isLoading={isUploading}
            uploadProgress={uploadProgress}
          />
        </div>

        <div className="space-y-4 mt-12">
          <h2 className="text-xl font-semibold">Recent Sessions</h2>
          
          {isLoadingSessions ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <Skeleton key={i} className="h-24 w-full bg-sidebar" />
              ))}
            </div>
          ) : sessions?.length === 0 ? (
            <div className="text-center p-12 border border-dashed rounded-lg text-muted-foreground">
              <HardDrive className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No active sessions found.</p>
              <p className="text-sm mt-1">Upload a memory dump above to get started.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {sessions?.map(session => (
                <Card 
                  key={session.id} 
                  className="cursor-pointer hover:border-primary/50 transition-colors"
                  onClick={() => setLocation(`/session/${session.id}`)}
                >
                  <CardContent className="p-6 flex items-center justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-lg">{session.name}</h3>
                        <Badge variant={
                          session.status === 'error' ? 'destructive' :
                          session.status === 'ready' || session.status === 'analyzing' ? 'default' : 'secondary'
                        }>
                          {session.status}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <HardDrive className="h-3 w-3" />
                          {session.fileName || 'No file'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Terminal className="h-3 w-3" />
                          {session.profile || 'Profile not detected'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {format(new Date(session.createdAt), 'MMM d, yyyy HH:mm')}
                        </span>
                      </div>
                    </div>
                    <div>
                      <Button variant="ghost" size="icon" onClick={(e) => handleDelete(session.id, e)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
