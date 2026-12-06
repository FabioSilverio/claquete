import { AnimatePresence, motion, useDragControls } from "motion/react";
import type { ReactNode } from "react";
import { thrown } from "../lib/motion";

/** Bottom sheet: follows the finger 1:1, a flick throws it closed, a slow drag springs back. */
export default function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const controls = useDragControls();
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="sheet"
            role="dialog"
            aria-label={title}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={thrown}
            drag="y"
            dragControls={controls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.9 }}
            onDragEnd={(_, info) => {
              // Project where the flick is heading, not where the finger let go.
              const projected = info.offset.y + (info.velocity.y / 1000) * (0.998 / 0.002) * 0.2;
              if (projected > 160 || info.velocity.y > 700) onClose();
            }}
          >
            <div className="sheet-grab" onPointerDown={(e) => controls.start(e)}>
              <span />
              <div className="sheet-title">{title}</div>
            </div>
            <div className="sheet-body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
