import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function IconBase({ size = 18, children, ...props }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 1.75v2.5M12 19.75v2.5M4.76 4.76l1.77 1.77M17.47 17.47l1.77 1.77M1.75 12h2.5M19.75 12h2.5M4.76 19.24l1.77-1.77M17.47 6.53l1.77-1.77" />
    </IconBase>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20.2 14.15A8.5 8.5 0 1 1 9.85 3.8a7 7 0 0 0 10.35 10.35Z" />
    </IconBase>
  );
}

export function SparkleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m12 2 1.85 5.15L19 9l-5.15 1.85L12 16l-1.85-5.15L5 9l5.15-1.85Z" />
      <path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z" />
    </IconBase>
  );
}

export function FireIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12.33 2.75c.32 2.42-1 3.9-2.2 5.2-1.24 1.34-2.38 2.57-2.38 4.65a4.25 4.25 0 0 0 8.5 0c0-2.7-1.64-4.36-2.93-5.66-.9-.9-1.67-1.68-1-4.19Z" />
      <path d="M12 13.25c.65.73 1.25 1.49 1.25 2.55a1.25 1.25 0 0 1-2.5 0c0-.86.42-1.48 1.25-2.55Z" />
    </IconBase>
  );
}

export function TrayIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 14h18" />
      <path d="M5 14a7 7 0 0 1 14 0" />
      <path d="M4 14v3.25A2.75 2.75 0 0 0 6.75 20h10.5A2.75 2.75 0 0 0 20 17.25V14" />
    </IconBase>
  );
}

export function CartIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 8h15l-1.4 8.2A2 2 0 0 1 17.62 18H9.2a2 2 0 0 1-1.97-1.64L5.2 6H3" />
      <circle cx="9" cy="20.25" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="20.25" r="1.1" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function ArrowsHorizontalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 12h16" />
      <path d="m8 8-4 4 4 4" />
      <path d="m16 8 4 4-4 4" />
    </IconBase>
  );
}

export function MapPinIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11Z" />
      <circle cx="12" cy="10" r="2.25" />
    </IconBase>
  );
}

export function HandIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8.5 11V5.75a1.25 1.25 0 1 1 2.5 0V10" />
      <path d="M11 10V4.75a1.25 1.25 0 1 1 2.5 0V10" />
      <path d="M13.5 10V5.75a1.25 1.25 0 1 1 2.5 0v7.5c0 3.18-2.57 5.75-5.75 5.75H10A5 5 0 0 1 5 14v-1.5a1.5 1.5 0 0 1 3 0V14" />
    </IconBase>
  );
}

export function GiftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 10h16v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9Z" />
      <path d="M2.75 10h18.5V6.75H2.75Z" />
      <path d="M12 6.75V21" />
      <path d="M9.5 6.75s-2.75 0-2.75-2.25A1.75 1.75 0 0 1 8.5 2.75C10.5 2.75 12 6.75 12 6.75" />
      <path d="M14.5 6.75s2.75 0 2.75-2.25a1.75 1.75 0 0 0-1.75-1.75C13.5 2.75 12 6.75 12 6.75" />
    </IconBase>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.25 4.25" />
    </IconBase>
  );
}

export function XIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 6 18 18" />
      <path d="M18 6 6 18" />
    </IconBase>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.75 8.25h14.5A1.75 1.75 0 0 1 21 10v8.25A1.75 1.75 0 0 1 19.25 20H4.75A1.75 1.75 0 0 1 3 18.25V10a1.75 1.75 0 0 1 1.75-1.75Z" />
      <path d="m8.25 8.25 1.2-2.25h5.1l1.2 2.25" />
      <circle cx="12" cy="14" r="3.25" />
    </IconBase>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 11a8 8 0 0 0-14.65-4.4" />
      <path d="M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.65 4.4" />
      <path d="M20 20v-4.5h-4.5" />
    </IconBase>
  );
}

export function ChatIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.25 6.25h13.5A1.75 1.75 0 0 1 20.5 8v7a1.75 1.75 0 0 1-1.75 1.75H11l-4.5 3v-3H5.25A1.75 1.75 0 0 1 3.5 15V8a1.75 1.75 0 0 1 1.75-1.75Z" />
    </IconBase>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8 3.5h8v3.25A4 4 0 0 1 12 10.75 4 4 0 0 1 8 6.75V3.5Z" />
      <path d="M9.5 10.25V13a2.5 2.5 0 0 0 5 0v-2.75" />
      <path d="M9 20.5h6" />
      <path d="M12 15.5v5" />
      <path d="M8 5H5.75A1.75 1.75 0 0 0 4 6.75v.5A3.75 3.75 0 0 0 7.75 11h.5" />
      <path d="M16 5h2.25A1.75 1.75 0 0 1 20 6.75v.5A3.75 3.75 0 0 1 16.25 11h-.5" />
    </IconBase>
  );
}

export function PencilIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m15.5 5.5 3 3" />
      <path d="M4.75 19.25 6 14.75l9.9-9.9a2.12 2.12 0 1 1 3 3l-9.9 9.9-4.5 1.5Z" />
    </IconBase>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <IconBase strokeWidth="2" {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </IconBase>
  );
}
