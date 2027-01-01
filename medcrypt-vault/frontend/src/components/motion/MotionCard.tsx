import type { ReactNode } from "react"
import { motion } from "motion/react"

import { cn } from "@/lib/utils"

interface MotionCardProps {
  children: ReactNode
  className?: string
  delay?: number
  hoverLift?: boolean
}

export function MotionCard({
  children,
  className,
  delay = 0,
  hoverLift = true,
}: MotionCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{
        duration: 0.48,
        delay,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileHover={
        hoverLift
          ? {
              y: -4,
              transition: { duration: 0.2, ease: "easeOut" },
            }
          : undefined
      }
      className={cn(className)}
    >
      {children}
    </motion.div>
  )
}
