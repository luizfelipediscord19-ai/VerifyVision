import logo from "@/assets/za-logo.png";

interface Props {
  size?: number;
  animated?: boolean;
  className?: string;
}

export function ZaLogo({ size = 120, animated = true, className = "" }: Props) {
  return (
    <div
      className={`relative inline-block ${className}`}
      style={{ width: size, height: size, perspective: "800px" }}
    >
      <div
        className={animated ? "animate-float" : ""}
        style={{ width: "100%", height: "100%", transformStyle: "preserve-3d" }}
      >
        <img
          src={logo}
          alt="ZA"
          className={animated ? "animate-pulse-glow" : ""}
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </div>
    </div>
  );
}
