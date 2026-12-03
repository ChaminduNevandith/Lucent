import type { WidgetInstance } from "../../types";
import { WidgetRenderer } from "../../widgets/WidgetHost";

/**
 * Renders a live widget at its real aspect ratio inside a bounded preview.
 * The widget styling is fully container-relative, so it stays proportional.
 */
export function WidgetPreviewFrame({
  instance,
  maxHeight = 360,
  background = true,
}: {
  instance: WidgetInstance;
  maxHeight?: number;
  background?: boolean;
}) {
  const ratio = instance.width / instance.height;
  return (
    <div
      className="relative flex w-full items-center justify-center overflow-hidden rounded-[16px] border border-white/[0.08]"
      style={{
        height: Math.min(maxHeight, 440),
        background: background
          ? "radial-gradient(90% 110% at 20% 0%, rgba(130,170,140,0.12), transparent 55%), radial-gradient(80% 100% at 90% 100%, rgba(100,120,180,0.1), transparent 50%), linear-gradient(140deg,#101418,#090c0f)"
          : undefined,
      }}
    >
      <div
        className="widget-preview-container relative overflow-hidden rounded-[var(--radius)] shadow-2xl"
        style={{
          width: `min(88%, ${ratio * 100}%)`,
          aspectRatio: `${instance.width} / ${instance.height}`,
          maxHeight: "88%",
          containerType: "inline-size",
        }}
      >
        <div className="widget-card h-full w-full">
          <div className="h-full w-full">
            <WidgetRenderer instance={instance} preview />
          </div>
        </div>
      </div>
    </div>
  );
}
