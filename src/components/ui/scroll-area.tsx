import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../../lib/utils";
import "./scroll-area.css";

type ScrollAreaProps = ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> & {
  orientation?: "vertical" | "horizontal" | "both";
  viewportProps?: ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Viewport>;
  viewportRef?: Ref<HTMLDivElement>;
};

export function ScrollArea({
  children,
  className,
  orientation = "vertical",
  type = "auto",
  viewportProps,
  viewportRef,
  ...props
}: ScrollAreaProps) {
  return (
    <ScrollAreaPrimitive.Root
      {...props}
      className={cn("scroll-area", className)}
      data-scroll-axis={orientation}
      type={type}
    >
      <ScrollAreaPrimitive.Viewport
        {...viewportProps}
        className={cn("scroll-area__viewport", viewportProps?.className)}
        ref={viewportRef}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      {orientation !== "horizontal" && <ScrollBar orientation="vertical" />}
      {orientation !== "vertical" && <ScrollBar orientation="horizontal" />}
      {orientation === "both" && <ScrollAreaPrimitive.Corner className="scroll-area__corner" />}
    </ScrollAreaPrimitive.Root>
  );
}

export function ScrollBar({ orientation }: { orientation: "vertical" | "horizontal" }) {
  return (
    <ScrollAreaPrimitive.Scrollbar className="scroll-area__bar" orientation={orientation}>
      <ScrollAreaPrimitive.Thumb className="scroll-area__thumb" />
    </ScrollAreaPrimitive.Scrollbar>
  );
}
