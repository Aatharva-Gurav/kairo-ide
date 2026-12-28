"use client";

import React, { useState, useEffect, useRef } from "react";
import { EditorDocument } from "../types";
import { useEditor } from "../store";
import {
  getFileExtension,
  revealInFileManager,
  getDetailedMetadata,
  formatBytes,
  copyToClipboard,
  DetailedMetadata,
  isImageFile,
} from "@/lib/tauri-ipc";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { HexViewer } from "./hex-viewer";
import { cn } from "@/lib/utils";
import {
  Folder,
  Copy,
  Check,
  Music,
  Binary,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Grid2x2,
  AlertCircle,
  Eye,
} from "lucide-react";

interface BinaryFileViewProps {
  document: EditorDocument;
}

export function BinaryFileView({ document }: BinaryFileViewProps) {
  return <BinaryFileViewInner key={document.id} document={document} />;
}

function BinaryFileViewInner({ document }: BinaryFileViewProps) {
  const { revealInExplorer } = useEditor();
  const ext = getFileExtension(document.path).toLowerCase();

  const isImage = isImageFile(document.path);
  const isAudio = ["mp3", "wav", "ogg", "flac", "m4a", "aac"].includes(ext);
  const isVideo = ["mp4", "webm", "mov", "mkv", "avi"].includes(ext);

  const [metadata, setMetadata] = useState<DetailedMetadata | null>(null);
  const [copied, setCopied] = useState(false);
  const [forceHex, setForceHex] = useState(false);
  const [mediaError, setMediaError] = useState(false);

  // Image viewer state
  const [imageZoom, setImageZoom] = useState<number>(1);
  const [fitToWindow, setFitToWindow] = useState<boolean>(true);
  const [showCheckerboard, setShowCheckerboard] = useState<boolean>(true);
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);

  // Audio/Video playback rate
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    getDetailedMetadata(document.path)
      .then((meta) => {
        if (isMounted) setMetadata(meta);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [document.path]);

  let mediaSrc = "";
  if (isAudio || isVideo || isImage) {
    try {
      mediaSrc = convertFileSrc(document.path);
    } catch {
      mediaSrc = `file://${document.path}`;
    }
  }

  const handleReveal = async () => {
    try {
      await revealInFileManager(document.path);
    } catch {
      revealInExplorer(document.path);
    }
  };

  const handleCopyPath = async () => {
    await copyToClipboard(document.path);
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
  };

  if (forceHex && (isAudio || isVideo || isImage)) {
    return (
      <div className="flex flex-1 flex-col h-full w-full overflow-hidden">
        <div className="flex items-center justify-between px-3 py-1 border-b border-border/70 bg-muted/30 text-xs shrink-0">
          <span className="text-[11px] font-mono text-muted-foreground">
            Hex Inspection Mode — {document.title}
          </span>
          <Button
            size="xs"
            variant="outline"
            onClick={() => setForceHex(false)}
            className="h-6 cursor-pointer gap-1 text-[11px]"
          >
            <Eye className="size-3" />
            Back to Media Preview
          </Button>
        </div>
        <HexViewer key={document.id} document={document} />
      </div>
    );
  }

  const renderMediaError = (kindLabel: string) => (
    <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
      <div className="max-w-sm rounded-xl border border-border/80 bg-card/70 p-5 shadow-lg flex flex-col items-center gap-3">
        <AlertCircle className="size-7 text-amber-500" />
        <div>
          <h3 className="text-sm font-semibold text-foreground">Unable to preview {kindLabel}</h3>
          <p className="text-xs text-muted-foreground mt-1">
            The file may be corrupted, empty, or use an unsupported codec.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => setForceHex(true)} className="cursor-pointer gap-1">
            <Binary className="size-3" />
            Open in Hex Viewer
          </Button>
          <Button size="xs" variant="outline" onClick={handleReveal} className="cursor-pointer gap-1">
            <Folder className="size-3" />
            Reveal
          </Button>
        </div>
      </div>
    </div>
  );

  // 1. AUDIO PLAYER
  if (isAudio) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 select-none bg-background">
        {mediaError ? (
          renderMediaError("audio")
        ) : (
          <div className="w-full max-w-md rounded-2xl border border-border/80 bg-card/60 p-6 shadow-xl backdrop-blur-md flex flex-col items-center gap-4">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 shadow-xs">
              <Music className="size-8" />
            </div>
            <div className="text-center">
              <h3 className="text-base font-semibold text-foreground tracking-tight">
                {document.title}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                {metadata?.size ? formatBytes(metadata.size) : "Audio File"}
              </p>
            </div>

            <audio
              ref={audioRef}
              controls
              className="w-full mt-2"
              src={mediaSrc}
              onError={() => setMediaError(true)}
            >
              Your browser does not support the audio element.
            </audio>

            <div className="flex items-center gap-1 text-[11px] font-mono text-muted-foreground">
              <span className="mr-1">Speed:</span>
              {[0.5, 1, 1.25, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={cn(
                    "px-1.5 py-0.5 rounded cursor-pointer transition-colors",
                    playbackRate === rate
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "hover:bg-accent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {rate}x
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 mt-1 w-full justify-center flex-wrap">
              <Button size="xs" variant="outline" onClick={handleCopyPath} className="cursor-pointer gap-1">
                {copied ? <Check className="size-3 text-green-500" /> : <Copy className="size-3" />}
                {copied ? "Copied" : "Copy Path"}
              </Button>
              <Button size="xs" variant="outline" onClick={() => setForceHex(true)} className="cursor-pointer gap-1">
                <Binary className="size-3" />
                View Hex
              </Button>
              <Button size="xs" variant="outline" onClick={handleReveal} className="cursor-pointer gap-1">
                <Folder className="size-3" />
                Reveal
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. VIDEO PLAYER
  if (isVideo) {
    return (
      <div className="flex flex-1 flex-col h-full w-full bg-background select-none overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 border-b border-border/70 bg-card/40 backdrop-blur-xs text-xs z-10 shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-muted-foreground uppercase px-2 py-0.5 rounded bg-muted/50 border border-border/50 font-semibold">
              {ext || "VIDEO"}
            </span>
            <span className="font-medium text-foreground truncate max-w-[240px]">
              {document.title}
            </span>
            {metadata?.size !== undefined && (
              <span className="text-muted-foreground/70 font-mono text-[11px]">
                ({formatBytes(metadata.size)})
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-0.5 rounded border border-border/60 bg-background/60 p-0.5 text-[10px] font-mono">
              {[0.5, 1, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={cn(
                    "px-1.5 py-0.5 rounded cursor-pointer transition-colors",
                    playbackRate === rate
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {rate}x
                </button>
              ))}
            </div>
            <Button size="xs" variant="outline" onClick={() => setForceHex(true)} className="cursor-pointer gap-1 text-[11px]">
              <Binary className="size-3" />
              View Hex
            </Button>
            <Button size="xs" variant="outline" onClick={handleCopyPath} className="cursor-pointer gap-1 text-[11px]">
              {copied ? <Check className="size-3 text-green-500" /> : <Copy className="size-3" />}
              {copied ? "Copied" : "Copy Path"}
            </Button>
            <Button size="xs" variant="outline" onClick={handleReveal} className="cursor-pointer gap-1 text-[11px]">
              <Folder className="size-3" />
              Reveal
            </Button>
          </div>
        </div>

        {mediaError ? (
          renderMediaError("video")
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 bg-black/60 overflow-hidden">
            <video
              ref={videoRef}
              controls
              className="max-h-[80vh] max-w-full rounded-xl shadow-2xl border border-white/10"
              src={mediaSrc}
              onError={() => setMediaError(true)}
            >
              Your browser does not support the video tag.
            </video>
          </div>
        )}
      </div>
    );
  }

  // 2b. IMAGE VIEWER
  if (isImage) {
    const zoomPercent = Math.round(imageZoom * 100);
    const adjustZoom = (delta: number) => {
      setFitToWindow(false);
      setImageZoom((z) => Math.max(0.1, Math.min(8, Number((z + delta).toFixed(2)))));
    };

    return (
      <div className="flex flex-1 flex-col h-full w-full bg-background select-none overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 border-b border-border/70 bg-card/40 backdrop-blur-xs text-xs z-10 shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-muted-foreground uppercase px-2 py-0.5 rounded bg-muted/50 border border-border/50 font-semibold">
              {ext || "IMAGE"}
            </span>
            <span className="font-medium text-foreground truncate max-w-[200px]">
              {document.title}
            </span>
            {imageDimensions && (
              <span className="text-muted-foreground font-mono text-[11px]">
                {imageDimensions.width} × {imageDimensions.height}
              </span>
            )}
            {metadata?.size !== undefined && (
              <span className="text-muted-foreground/70 font-mono text-[11px]">
                ({formatBytes(metadata.size)})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-0.5 rounded border border-border/60 bg-background/60 p-0.5">
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => adjustZoom(-0.25)}
                title="Zoom Out"
                className="size-5 cursor-pointer"
              >
                <ZoomOut className="size-3" />
              </Button>
              <button
                type="button"
                onClick={() => {
                  setFitToWindow((f) => !f);
                  setImageZoom(1);
                }}
                title="Toggle Fit to Window / 100%"
                className="px-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {fitToWindow ? "Fit" : `${zoomPercent}%`}
              </button>
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => adjustZoom(0.25)}
                title="Zoom In"
                className="size-5 cursor-pointer"
              >
                <ZoomIn className="size-3" />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => {
                  setFitToWindow(true);
                  setImageZoom(1);
                }}
                title="Reset Zoom"
                className="size-5 cursor-pointer"
              >
                <RotateCcw className="size-3" />
              </Button>
            </div>

            <Button
              size="icon-xs"
              variant={showCheckerboard ? "secondary" : "ghost"}
              onClick={() => setShowCheckerboard((c) => !c)}
              title="Toggle transparency grid"
              className="size-6 cursor-pointer"
            >
              <Grid2x2 className="size-3.5" />
            </Button>

            <Button size="xs" variant="outline" onClick={() => setForceHex(true)} className="cursor-pointer gap-1 text-[11px]">
              <Binary className="size-3" />
              View Hex
            </Button>
            <Button size="xs" variant="outline" onClick={handleCopyPath} className="cursor-pointer gap-1 text-[11px]">
              {copied ? <Check className="size-3 text-green-500" /> : <Copy className="size-3" />}
              {copied ? "Copied" : "Copy Path"}
            </Button>
            <Button size="xs" variant="outline" onClick={handleReveal} className="cursor-pointer gap-1 text-[11px]">
              <Folder className="size-3" />
              Reveal
            </Button>
          </div>
        </div>

        {mediaError ? (
          renderMediaError("image")
        ) : (
          <div
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                adjustZoom(e.deltaY < 0 ? 0.15 : -0.15);
              }
            }}
            className={cn(
              "flex flex-1 items-center justify-center p-6 overflow-auto",
              showCheckerboard
                ? "bg-[radial-gradient(#80808025_1px,transparent_1px)] [background-size:16px_16px]"
                : "bg-muted/20"
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mediaSrc}
              alt={document.title}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                }
              }}
              onError={() => setMediaError(true)}
              style={
                fitToWindow
                  ? undefined
                  : {
                      transform: `scale(${imageZoom})`,
                      transformOrigin: "center center",
                    }
              }
              className={cn(
                "rounded-lg shadow-xl border border-border/60 transition-transform duration-100",
                fitToWindow ? "max-h-[80vh] max-w-full object-contain" : "max-w-none"
              )}
            />
          </div>
        )}
      </div>
    );
  }

  // 3. GENERAL BINARY, ARCHIVE, EXECUTABLE, OR OVERSIZED FILE HEX VIEWER
  return <HexViewer key={document.id} document={document} />;
}
