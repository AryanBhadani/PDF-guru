"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Loader2, RotateCcw, Check, X, Scan, RotateCw as RotateIcon } from "lucide-react";
import { toast } from "sonner";
import {
  type Quad,
  type ScannerFilterType,
  detectDocumentQuad,
  getDefaultQuad,
  warpPerspective,
  applyScannerFilter,
  canvasToJpegFile,
  distance,
} from "@/lib/scanner-cv";
import { imageToCanvas } from "@/lib/image";

interface DocumentScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (processedFile: File, scanData: { corners: { x: number; y: number }[]; perspectiveTransformed: boolean; enhancement: ScannerFilterType }) => void;
  imageUrl: string;
  originalFile: File;
}

export function DocumentScannerModal({
  isOpen,
  onClose,
  onApply,
  imageUrl,
  originalFile,
}: DocumentScannerModalProps) {
  const [loading, setLoading] = useState(false);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [detectedQuad, setDetectedQuad] = useState<Quad | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<ScannerFilterType>("document");
  const [draggedCorner, setDraggedCorner] = useState<keyof Quad | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Load image and detect document on open
  useEffect(() => {
    if (isOpen && imageUrl) {
      const loadImage = async () => {
        setLoading(true);
        try {
          const canvas = await imageToCanvas(originalFile);
          rawCanvasRef.current = canvas;
          
          // Auto-detect document
          const result = detectDocumentQuad(canvas, "docs");
          const finalQuad = result.detected ? result.quad : getDefaultQuad(canvas.width, canvas.height, "docs");
          
          setDetectedQuad(finalQuad);
          setQuad({ ...finalQuad });
          
          // Generate initial preview
          const warped = warpPerspective(canvas, finalQuad, "docs");
          const filtered = applyScannerFilter(warped, selectedFilter);
          setPreviewUrl(filtered.toDataURL("image/jpeg", 0.7));
        } catch (error) {
          console.error("Failed to load image:", error);
          toast.error("Failed to load image for scanning");
        } finally {
          setLoading(false);
        }
      };
      void loadImage();
    }
  }, [isOpen, imageUrl, originalFile, selectedFilter]);

  // Update preview when quad or filter changes
  useEffect(() => {
    if (rawCanvasRef.current && quad) {
      const updatePreview = async () => {
        try {
          const warped = warpPerspective(rawCanvasRef.current!, quad, "docs");
          const filtered = applyScannerFilter(warped, selectedFilter);
          setPreviewUrl(filtered.toDataURL("image/jpeg", 0.7));
        } catch (error) {
          console.error("Failed to update preview:", error);
        }
      };
      void updatePreview();
    }
  }, [quad, selectedFilter]);

  const handleAutoDetect = () => {
    if (rawCanvasRef.current && detectedQuad) {
      setQuad({ ...detectedQuad });
      toast.info("Auto-detected document boundaries");
    }
  };

  const handleReset = () => {
    if (rawCanvasRef.current) {
      const defaultQuad = getDefaultQuad(rawCanvasRef.current.width, rawCanvasRef.current.height, "docs");
      setQuad(defaultQuad);
    }
  };

  const handleRotate = () => {
    if (!rawCanvasRef.current || !quad) return;
    const oldW = rawCanvasRef.current.width;
    const oldH = rawCanvasRef.current.height;

    const newCanvas = document.createElement("canvas");
    newCanvas.width = oldH;
    newCanvas.height = oldW;
    const ctx = newCanvas.getContext("2d");
    if (!ctx) return;
    ctx.translate(oldH / 2, oldW / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(rawCanvasRef.current, -oldW / 2, -oldH / 2);

    // Rotate points 90 deg clockwise: (x, y) -> (oldH - y, x)
    const rotPt = (p: { x: number; y: number }) => ({
      x: Math.max(0, Math.min(oldH, Math.round(oldH - p.y))),
      y: Math.max(0, Math.min(oldW, Math.round(p.x))),
    });

    const newQuad: Quad = {
      tl: rotPt(quad.bl),
      tr: rotPt(quad.tl),
      br: rotPt(quad.tr),
      bl: rotPt(quad.br),
    };

    rawCanvasRef.current = newCanvas;
    setQuad(newQuad);
    if (detectedQuad) {
      setDetectedQuad({
        tl: rotPt(detectedQuad.bl),
        tr: rotPt(detectedQuad.tl),
        br: rotPt(detectedQuad.tr),
        bl: rotPt(detectedQuad.br),
      });
    }
  };

  const handleApply = async () => {
    if (!rawCanvasRef.current || !quad || !previewUrl) return;
    
    setLoading(true);
    try {
      const warped = warpPerspective(rawCanvasRef.current, quad, "docs");
      const filtered = applyScannerFilter(warped, selectedFilter);
      const file = await canvasToJpegFile(filtered, originalFile.name, 0.92);
      
      onApply(file, {
        corners: [quad.tl, quad.tr, quad.br, quad.bl],
        perspectiveTransformed: true,
        enhancement: selectedFilter,
      });
    } catch (error) {
      console.error("Failed to apply scan:", error);
      toast.error("Failed to apply scan");
    } finally {
      setLoading(false);
    }
  };

  // Handle corner drag
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!rawCanvasRef.current || !quad) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    const displayW = canvas.clientWidth || 360;
    const displayH = canvas.clientHeight || 480;
    const rawW = rawCanvasRef.current.width;
    const rawH = rawCanvasRef.current.height;

    const scale = Math.min(displayW / rawW, displayH / rawH);
    const offsetX = (displayW - rawW * scale) / 2;
    const offsetY = (displayH - rawH * scale) / 2;

    const toScreen = (p: { x: number; y: number }) => ({
      x: offsetX + p.x * scale,
      y: offsetY + p.y * scale,
    });

    const corners: Array<keyof Quad> = ["tl", "tr", "br", "bl"];
    let closestKey: keyof Quad | null = null;
    let minDist = 48;

    for (const key of corners) {
      const sp = toScreen(quad[key]);
      const d = distance(sp, { x: clientX, y: clientY });
      if (d < minDist) {
        minDist = d;
        closestKey = key;
      }
    }

    if (closestKey) {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      setDraggedCorner(closestKey);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggedCorner || !rawCanvasRef.current || !quad) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    const displayW = canvas.clientWidth || 360;
    const displayH = canvas.clientHeight || 480;
    const rawW = rawCanvasRef.current.width;
    const rawH = rawCanvasRef.current.height;

    const scale = Math.min(displayW / rawW, displayH / rawH);
    const offsetX = (displayW - rawW * scale) / 2;
    const offsetY = (displayH - rawH * scale) / 2;

    const rawX = Math.max(0, Math.min(rawW, Math.round((clientX - offsetX) / scale)));
    const rawY = Math.max(0, Math.min(rawH, Math.round((clientY - offsetY) / scale)));

    setQuad((prev) => (prev ? { ...prev, [draggedCorner]: { x: rawX, y: rawY } } : null));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggedCorner) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      setDraggedCorner(null);
    }
  };

  // Render canvas with quad overlay
  useEffect(() => {
    if (!isOpen || !rawCanvasRef.current || !quad) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const displayW = canvas.clientWidth || 360;
    const displayH = canvas.clientHeight || 480;

    const rawW = rawCanvasRef.current.width;
    const rawH = rawCanvasRef.current.height;

    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = displayW * dpr;
    canvas.height = displayH * dpr;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const scale = Math.min(displayW / rawW, displayH / rawH);
    const offsetX = (displayW - rawW * scale) / 2;
    const offsetY = (displayH - rawH * scale) / 2;

    ctx.drawImage(rawCanvasRef.current, offsetX, offsetY, rawW * scale, rawH * scale);

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(0, 0, displayW, displayH);

    const toScreen = (p: { x: number; y: number }) => ({
      x: offsetX + p.x * scale,
      y: offsetY + p.y * scale,
    });

    const sTL = toScreen(quad.tl);
    const sTR = toScreen(quad.tr);
    const sBR = toScreen(quad.br);
    const sBL = toScreen(quad.bl);

    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(sTL.x, sTL.y);
    ctx.lineTo(sTR.x, sTR.y);
    ctx.lineTo(sBR.x, sBR.y);
    ctx.lineTo(sBL.x, sBL.y);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#38bdf8";
    ctx.stroke();

    const corners: Array<{ key: keyof Quad; pt: { x: number; y: number } }> = [
      { key: "tl", pt: sTL },
      { key: "tr", pt: sTR },
      { key: "br", pt: sBR },
      { key: "bl", pt: sBL },
    ];

    corners.forEach(({ key, pt }) => {
      const isCurrent = draggedCorner === key;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isCurrent ? 14 : 10, 0, 2 * Math.PI);
      ctx.fillStyle = isCurrent ? "#38bdf8" : "#ffffff";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#0284c7";
      ctx.stroke();
    });

    ctx.restore();
  }, [isOpen, quad, draggedCorner]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="bg-card rounded-lg max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">Document Scanner</h2>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-[400px]">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="ml-2">Loading image...</span>
          </div>
        ) : (
          <div className="flex-1 overflow-auto p-4 space-y-4">
            {/* Image Display */}
            <div className="relative bg-black rounded-lg overflow-hidden flex items-center justify-center">
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[400px]"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{ width: '100%', height: '400px' }}
              />
            </div>

            {/* Filter Selection */}
            <div className="space-y-2">
              <Label htmlFor="filter">Enhancement</Label>
              <NativeSelect
                id="filter"
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value as ScannerFilterType)}
              >
                <option value="document">Document (Auto)</option>
                <option value="original">Original</option>
                <option value="color">Color</option>
                <option value="grayscale">Grayscale</option>
                <option value="bw">Black & White</option>
              </NativeSelect>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={handleAutoDetect}
                  disabled={loading}
                >
                  <Scan className="h-4 w-4 mr-2" />
                  Auto Detect
                </Button>
                <Button variant="outline" onClick={handleRotate}>
                  <RotateIcon className="h-4 w-4 mr-2" />
                  Rotate
                </Button>
                <Button variant="outline" onClick={handleReset}>
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button onClick={handleApply} disabled={loading || !quad}>
                  {loading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4 mr-2" />
                  )}
                  Apply Scan
                </Button>
              </div>
            </div>

            {/* Preview */}
            {previewUrl && (
              <div className="space-y-2">
                <Label>Preview</Label>
                <div className="border rounded-lg overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previewUrl} alt="Preview" className="w-full" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
