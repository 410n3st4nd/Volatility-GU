import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

interface MemoryDropzoneProps {
  onFileSelect: (file: File) => void;
  isLoading?: boolean;
  uploadProgress?: number | null;
}

export function MemoryDropzone({ onFileSelect, isLoading, uploadProgress }: MemoryDropzoneProps) {
  const onDrop = useCallback(
    (acceptedFiles: File[], rejectedFiles: unknown[]) => {
      if (acceptedFiles.length > 0) {
        onFileSelect(acceptedFiles[0]);
      }
    },
    [onFileSelect]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
    disabled: isLoading,
    // Accept any file — memory dumps can have any extension or MIME type
  });

  const showProgress = isLoading && uploadProgress != null;

  return (
    <div
      {...getRootProps()}
      className={cn(
        "border-2 border-dashed rounded-lg p-12 text-center transition-colors duration-200",
        isLoading ? "cursor-wait opacity-80" : "cursor-pointer hover:border-primary/50 hover:bg-sidebar-accent/50",
        isDragActive ? "border-primary bg-primary/10" : "border-border",
      )}
    >
      <input {...getInputProps()} />
      <div className="flex flex-col items-center justify-center space-y-4">
        <div className="p-4 bg-sidebar rounded-full shadow-sm">
          <UploadCloud className={cn("h-8 w-8", isDragActive ? "text-primary" : "text-muted-foreground", isLoading && "animate-pulse text-primary")} />
        </div>
        <div className="space-y-1">
          {isLoading ? (
            <>
              <p className="text-lg font-medium text-foreground">
                {showProgress ? `Uploading… ${uploadProgress}%` : "Preparing upload…"}
              </p>
              <p className="text-sm text-muted-foreground">
                Large files are split into chunks automatically
              </p>
              {showProgress && (
                <div className="mt-3 mx-auto max-w-xs">
                  <div className="w-full bg-border rounded-full h-2">
                    <div
                      className="bg-primary h-2 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-lg font-medium text-foreground">
                Drop memory image here, or click to select
              </p>
              <p className="text-sm text-muted-foreground">
                Supports any format: .raw, .mem, .dmp, .vmem, .bin, .img — no size limit
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
