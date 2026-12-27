import type { TopicCategory } from '@echo-lingo/contracts';
import type { ReactNode } from 'react';

/** Soft pastel backdrop behind the partner avatar for each topic category. */
const SCENES: Record<TopicCategory, () => ReactNode> = {
  everyday: EverydayScene,
  situations: SituationsScene,
  work_study: WorkStudyScene,
  travel: TravelScene,
  health: HealthScene,
  technology: TechnologyScene,
  culture: CultureScene,
  society: SocietyScene,
};

/** Decorative 96x96 backdrop matching the conversation topic group; top-right stays clear for the thinking bubble. */
export function AvatarScene({ category }: { category: TopicCategory }) {
  return (
    <svg
      aria-hidden
      data-scene={category}
      viewBox="0 0 96 96"
      className="pointer-events-none absolute inset-0 size-full"
    >
      {SCENES[category]()}
    </svg>
  );
}

function EverydayScene() {
  return (
    <>
      <rect width="96" height="96" fill="#FFF9F2" />
      <rect y="68" width="96" height="28" fill="#FDEBD6" />
      <rect
        x="5"
        y="14"
        width="17"
        height="26"
        rx="2"
        fill="#FFFFFF"
        stroke="#F3CCA2"
        strokeWidth="1.5"
      />
      <path d="M13.5 14v26M5 27h17" stroke="#F3CCA2" strokeWidth="1.2" />
      <path d="M80 42h6l2 10H78Z" fill="#F9CFA0" />
      <path d="M83 52v20M79 72h8" stroke="#E5B27E" strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="12" cy="64" rx="5" ry="7" fill="#CBE8C8" />
      <rect x="9" y="68" width="6" height="7" rx="1.5" fill="#EEC09B" />
    </>
  );
}

function SituationsScene() {
  return (
    <>
      <rect width="96" height="96" fill="#FFF7FA" />
      <rect y="66" width="96" height="30" fill="#FCE5EE" />
      <path d="M0 66h96" stroke="#F3BFD2" strokeWidth="2" />
      <circle cx="14" cy="24" r="7.5" fill="#FFFFFF" stroke="#F2B8CD" strokeWidth="1.5" />
      <path d="M14 20v4.5l3 2" stroke="#D888A4" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M77 63a6 6 0 0 1 12 0Z" fill="#F2AFC7" />
      <circle cx="83" cy="56.5" r="1.4" fill="#E394B1" />
      <rect x="75.5" y="63" width="15" height="2.5" rx="1" fill="#E394B1" />
    </>
  );
}

function WorkStudyScene() {
  return (
    <>
      <rect width="96" height="96" fill="#F5F9FF" />
      <rect y="68" width="96" height="28" fill="#E4EEFD" />
      <rect
        x="4"
        y="16"
        width="20"
        height="26"
        rx="2"
        fill="#FFFFFF"
        stroke="#BDD5F7"
        strokeWidth="1.5"
      />
      <rect x="8" y="31" width="3" height="7" rx="0.8" fill="#9AC0F4" />
      <rect x="13" y="26" width="3" height="12" rx="0.8" fill="#7CAEEF" />
      <rect x="18" y="22" width="3" height="16" rx="0.8" fill="#B5D1F8" />
      <rect x="75" y="36" width="17" height="32" rx="1.5" fill="#DCEAFB" />
      <rect x="77.5" y="40" width="3.5" height="10" rx="0.8" fill="#96BEF3" />
      <rect x="82" y="42" width="3.5" height="8" rx="0.8" fill="#B5D1F8" />
      <rect x="86.5" y="39" width="3" height="11" rx="0.8" fill="#7CAEEF" />
      <path d="M75 52h17" stroke="#BDD5F7" strokeWidth="1.5" />
    </>
  );
}

