"use client"

import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

// Lets shared components (dialog/sheet close buttons) add a tooltip only where a provider exists:
// Radix throws for a Tooltip outside one, and the citizen app mounts none on most pages.
const TooltipProviderPresent = React.createContext(false)

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipProviderPresent.Provider value={true}>
      <TooltipPrimitive.Provider
        data-slot="tooltip-provider"
        delayDuration={delayDuration}
        {...props}
      />
    </TooltipProviderPresent.Provider>
  )
}

function Tooltip({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

// Names an icon-only or ambiguous control on hover and keyboard focus. `children` must be one
// element that forwards its ref (a Button, or a Radix trigger with asChild). Focus that a dialog
// moves on open, or that follows a click, is not keyboard focus, so it opens no tooltip.
function Hint({
  label,
  side,
  children,
}: {
  label: React.ReactNode
  side?: React.ComponentProps<typeof TooltipPrimitive.Content>["side"]
  children: React.ReactElement
}) {
  const present = React.useContext(TooltipProviderPresent)
  const [open, setOpen] = React.useState(false)
  const hovered = React.useRef(false)
  if (!present) return children
  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        if (next && !hovered.current && !document.activeElement?.matches(":focus-visible")) return
        setOpen(next)
      }}
    >
      <TooltipTrigger
        asChild
        onPointerEnter={() => { hovered.current = true }}
        onPointerLeave={() => { hovered.current = false }}
      >
        {children}
      </TooltipTrigger>
      {/* Unmounted the moment it closes: a closing tooltip left mounted still takes Escape, so an
          Escape meant for the drawer or dialog behind it did nothing. */}
      {open && <TooltipContent collisionPadding={8} side={side} sideOffset={6}>{label}</TooltipContent>}
    </Tooltip>
  )
}

export { Hint, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
