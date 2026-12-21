"use client";

import Image from "next/image";
import { useState } from "react";
import { resolveApiAssetUrl } from "@/lib/public-api";

type ListingImageProps = {
  src?: unknown;
  alt: string;
  fill?: boolean;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
  className?: string;
  fallbackClassName?: string;
  fallbackLabel?: string;
};

export function ListingImage({
  src,
  alt,
  fill = false,
  width = 64,
  height = 64,
  sizes,
  priority = false,
  className = "object-cover",
  fallbackClassName = "grid h-full w-full place-items-center bg-stone-100 px-2 text-center text-xs font-medium text-stone-400",
  fallbackLabel = "Image unavailable",
}: ListingImageProps) {
  const resolvedSrc = typeof src === "string" ? resolveApiAssetUrl(src) : "";
  const [failedSrc, setFailedSrc] = useState("");

  if (!resolvedSrc || failedSrc === resolvedSrc) {
    return (
      <div role="img" aria-label={`${alt}: ${fallbackLabel}`} className={fallbackClassName}>
        {fallbackLabel}
      </div>
    );
  }

  const handleError = () => setFailedSrc(resolvedSrc);

  if (fill) {
    return <Image src={resolvedSrc} alt={alt} fill unoptimized sizes={sizes} priority={priority} className={className} onError={handleError} />;
  }

  return <Image src={resolvedSrc} alt={alt} width={width} height={height} unoptimized sizes={sizes} priority={priority} className={className} onError={handleError} />;
}
