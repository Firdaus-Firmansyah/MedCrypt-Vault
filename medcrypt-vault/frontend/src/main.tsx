import { StrictMode } from "react"
import { MotionConfig } from "motion/react"
import { createRoot } from "react-dom/client"
import { Toaster } from "sonner"
import "lenis/dist/lenis.css"
import "./index.css"
import App from "./App.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
      <Toaster
        theme="light"
        richColors
        position="bottom-right"
        toastOptions={{
          className:
            "border border-[#DDE4EE] bg-white text-[#0A1520] shadow-lg",
        }}
      />
    </MotionConfig>
  </StrictMode>
)