function TravelScene() {
  return (
    <>
      <rect width="96" height="96" fill="#F3FAFF" />
      <rect y="66" width="96" height="30" fill="#E1F1FD" />
      <path d="M0 46h96M18 0v66M78 28v38" stroke="#D2EAFC" strokeWidth="1.3" />
      <path d="M7 23l12-4 3 1.5-5 3.5 3 3-2 1-3.5-2.5-4.5 1.5-1-1.5 2-1.5Z" fill="#8AC5F0" />
      <path d="M6 34a4 4 0 0 1 7-2 5 5 0 0 1 8 2Z" fill="#FFFFFF" />
      <rect x="79" y="40" width="12" height="10" rx="1.5" fill="#BCE0FA" />
      <rect x="83" y="50" width="4" height="16" fill="#CBE6FB" />
    </>
  );
}

function HealthScene() {
  return (
    <>
      <rect width="96" height="96" fill="#FFF6F6" />
      <rect y="68" width="96" height="28" fill="#FDE6E6" />
      <rect
        x="5"
        y="16"
        width="18"
        height="24"
        rx="3"
        fill="#FFFFFF"
        stroke="#F6C6C6"
        strokeWidth="1.5"
      />
      <path
        d="M8 28h3l2-4 2.5 8 2-4H20"
        fill="none"
        stroke="#EE9B9B"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="76" y="52" width="3.5" height="9" rx="1.2" fill="#EEA3A3" />
      <rect x="88.5" y="52" width="3.5" height="9" rx="1.2" fill="#EEA3A3" />
      <rect x="79.5" y="55" width="9" height="3" rx="1" fill="#F5BDBD" />
    </>
  );
}

function TechnologyScene() {
  return (
    <>
      <rect width="96" height="96" fill="#F8F6FF" />
      <rect y="66" width="96" height="30" fill="#EAE4FE" />
      <rect
        x="4"
        y="24"
        width="20"
        height="16"
        rx="2"
        fill="#FFFFFF"
        stroke="#C7B8FA"
        strokeWidth="1.5"
      />
      <path d="M8 29h8M8 33h12M8 36.5h6" stroke="#A792F5" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M14 40v5M10 45h8" stroke="#C7B8FA" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="77" y="40" width="13" height="26" rx="2" fill="#DDD4FD" />
      <circle cx="81" cy="46" r="1.4" fill="#9D85F2" />
      <circle cx="85.5" cy="46" r="1.4" fill="#B9A7F8" />
      <path d="M80 53h7M80 57h7" stroke="#BFB0F8" strokeWidth="1.4" strokeLinecap="round" />
    </>
  );
}

function CultureScene() {
  return (
    <>
      <rect width="96" height="96" fill="#FFFBF1" />
      <rect y="68" width="96" height="28" fill="#F9EBC8" />
      <path d="M0 0h17c-1 22-4 44-9 68H0Z" fill="#F8DDA0" />
      <path d="M96 32v36h-9c-3-12-4-24-2-36Z" fill="#F8DDA0" />
      <path
        d="M17 24v-8l7-2v8"
        fill="none"
        stroke="#E4B85D"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="15.5" cy="24.5" r="2" fill="#E4B85D" />
      <circle cx="22.5" cy="22.5" r="2" fill="#E4B85D" />
    </>
  );
}

function SocietyScene() {
  return (
    <>
      <rect width="96" height="96" fill="#F4FBF6" />
      <path d="M0 66q26-8 52-2t44 2v30H0Z" fill="#DCF3E3" />
      <circle cx="14" cy="14" r="5" fill="#FDE59B" />
      <rect x="12.5" y="50" width="3.5" height="16" rx="1" fill="#D7B899" />
      <circle cx="14" cy="42" r="9.5" fill="#B5E5C5" />
      <circle cx="9.5" cy="46" r="6" fill="#C7ECD3" />
      <rect x="75" y="57" width="16" height="3" rx="1" fill="#B3DEC2" />
      <path
        d="M77 60v6M89 60v6M76 53h14"
        stroke="#9ACFA9"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </>
  );
}
