// Adapted from Animate UI's Fade primitive. See ../../LICENSE.md and ../../README.md.
import { motion, useReducedMotion, type HTMLMotionProps, type Transition } from "framer-motion";

type FadeProps = HTMLMotionProps<"div"> & {
  delay?: number;
  initialOpacity?: number;
  opacity?: number;
};

const DEFAULT_TRANSITION: Transition = { duration: 0.22, ease: "easeOut" };

export function Fade({
  ref,
  transition = DEFAULT_TRANSITION,
  delay = 0,
  initialOpacity = 0,
  opacity = 1,
  ...props
}: FadeProps) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      ref={ref}
      data-slot="animate-ui-fade"
      initial="hidden"
      animate="visible"
      exit="hidden"
      variants={{
        hidden: { opacity: initialOpacity },
        visible: { opacity },
      }}
      transition={reduceMotion ? { duration: 0 } : {
        ...transition,
        delay: (transition.delay ?? 0) + delay / 1000,
      }}
      {...props}
    />
  );
}
