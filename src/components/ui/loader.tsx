import { cn } from "@/lib/utils";
import "./loader.css";

export function Loader({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "admission-loader",
        compact && "admission-loader--compact",
        className,
      )}
    />
  );
}
