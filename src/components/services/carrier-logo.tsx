import logo0 from "@/assets/carriers/t-mobile.svg";
import logo1 from "@/assets/carriers/verizon.svg";
import logo2 from "@/assets/carriers/att.png";
import logo3 from "@/assets/carriers/cricket.png";
import logo4 from "@/assets/carriers/simple-mobile.png";
import logo5 from "@/assets/carriers/tracfone.png";
import logo6 from "@/assets/carriers/h2o.png";
import logo7 from "@/assets/carriers/lyca.png";
import logo8 from "@/assets/carriers/gen-mobile.png";
import { cn } from "@/lib/utils";

const LOGOS: Record<string, string> = {
  "t-mobile": logo0,
  verizon: logo1,
  att: logo2,
  cricket: logo3,
  "simple-mobile": logo4,
  tracfone: logo5,
  h2o: logo6,
  lyca: logo7,
  "gen-mobile": logo8,
};

// Some logo files are mostly empty margin around a small mark; zoom those to match the others.
const ZOOM: Record<string, number> = { h2o: 2.4, "simple-mobile": 1.7 };

export function CarrierLogo({
  id,
  name,
  className,
}: {
  id: string;
  name: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-10 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-brand-surface px-2",
        className,
      )}
    >
      <img
        src={LOGOS[id]}
        alt={`${name} logo`}
        width={100}
        height={40}
        className="max-h-full w-full object-contain"
        style={ZOOM[id] ? { scale: String(ZOOM[id]) } : undefined}
        decoding="async"
      />
    </span>
  );
}
