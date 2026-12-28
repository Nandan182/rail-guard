'use client';

import React, { useState, useEffect, useRef, forwardRef } from 'react';

// Animation variant types
export interface MotionProps extends React.HTMLAttributes<HTMLElement> {
  initial?: Record<string, any> | false;
  animate?: Record<string, any>;
  exit?: Record<string, any>;
  transition?: {
    duration?: number;
    delay?: number;
    ease?: string | number[];
    type?: string;
    stiffness?: number;
    damping?: number;
  };
  whileHover?: Record<string, any>;
  whileTap?: Record<string, any>;
  layoutId?: string;
  as?: string;
  [key: string]: any;
}

// Convert motion style props (opacity, y, x, scale, etc.) into CSS style properties
function computeStyles(
  initial?: Record<string, any> | false,
  animate?: Record<string, any>,
  hover?: Record<string, any>,
  tap?: Record<string, any>,
  isHovered?: boolean,
  isTapped?: boolean,
  isMounted?: boolean,
  transition?: MotionProps['transition']
): React.CSSProperties {
  const duration = transition?.duration ?? 0.3;
  const delay = transition?.delay ?? 0;
  const ease = typeof transition?.ease === 'string' ? transition.ease : 'cubic-bezier(0.16, 1, 0.3, 1)';

  let target: Record<string, any> = {};

  if (!isMounted && typeof initial === 'object' && initial !== null) {
    target = { ...initial };
  } else {
    if (animate) {
      target = { ...animate };
    }
    if (isHovered && hover) {
      target = { ...target, ...hover };
    }
    if (isTapped && tap) {
      target = { ...target, ...tap };
    }
  }

  const transforms: string[] = [];
  if (target.x !== undefined) transforms.push(`translateX(${typeof target.x === 'number' ? `${target.x}px` : target.x})`);
  if (target.y !== undefined) transforms.push(`translateY(${typeof target.y === 'number' ? `${target.y}px` : target.y})`);
  if (target.scale !== undefined) transforms.push(`scale(${target.scale})`);
  if (target.rotate !== undefined) transforms.push(`rotate(${typeof target.rotate === 'number' ? `${target.rotate}deg` : target.rotate})`);

  const styles: React.CSSProperties = {};

  // Only apply transition if there is an active hover/tap or initial mounting animation
  if (!isMounted || isHovered || isTapped) {
    styles.transition = `transform ${duration}s ${ease} ${delay}s, opacity ${duration}s ${ease} ${delay}s, border-color ${duration}s ${ease}`;
  }

  if (transforms.length > 0) {
    styles.transform = transforms.join(' ');
  }
  if (target.opacity !== undefined) {
    styles.opacity = target.opacity;
  }
  if (target.backgroundColor !== undefined) {
    styles.backgroundColor = target.backgroundColor;
  }
  if (target.borderColor !== undefined) {
    styles.borderColor = target.borderColor;
  }

  return styles;
}

// Factory to create motion elements
function createMotionComponent(tagName: string) {
  const Component = forwardRef<HTMLElement, MotionProps>(({
    initial,
    animate,
    exit,
    transition,
    whileHover,
    whileTap,
    layoutId,
    style,
    className,
    children,
    onMouseEnter,
    onMouseLeave,
    onMouseDown,
    onMouseUp,
    onTouchStart,
    onTouchEnd,
    ...rest
  }, ref) => {
    // If initial is false or omitted, start immediately mounted
    const hasInitialAnimation = typeof initial === 'object' && initial !== null;
    const [isMounted, setIsMounted] = useState(!hasInitialAnimation);
    const [isHovered, setIsHovered] = useState(false);
    const [isTapped, setIsTapped] = useState(false);
    const mountedOnce = useRef(false);

    useEffect(() => {
      if (hasInitialAnimation && !mountedOnce.current) {
        mountedOnce.current = true;
        const timer = setTimeout(() => {
          setIsMounted(true);
        }, 30);
        return () => clearTimeout(timer);
      }
    }, [hasInitialAnimation]);

    const dynamicStyle = computeStyles(
      initial,
      animate,
      whileHover,
      whileTap,
      isHovered,
      isTapped,
      isMounted,
      transition
    );

    const mergedStyle = {
      ...dynamicStyle,
      ...style,
    };

    return React.createElement(
      tagName,
      {
        ref,
        style: mergedStyle,
        className,
        onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
          if (whileHover) setIsHovered(true);
          onMouseEnter?.(e);
        },
        onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
          if (whileHover) setIsHovered(false);
          setIsTapped(false);
          onMouseLeave?.(e);
        },
        onMouseDown: (e: React.MouseEvent<HTMLElement>) => {
          if (whileTap) setIsTapped(true);
          onMouseDown?.(e);
        },
        onMouseUp: (e: React.MouseEvent<HTMLElement>) => {
          if (whileTap) setIsTapped(false);
          onMouseUp?.(e);
        },
        onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
          if (whileTap) setIsTapped(true);
          onTouchStart?.(e);
        },
        onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
          if (whileTap) setIsTapped(false);
          onTouchEnd?.(e);
        },
        ...rest,
      },
      children
    );
  });

  Component.displayName = `motion.${tagName}`;
  return Component;
}

// Global component cache so component identity NEVER changes across re-renders
const componentCache = new Map<string, React.ForwardRefExoticComponent<any>>();

function getMotionComponent(tagName: string) {
  let comp = componentCache.get(tagName);
  if (!comp) {
    comp = createMotionComponent(tagName);
    componentCache.set(tagName, comp);
  }
  return comp;
}

export const motion: Record<string, any> = new Proxy({}, {
  get: (_target, prop: string) => {
    return getMotionComponent(prop);
  },
});

export function AnimatePresence({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export default motion;
