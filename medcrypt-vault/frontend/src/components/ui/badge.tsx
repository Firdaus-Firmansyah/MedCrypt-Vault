import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[#12A89D] text-white shadow-sm hover:bg-[#0F8F86]",
        secondary:
          "border-[#CBEBE9] bg-[#E0F5F4] text-[#0E7A72] hover:bg-[#D2EFED]",
        destructive:
          "border-rose-200 bg-rose-50 text-rose-700",
        outline: "border-[#E2E8F0] bg-white text-[#334155]",
        success:
          "border-emerald-200 bg-emerald-50 text-emerald-700 font-medium",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
