import { useRef, useState, type MouseEvent, type ReactNode } from "react"
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react"

import { cn } from "@/lib/utils"

interface Tilt3DCardProps {
  children: ReactNode
  className?: string
  maxTilt?: number
  glare?: boolean
}

export function Tilt3DCard({
  children,
  className,
  maxTilt = 7,
  glare = true,
}: Tilt3DCardProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const prefersReduced = Boolean(useReducedMotion())
  const [isHovered, setIsHovered] = useState(false)

  const pointerX = useMotionValue(0.5)
  const pointerY = useMotionValue(0.5)

  const springConfig = { stiffness: 260, damping: 24, mass: 0.6 }
  const rotateY = useSpring(
    useTransform(pointerX, [0, 1], [-maxTilt, maxTilt]),
    springConfig
  )
  const rotateX = useSpring(
    useTransform(pointerY, [0, 1], [maxTilt, -maxTilt]),
    springConfig
  )
  const sheenBackground = useTransform(
    [pointerX, pointerY],
    ([x, y]: number[]) =>
      `radial-gradient(circle at ${Math.round(x * 100)}% ${Math.round(y * 100)}%, rgba(11,184,184,0.16), transparent 58%)`
  )

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (prefersReduced) return
    if (typeof window !== "undefined" && !window.matchMedia("(pointer: fine)").matches) {
      return
    }
    const rect = cardRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    pointerX.set((e.clientX - rect.left) / rect.width)
    pointerY.set((e.clientY - rect.top) / rect.height)
  }

  const handleMouseEnter = () => {
    if (!prefersReduced) setIsHovered(true)
  }

  const handleMouseLeave = () => {
    setIsHovered(false)
    pointerX.set(0.5)
    pointerY.set(0.5)
  }

  return (
    <div style={{ perspective: 1000 }} className="h-full">
      <motion.div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={
          prefersReduced
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
        }
        className={cn("relative h-full will-change-transform", className)}
      >
        {children}
        {glare && !prefersReduced && (
          <motion.div
            aria-hidden="true"
            style={{ background: sheenBackground }}
            animate={{ opacity: isHovered ? 1 : 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
          />
        )}
      </motion.div>
    </div>
  )
}
