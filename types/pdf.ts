export type PdfFileItem = {
  id: string;
  file: File;
  name: string;
  size: number;
  pageCount?: number;
};

export type ImageFileItem = {
  id: string;
  file: File;
  name: string;
  size: number;
  previewUrl: string;
  rotation?: number;
  cropData?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  scanData?: {
    corners: { x: number; y: number }[];
    perspectiveTransformed: boolean;
  };
  enhancement?: 'original' | 'color' | 'grayscale' | 'blackwhite' | 'enhance';
  processedFile?: File;
};

export type SplitRange = {
  start: number;
  end: number;
};

export type PdfErrorCode =
  | "INVALID_TYPE"
  | "EMPTY"
  | "TOO_LARGE"
  | "TOO_MANY"
  | "CORRUPT_PDF"
  | "INVALID_RANGE"
  | "PROCESSING_FAILED";
