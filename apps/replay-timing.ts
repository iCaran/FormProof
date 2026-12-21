export const replayTiming = {
  now: () => performance.now(),
  scheduleDeadline(delayMs: number, wake: () => void) {
    // Larger delays wrap or fire early in common runtimes.
    const timer = setTimeout(wake, Math.min(Math.ceil(delayMs), 0x7fffffff));
    return () => clearTimeout(timer);
  },
};
