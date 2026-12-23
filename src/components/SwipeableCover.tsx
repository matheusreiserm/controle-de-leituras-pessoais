import React, { useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { CoverImage } from './CoverImage';

export interface SwipeableCoverProps {
  coverUrl?: string;
  coverFallback?: string;
  secondCoverUrl?: string;
  secondCoverFallback?: string;
  activeCover: 1 | 2;
  onSelectCover?: (next: 1 | 2) => void;
  title: string;
  fallback: React.ReactNode;
  onClick?: () => void;
  wrapperClassName?: string;
  frameClassName: string;
  showHoverZoom?: boolean;
  hoverZoomSize?: number;
  swipeThreshold?: number;
  maxDragOffset?: number;
  showDotsBelow?: boolean;
  titleAttr?: string;
  ariaLabel?: string;
}

interface GestureState {
  pointerId: number;
  startX: number;
  startY: number;
  axis: 'x' | 'y' | null;
}

/** Displays a book cover cleanly with zero overlays, supporting horizontal swipe to toggle two covers. */
export const SwipeableCover: React.FC<SwipeableCoverProps> = ({
  coverUrl,
  coverFallback,
  secondCoverUrl,
  secondCoverFallback,
  activeCover,
  onSelectCover,
  title,
  fallback,
  onClick,
  wrapperClassName = '',
  frameClassName,
  showHoverZoom = false,
  hoverZoomSize = 16,
  swipeThreshold = 24,
  maxDragOffset = 40,
  showDotsBelow = false,
  titleAttr,
  ariaLabel,
}) => {
  const hasSecondCover = Boolean(secondCoverUrl?.trim());
  const canSwipe = hasSecondCover && Boolean(onSelectCover);
  const showingSecond = hasSecondCover && activeCover === 2;

  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const gestureRef = useRef<GestureState | null>(null);
  const suppressClickUntilRef = useRef(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canSwipe) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axis: null,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.axis === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        g.axis = 'x';
        setIsDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } else {
        g.axis = 'y';
        return;
      }
    }

    if (g.axis === 'x') {
      const clamped = Math.max(-maxDragOffset, Math.min(maxDragOffset, dx));
      setDragX(clamped);
    }
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>, committed: boolean) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gestureRef.current = null;

    if (g.axis === 'x') {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      }
      suppressClickUntilRef.current = Date.now() + 350;
      const dx = e.clientX - g.startX;
      if (committed && Math.abs(dx) >= swipeThreshold && onSelectCover) {
        onSelectCover(showingSecond ? 1 : 2);
      }
      setDragX(0);
      setIsDragging(false);
    }
  };

  const handleClick = () => {
    if (Date.now() < suppressClickUntilRef.current) return;
    onClick?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      if (onClick) {
        e.preventDefault();
        onClick();
      }
      return;
    }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && canSwipe && onSelectCover) {
      e.preventDefault();
      onSelectCover(showingSecond ? 1 : 2);
    }
  };

  const opacity = isDragging
    ? Math.max(0.6, 1 - Math.abs(dragX) / (maxDragOffset * 2.2))
    : 1;

  return (
    <div className={wrapperClassName}>
      <div
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={ariaLabel}
        title={titleAttr}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishGesture(e, true)}
        onPointerCancel={(e) => finishGesture(e, false)}
        className={`${frameClassName} select-none ${canSwipe ? 'touch-pan-y cursor-grab active:cursor-grabbing' : onClick ? 'cursor-pointer' : ''}`}
      >
        <div
          style={{
            transform: `translateX(${dragX}px)`,
            opacity,
            transition: isDragging ? 'none' : 'transform 180ms ease-out, opacity 180ms ease-out',
          }}
        >
          <CoverImage
            src={showingSecond ? secondCoverUrl : coverUrl}
            fallbackSrc={showingSecond ? secondCoverFallback : coverFallback}
            alt={showingSecond ? `${title} (segunda capa)` : title}
            className="block w-full h-auto"
            fallback={fallback}
          />
        </div>

        {showHoverZoom && !isDragging && (
          <div className="pointer-events-none absolute inset-0 bg-stone-950/50 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-amber-300">
            <Maximize2 size={hoverZoomSize} className="drop-shadow-md" />
          </div>
        )}
      </div>

      {showDotsBelow && hasSecondCover && (
        <div className="mt-1.5 flex items-center justify-center gap-1" role="group" aria-label="Alternar capa">
          <button
            type="button"
            aria-label="Mostrar capa 1"
            aria-pressed={!showingSecond}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCover?.(1);
            }}
            className={
              !showingSecond
                ? 'h-1 w-2.5 rounded-full bg-amber-400 transition-all cursor-pointer'
                : 'h-1 w-1 rounded-full bg-stone-500/40 hover:bg-stone-400/80 transition-all cursor-pointer'
            }
          />
          <button
            type="button"
            aria-label="Mostrar capa 2"
            aria-pressed={showingSecond}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCover?.(2);
            }}
            className={
              showingSecond
                ? 'h-1 w-2.5 rounded-full bg-amber-400 transition-all cursor-pointer'
                : 'h-1 w-1 rounded-full bg-stone-500/40 hover:bg-stone-400/80 transition-all cursor-pointer'
            }
          />
        </div>
      )}
    </div>
  );
};
