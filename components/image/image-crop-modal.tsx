"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { RotateCw, X, Check, Undo } from "lucide-react";

type AspectRatio = "free" | "original" | "a4";

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ImageCropModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (cropData: { x: number; y: number; width: number; height: number }) => void;
  imageUrl: string;
}

export function ImageCropModal({
  isOpen,
  onClose,
  onApply,
  imageUrl,
}: ImageCropModalProps) {
  const [rotation, setRotation] = useState(0);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("free");
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const isDraggingRef = useRef(false);
  const dragTypeRef = useRef<'corner-tl' | 'corner-tr' | 'corner-br' | 'corner-bl' | 'edge-top' | 'edge-right' | 'edge-bottom' | 'edge-left' | 'move' | null>(null);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cropStartRef = useRef<CropRect | null>(null);

  // Load image
  useEffect(() => {
    if (isOpen && imageUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        imageRef.current = img;
        setImageDimensions({ width: img.width, height: img.height });
        // Initialize crop to full image with 10% margin
        const margin = Math.min(img.width, img.height) * 0.1;
        setCrop({
          x: margin,
          y: margin,
          width: img.width - margin * 2,
          height: img.height - margin * 2,
        });
      };
      img.src = imageUrl;
    }
  }, [isOpen, imageUrl]);

  // Update preview when crop changes
  useEffect(() => {
    if (crop && imageRef.current) {
      const canvas = document.createElement("canvas");
      canvas.width = crop.width;
      canvas.height = crop.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(
          imageRef.current,
          crop.x, crop.y, crop.width, crop.height,
          0, 0, crop.width, crop.height
        );
        setPreviewUrl(canvas.toDataURL("image/jpeg", 0.8));
      }
    }
  }, [crop]);

  // Render canvas with crop overlay
  useEffect(() => {
    if (!isOpen || !imageRef.current || !crop || !canvasRef.current || !imageDimensions) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const displayWidth = canvas.clientWidth;
    const displayHeight = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    
    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    ctx.scale(dpr, dpr);

    // Calculate scale to fit image in canvas
    const scaleX = displayWidth / imageDimensions.width;
    const scaleY = displayHeight / imageDimensions.height;
    const scale = Math.min(scaleX, scaleY);
    
    const imgWidth = imageDimensions.width * scale;
    const imgHeight = imageDimensions.height * scale;
    const offsetX = (displayWidth - imgWidth) / 2;
    const offsetY = (displayHeight - imgHeight) / 2;

    // Draw rotated image
    ctx.save();
    ctx.translate(offsetX + imgWidth / 2, offsetY + imgHeight / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(imageRef.current, -imgWidth / 2, -imgHeight / 2, imgWidth, imgHeight);
    ctx.restore();

    // Draw dark overlay outside crop area
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.fillRect(0, 0, displayWidth, displayHeight);

    // Clear crop area
    const cropX = offsetX + crop.x * scale;
    const cropY = offsetY + crop.y * scale;
    const cropW = crop.width * scale;
    const cropH = crop.height * scale;

    ctx.clearRect(cropX, cropY, cropW, cropH);
    ctx.drawImage(
      imageRef.current,
      crop.x, crop.y, crop.width, crop.height,
      cropX, cropY, cropW, cropH
    );

    // Draw crop border
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2;
    ctx.strokeRect(cropX, cropY, cropW, cropH);

    // Draw corner handles
    const handleSize = 12;
    ctx.fillStyle = "#3b82f6";
    
    const corners = [
      { x: cropX, y: cropY },
      { x: cropX + cropW, y: cropY },
      { x: cropX + cropW, y: cropY + cropH },
      { x: cropX, y: cropY + cropH },
    ];
    
    corners.forEach(corner => {
      ctx.fillRect(corner.x - handleSize / 2, corner.y - handleSize / 2, handleSize, handleSize);
    });

    // Draw edge handles
    const edgeHandleSize = 8;
    ctx.fillStyle = "#3b82f6";
    
    // Top edge
    ctx.fillRect(cropX + cropW / 2 - edgeHandleSize / 2, cropY - edgeHandleSize / 2, edgeHandleSize, edgeHandleSize);
    // Right edge
    ctx.fillRect(cropX + cropW - edgeHandleSize / 2, cropY + cropH / 2 - edgeHandleSize / 2, edgeHandleSize, edgeHandleSize);
    // Bottom edge
    ctx.fillRect(cropX + cropW / 2 - edgeHandleSize / 2, cropY + cropH - edgeHandleSize / 2, edgeHandleSize, edgeHandleSize);
    // Left edge
    ctx.fillRect(cropX - edgeHandleSize / 2, cropY + cropH / 2 - edgeHandleSize / 2, edgeHandleSize, edgeHandleSize);
  }, [isOpen, crop, rotation, imageDimensions]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!crop || !imageDimensions || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    const displayWidth = canvasRef.current.clientWidth;
    const displayHeight = canvasRef.current.clientHeight;
    const scaleX = displayWidth / imageDimensions.width;
    const scaleY = displayHeight / imageDimensions.height;
    const scale = Math.min(scaleX, scaleY);
    
    const offsetX = (displayWidth - imageDimensions.width * scale) / 2;
    const offsetY = (displayHeight - imageDimensions.height * scale) / 2;

    const cropX = offsetX + crop.x * scale;
    const cropY = offsetY + crop.y * scale;
    const cropW = crop.width * scale;
    const cropH = crop.height * scale;
    const handleSize = 12;
    const edgeHandleSize = 8;

    // Check corner handles
    if (Math.abs(clientX - cropX) < handleSize && Math.abs(clientY - cropY) < handleSize) {
      dragTypeRef.current = 'corner-tl';
    } else if (Math.abs(clientX - (cropX + cropW)) < handleSize && Math.abs(clientY - cropY) < handleSize) {
      dragTypeRef.current = 'corner-tr';
    } else if (Math.abs(clientX - (cropX + cropW)) < handleSize && Math.abs(clientY - (cropY + cropH)) < handleSize) {
      dragTypeRef.current = 'corner-br';
    } else if (Math.abs(clientX - cropX) < handleSize && Math.abs(clientY - (cropY + cropH)) < handleSize) {
      dragTypeRef.current = 'corner-bl';
    }
    // Check edge handles
    else if (Math.abs(clientX - (cropX + cropW / 2)) < edgeHandleSize && Math.abs(clientY - cropY) < edgeHandleSize) {
      dragTypeRef.current = 'edge-top';
    } else if (Math.abs(clientX - (cropX + cropW)) < edgeHandleSize && Math.abs(clientY - (cropY + cropH / 2)) < edgeHandleSize) {
      dragTypeRef.current = 'edge-right';
    } else if (Math.abs(clientX - (cropX + cropW / 2)) < edgeHandleSize && Math.abs(clientY - (cropY + cropH)) < edgeHandleSize) {
      dragTypeRef.current = 'edge-bottom';
    } else if (Math.abs(clientX - cropX) < edgeHandleSize && Math.abs(clientY - (cropY + cropH / 2)) < edgeHandleSize) {
      dragTypeRef.current = 'edge-left';
    }
    // Check if inside crop area
    else if (clientX > cropX && clientX < cropX + cropW && clientY > cropY && clientY < cropY + cropH) {
      dragTypeRef.current = 'move';
    }

    if (dragTypeRef.current) {
      isDraggingRef.current = true;
      dragStartRef.current = { x: clientX, y: clientY };
      cropStartRef.current = { ...crop };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current || !cropStartRef.current || !imageDimensions || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    const displayWidth = canvasRef.current.clientWidth;
    const displayHeight = canvasRef.current.clientHeight;
    const scaleX = displayWidth / imageDimensions.width;
    const scaleY = displayHeight / imageDimensions.height;
    const scale = Math.min(scaleX, scaleY);

    const dx = (clientX - dragStartRef.current.x) / scale;
    const dy = (clientY - dragStartRef.current.y) / scale;

    const newCrop = { ...cropStartRef.current };
    const minSize = 20;

    switch (dragTypeRef.current) {
      case 'corner-tl':
        newCrop.x = Math.max(0, Math.min(cropStartRef!.current.x + cropStartRef!.current.width - minSize, cropStartRef!.current.x + dx));
        newCrop.y = Math.max(0, Math.min(cropStartRef!.current.y + cropStartRef!.current.height - minSize, cropStartRef!.current.y + dy));
        newCrop.width = cropStartRef.current.width - (newCrop.x - cropStartRef.current.x);
        newCrop.height = cropStartRef.current.height - (newCrop.y - cropStartRef.current.y);
        break;
      case 'corner-tr':
        newCrop.width = Math.max(minSize, Math.min(imageDimensions.width - cropStartRef!.current.x, cropStartRef!.current.width + dx));
        newCrop.y = Math.max(0, Math.min(cropStartRef!.current.y + cropStartRef!.current.height - minSize, cropStartRef!.current.y + dy));
        newCrop.height = cropStartRef.current.height - (newCrop.y - cropStartRef.current.y);
        break;
      case 'corner-br':
        newCrop.width = Math.max(minSize, Math.min(imageDimensions.width - cropStartRef!.current.x, cropStartRef!.current.width + dx));
        newCrop.height = Math.max(minSize, Math.min(imageDimensions.height - cropStartRef!.current.y, cropStartRef!.current.height + dy));
        break;
      case 'corner-bl':
        newCrop.x = Math.max(0, Math.min(cropStartRef!.current.x + cropStartRef!.current.width - minSize, cropStartRef!.current.x + dx));
        newCrop.height = Math.max(minSize, Math.min(imageDimensions.height - cropStartRef!.current.y, cropStartRef!.current.height + dy));
        newCrop.width = cropStartRef.current.width - (newCrop.x - cropStartRef.current.x);
        break;
      case 'edge-top':
        newCrop.y = Math.max(0, Math.min(cropStartRef!.current.y + cropStartRef!.current.height - minSize, cropStartRef!.current.y + dy));
        newCrop.height = cropStartRef.current.height - (newCrop.y - cropStartRef.current.y);
        break;
      case 'edge-right':
        newCrop.width = Math.max(minSize, Math.min(imageDimensions.width - cropStartRef!.current.x, cropStartRef!.current.width + dx));
        break;
      case 'edge-bottom':
        newCrop.height = Math.max(minSize, Math.min(imageDimensions.height - cropStartRef!.current.y, cropStartRef!.current.height + dy));
        break;
      case 'edge-left':
        newCrop.x = Math.max(0, Math.min(cropStartRef!.current.x + cropStartRef!.current.width - minSize, cropStartRef!.current.x + dx));
        newCrop.width = cropStartRef.current.width - (newCrop.x - cropStartRef.current.x);
        break;
      case 'move':
        newCrop.x = Math.max(0, Math.min(imageDimensions.width - cropStartRef!.current.width, cropStartRef!.current.x + dx));
        newCrop.y = Math.max(0, Math.min(imageDimensions.height - cropStartRef!.current.height, cropStartRef!.current.y + dy));
        break;
    }

    // Apply aspect ratio constraint if not free
    if (aspectRatio !== 'free' && dragTypeRef.current?.startsWith('corner')) {
      const ratio = aspectRatio === 'a4' ? 210 / 297 : imageDimensions.width / imageDimensions.height;
      if (dragTypeRef.current === 'corner-br') {
        newCrop.height = newCrop.width / ratio;
      } else if (dragTypeRef.current === 'corner-tl') {
        newCrop.height = newCrop.width / ratio;
        newCrop.y = cropStartRef.current.y + cropStartRef.current.height - newCrop.height;
      } else if (dragTypeRef.current === 'corner-tr') {
        newCrop.height = newCrop.width / ratio;
        newCrop.y = cropStartRef.current.y + cropStartRef.current.height - newCrop.height;
      } else if (dragTypeRef.current === 'corner-bl') {
        newCrop.height = newCrop.width / ratio;
      }
    }

    setCrop(newCrop);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = false;
    dragTypeRef.current = null;
    cropStartRef.current = null;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleRotateLeft = () => setRotation((prev) => ((prev - 90) % 360 + 360) % 360);
  const handleRotateRight = () => setRotation((prev) => (prev + 90) % 360);

  const handleReset = () => {
    setRotation(0);
    setAspectRatio("free");
    if (imageDimensions) {
      const margin = Math.min(imageDimensions.width, imageDimensions.height) * 0.1;
      setCrop({
        x: margin,
        y: margin,
        width: imageDimensions.width - margin * 2,
        height: imageDimensions.height - margin * 2,
      });
    }
  };

  const handleApply = () => {
    if (crop) {
      onApply({
        x: crop.x,
        y: crop.y,
        width: crop.width,
        height: crop.height,
      });
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="bg-card rounded-lg max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">Crop Image</h2>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-4">
          {/* Crop Area */}
          <div className="relative h-[400px] bg-black rounded-lg overflow-hidden">
            <canvas
              ref={canvasRef}
              className="w-full h-full cursor-crosshair"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              style={{ touchAction: 'none' }}
            />
          </div>

          {/* Controls */}
          <div className="space-y-4">
            {/* Aspect Ratio */}
            <div className="flex items-center gap-4">
              <Label htmlFor="aspect-ratio">Aspect Ratio</Label>
              <NativeSelect
                id="aspect-ratio"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-40"
              >
                <option value="free">Free Crop</option>
                <option value="original">Original</option>
                <option value="a4">A4</option>
              </NativeSelect>
            </div>

            {/* Rotation Controls */}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={handleRotateLeft}>
                <RotateCw className="h-4 w-4" style={{ transform: "scaleX(-1)" }} />
              </Button>
              <span className="text-sm text-muted-foreground">{rotation}°</span>
              <Button variant="outline" size="icon" onClick={handleRotateRight}>
                <RotateCw className="h-4 w-4" />
              </Button>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between pt-4 border-t">
              <Button variant="outline" onClick={handleReset}>
                <Undo className="h-4 w-4 mr-2" />
                Reset
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={onClose}>
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button onClick={handleApply} disabled={!crop}>
                  <Check className="h-4 w-4 mr-2" />
                  Apply Crop
                </Button>
              </div>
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
      </div>
    </div>
  );
}
