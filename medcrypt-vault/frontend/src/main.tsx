import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { Toaster } from "sonner"
import "./index.css"
import App from "./App.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <Toaster
      theme="light"
      richColors
      position="bottom-right"
      toastOptions={{
        className:
          "border border-[#E2E8F0] bg-white text-[#1E293B] shadow-[0_10px_25px_rgba(18,168,157,0.12)]",
      }}
    />
  </StrictMode>
)
