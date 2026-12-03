import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { ScrollBar } from "./scroll-area";
import "./select.css";

const VALUE_PREFIX = "option:";

type SelectProps = {
  "aria-label"?: string;
  children: ReactNode;
  disabled?: boolean;
  id?: string;
  onValueChange: (value: string) => void;
  value: string | number;
};

function SelectScrollViewport({ style, ...props }: ComponentPropsWithRef<typeof ScrollAreaPrimitive.Viewport>) {
  // Select uses the overflow shorthand. The scroll area owns both axes.
  const viewportStyle = { ...style };
  delete viewportStyle.overflow;
  return <ScrollAreaPrimitive.Viewport {...props} style={viewportStyle} />;
}

export function Select({
  "aria-label": ariaLabel,
  children,
  disabled,
  id,
  onValueChange,
  value,
}: SelectProps) {
  return (
    <SelectPrimitive.Root
      disabled={disabled}
      onValueChange={(next) => onValueChange(next.slice(VALUE_PREFIX.length))}
      value={VALUE_PREFIX + value}
    >
      <SelectPrimitive.Trigger aria-label={ariaLabel} className="select-trigger" id={id}>
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon asChild>
          <ChevronDown aria-hidden="true" size={15} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          align="start"
          className="select-content"
          collisionPadding={8}
          position="popper"
          sideOffset={5}
        >
          <ScrollAreaPrimitive.Root className="scroll-area select-scroll-area" data-scroll-axis="vertical" type="auto">
            <SelectPrimitive.Viewport asChild>
              <SelectScrollViewport className="scroll-area__viewport select-viewport">
                {children}
              </SelectScrollViewport>
            </SelectPrimitive.Viewport>
            <ScrollBar orientation="vertical" />
          </ScrollAreaPrimitive.Root>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function SelectItem({ children, value }: { children: ReactNode; value: string | number }) {
  return (
    <SelectPrimitive.Item className="select-item" value={VALUE_PREFIX + value}>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="select-indicator">
        <Check aria-hidden="true" size={15} />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}
