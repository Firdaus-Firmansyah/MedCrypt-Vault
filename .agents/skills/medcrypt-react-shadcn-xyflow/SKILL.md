---
name: medcrypt-react-shadcn-xyflow
description: >-
  Use when building, refactoring, or auditing MedCrypt-Vault React 18, TypeScript, Vite,
  Tailwind CSS, shadcn/ui components, accessibility, or interactive React Flow (@xyflow/react) diagrams.
---

# MedCrypt-Vault React, shadcn/ui & React Flow

Apply these standards for all frontend UI and interactive visualization work in `medcrypt-vault/frontend/`:

1. Read the detailed guides as needed:
   - React performance & composition: [react-best-practices.md](../../../skills/web-development/react-best-practices.md)
   - Medical PACS design system & a11y: [design-and-ui.md](../../../skills/design-and-ui.md)
2. Reuse shadcn/ui primitives under `src/components/ui/` and compose class names with `cn()`.
3. Use **`@xyflow/react`** (never legacy `reactflow`) with `import '@xyflow/react/dist/style.css'`, explicit container height, and `fitView` for any interactive flowchart or pipeline diagram.
4. Revoke `URL.createObjectURL` previews in cleanup effects to prevent memory leaks.
5. Verify with `npm run build` inside `medcrypt-vault/frontend` (0 TypeScript/Vite errors).
