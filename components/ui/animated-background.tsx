'use client';
import { cn } from '@/lib/utils';
import { AnimatePresence, Transition, motion } from 'motion/react';
import {
  Children,
  cloneElement,
  ReactElement,
  useState,
  useId,
} from 'react';

type AnimatedChildProps = {
  'data-id': string;
  className?: string;
  children?: React.ReactNode;
  onClick?: React.MouseEventHandler;
  onMouseEnter?: React.MouseEventHandler;
  onMouseLeave?: React.MouseEventHandler;
};

export type AnimatedBackgroundProps = {
  children:
    | ReactElement<AnimatedChildProps>[]
    | ReactElement<AnimatedChildProps>;
  defaultValue?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: Transition;
  enableHover?: boolean;
};

export function AnimatedBackground({
  children,
  defaultValue,
  onValueChange,
  className,
  transition,
  enableHover = false,
}: AnimatedBackgroundProps) {
  const [activeId, setActiveId] = useState<string | null>(defaultValue ?? null);
  const [prevDefaultValue, setPrevDefaultValue] = useState(defaultValue);
  const uniqueId = useId();

  if (defaultValue !== prevDefaultValue) {
    setPrevDefaultValue(defaultValue);
    if (defaultValue !== undefined) {
      setActiveId(defaultValue);
    }
  }

  const handleSetActiveId = (id: string | null) => {
    setActiveId(id);

    if (onValueChange) {
      onValueChange(id);
    }
  };

  return Children.map(children, (child, index) => {
    const id = child.props['data-id'];

    const interactionProps = enableHover
      ? {
          onMouseEnter: (e: React.MouseEvent) => {
            handleSetActiveId(id);
            child.props.onMouseEnter?.(e);
          },
          onMouseLeave: (e: React.MouseEvent) => {
            handleSetActiveId(null);
            child.props.onMouseLeave?.(e);
          },
        }
      : {
          onClick: (e: React.MouseEvent) => {
            handleSetActiveId(id);
            child.props.onClick?.(e);
          },
        };

    return cloneElement(
      child,
      {
        key: index,
        className: cn('relative inline-flex', child.props.className),
        'data-checked': activeId === id ? 'true' : 'false',
        ...interactionProps,
      } as Partial<AnimatedChildProps> & { 'data-checked': string; key: number },
      <>
        <AnimatePresence initial={false}>
          {activeId === id && (
            <motion.div
              layoutId={`background-${uniqueId}`}
              className={cn('pointer-events-none absolute inset-0', className)}
              transition={transition}
              initial={{ opacity: defaultValue ? 1 : 0 }}
              animate={{
                opacity: 1,
              }}
              exit={{
                opacity: 0,
              }}
            />
          )}
        </AnimatePresence>
        <div className='relative z-10 flex w-full items-center justify-[inherit] gap-[inherit]'>
          {child.props.children}
        </div>
      </>
    );
  });
}
