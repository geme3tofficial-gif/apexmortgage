type UiIconName = "lock" | "support" | "star-half" | "shield-home";

export default function UiIcon({
  name,
  size = 16,
}: {
  name: UiIconName;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      focusable="false"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
      width={size}
    >
      {name === "lock" && (
        <>
          <rect height="10" rx="2" width="15" x="4.5" y="10.5" />
          <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
          <circle cx="12" cy="15.5" r="1" />
          <path d="M12 16.5v1.4" />
        </>
      )}
      {name === "support" && (
        <>
          <path d="M4.5 13v-1a7.5 7.5 0 0 1 15 0v1" />
          <path d="M4.5 12H7a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z" />
          <path d="M19.5 12H17a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2Z" />
          <path d="M19 19v.5a2 2 0 0 1-2 2h-2" />
        </>
      )}
      {name === "star-half" && (
        <>
          <path
            d="M12 3.7v13.02l-5.1 2.68.97-5.68-4.12-4.02 5.7-.83L12 3.7Z"
            fill="currentColor"
            stroke="none"
          />
          <path
            d="m12 3.7 2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.72l-5.1 2.68.97-5.68-4.12-4.02 5.7-.83L12 3.7Z"
            fill="none"
          />
        </>
      )}
      {name === "shield-home" && (
        <>
          <path d="M12 3 19 6v5c0 4.6-2.8 8.3-7 10-4.2-1.7-7-5.4-7-10V6l7-3Z" />
          <path d="m7.8 11.6 4.2-3.2 4.2 3.2v4.7H7.8v-4.7Z" />
          <path d="M10.5 16.3v-2.8h3v2.8" />
        </>
      )}
    </svg>
  );
}
