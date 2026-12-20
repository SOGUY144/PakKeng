import type { WordPicture as PictureId } from "./buddyScript";

/**
 * ภาพประกอบคำในบอลลูนคำพูด (วาดเองทั้งหมดเป็น SVG) — สีพาสเทลแบบเดียวกับ components/Art.tsx
 * ไม่ใช้น้ำเงินหรือส้ม (สงวนไว้สื่อค่าลมปาก/เสียงจมูก)
 */
const LINE = "#3a3f55";

export function WordPicture({ id, size = 72 }: { id: PictureId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      {id === "throw" ? (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 62 Q30 12 58 24" fill="none" stroke="#c7b5ff" strokeWidth="4" strokeDasharray="2 8" />
          <circle cx="58" cy="28" r="15" fill="#ffb3d1" stroke={LINE} strokeWidth="3" />
          <path d="M44 25 Q58 34 72 24" fill="none" stroke={LINE} strokeWidth="2.5" />
          <path d="M55 13.5 Q50 28 56 43" fill="none" stroke={LINE} strokeWidth="2.5" />
          <path d="M14 70 l8 -6 M8 60 l9 -2" stroke="#9b8ad6" strokeWidth="3" />
        </g>
      ) : id === "crab" ? (
        <g stroke={LINE} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
          <path d="M16 58 l-8 8 M22 62 l-6 9 M64 58 l8 8 M58 62 l6 9" fill="none" />
          <path d="M14 30 q-8 -14 4 -18 q-2 8 6 10 z" fill="#f7788c" />
          <path d="M66 30 q8 -14 -4 -18 q2 8 -6 10 z" fill="#f7788c" />
          <path d="M18 34 l4 8 M62 34 l-4 8" fill="none" />
          <ellipse cx="40" cy="52" rx="25" ry="16" fill="#f7788c" />
          <path d="M30 36 v-8 M50 36 v-8" fill="none" />
          <circle cx="30" cy="25" r="5" fill="#fff" />
          <circle cx="50" cy="25" r="5" fill="#fff" />
          <circle cx="31" cy="25.5" r="2.2" fill={LINE} stroke="none" />
          <circle cx="51" cy="25.5" r="2.2" fill={LINE} stroke="none" />
          <path d="M35 55 q5 4 10 0" fill="none" strokeWidth="2.5" />
          <ellipse cx="28" cy="52" rx="3.5" ry="2.2" fill="#ffc9d8" stroke="none" />
          <ellipse cx="52" cy="52" rx="3.5" ry="2.2" fill="#ffc9d8" stroke="none" />
        </g>
      ) : id === "fish" ? (
        <g stroke={LINE} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
          <path d="M58 40 l16 -13 v26 z" fill="#ffb3d1" />
          <ellipse cx="36" cy="40" rx="26" ry="18" fill="#cdbaf6" />
          <path d="M30 23 q8 -10 16 -1" fill="#ffb3d1" />
          <circle cx="24" cy="36" r="5.5" fill="#fff" />
          <circle cx="23" cy="36.5" r="2.6" fill={LINE} stroke="none" />
          <path d="M14 46 q4 3 8 0" fill="none" strokeWidth="2.5" />
          <path d="M40 32 q5 8 0 16 M48 33 q4 7 0 14" fill="none" stroke="#a593e0" strokeWidth="2.5" />
        </g>
      ) : (
        <g stroke={LINE} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
          <path d="M16 34 L18 10 L34 24 M64 34 L62 10 L46 24" fill="#cbc4d8" />
          <path d="M20 26 L21 16 L28 22 M60 26 L59 16 L52 22" fill="#ffc9d8" stroke="none" />
          <ellipse cx="40" cy="44" rx="27" ry="23" fill="#cbc4d8" />
          <circle cx="30" cy="41" r="3.6" fill={LINE} stroke="none" />
          <circle cx="50" cy="41" r="3.6" fill={LINE} stroke="none" />
          <circle cx="31.2" cy="39.6" r="1.2" fill="#fff" stroke="none" />
          <circle cx="51.2" cy="39.6" r="1.2" fill="#fff" stroke="none" />
          <path d="M37.5 49 h5 l-2.5 3 z" fill="#ff9cbc" strokeWidth="1.5" />
          <path d="M35 54 q2.5 3 5 0 q2.5 3 5 0" fill="none" strokeWidth="2.2" />
          <path d="M8 46 l14 1 M9 54 l13 -3 M72 46 l-14 1 M71 54 l-13 -3" fill="none" stroke="#867b9c" strokeWidth="2" />
          <ellipse cx="25" cy="50" rx="4" ry="2.4" fill="#ffc9d8" stroke="none" />
          <ellipse cx="55" cy="50" rx="4" ry="2.4" fill="#ffc9d8" stroke="none" />
        </g>
      )}
    </svg>
  );
}
