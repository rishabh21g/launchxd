import { cn } from "@/lib/utils"
import * as ResizablePrimitive from "react-resizable-panels"

function ResizablePanelGroup({
  className,
  ...props
}: ResizablePrimitive.GroupProps) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      className={cn(
        "flex h-full w-full aria-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  )
}

/** The library lets every panel scroll. Here what is inside does that itself, or bars flash up while a panel is resized. */
function ResizablePanel({ style, ...props }: ResizablePrimitive.PanelProps) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" style={{ overflow: "hidden", ...style }} {...props} />
}

/** The gap between two windows: a grip that lights up, and a resize cursor, over its whole width. */
function ResizableHandle({ className, ...props }: ResizablePrimitive.SeparatorProps) {
  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      className={cn(
        "group flex w-2 shrink-0 cursor-col-resize items-center justify-center outline-none aria-[orientation=horizontal]:h-2 aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:cursor-row-resize",
        className
      )}
      {...props}
    >
      <div className="h-10 w-1 group-aria-[orientation=horizontal]:rotate-90 rounded-full bg-border-strong transition-[height,background-color] group-hover:h-16 group-hover:bg-primary group-focus-visible:h-16 group-focus-visible:bg-primary group-data-[separator=active]:h-16 group-data-[separator=active]:bg-primary motion-reduce:transition-none" />
    </ResizablePrimitive.Separator>
  )
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup }
