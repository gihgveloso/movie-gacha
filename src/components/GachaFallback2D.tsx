import type { GlobeCapsuleItem, MachinePhase } from './GachaCanvas3D';

interface GachaFallback2DProps {
  phase: MachinePhase;
  capsuleColor: string;
  globeCapsules: GlobeCapsuleItem[];
  onDialTap: () => void;
}

export default function GachaFallback2D({
  phase,
  capsuleColor,
  onDialTap,
}: GachaFallback2DProps) {
  const isSpinning = phase === 'spinning';

  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-4">
      <div className="relative w-full max-w-[340px] flex flex-col items-center">
        <svg viewBox="0 0 340 420" className="w-full h-auto" aria-hidden="true">
          {/* Soft radial floor shadow */}
          <ellipse cx="160" cy="398" rx="116" ry="13" fill="rgba(38, 26, 29, 0.18)" />

          {/* Right side antique brushed brass lever + crimson enamel ball (#B82546) */}
          <g
            transform={isSpinning ? 'translate(254, 226) rotate(28)' : 'translate(254, 226) rotate(0)'}
            style={{ transition: 'transform 260ms cubic-bezier(0.25, 1, 0.5, 1)' }}
          >
            <rect x="-8" y="-12" width="24" height="24" rx="6" fill="#D4A459" stroke="#24191C" strokeWidth="2.6" />
            <rect x="6" y="-12" width="14" height="10" rx="3" fill="#C99648" stroke="#24191C" strokeWidth="2.2" />
            <rect x="8" y="-100" width="11" height="98" rx="5.5" fill="#D4A459" stroke="#24191C" strokeWidth="2.6" />
            <circle cx="13.5" cy="-110" r="18" fill="#B82546" stroke="#24191C" strokeWidth="2.6" />
          </g>

          {/* Stepped Deep Raspberry-Rose Plinth Base (#B23554) */}
          <rect x="58" y="366" width="204" height="20" rx="7" fill="#B23554" stroke="#261A1D" strokeWidth="2.8" />

          {/* Slimmer, Taller Arched Cabinet Outer Body (#B23554) */}
          <path
            d="M 68 368 L 68 128 A 92 92 0 0 1 252 128 L 252 368 Z"
            fill="#B23554"
            stroke="#261A1D"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* Crevice AO Shadow above Plinth */}
          <rect x="68" y="360" width="184" height="7" fill="rgba(26, 9, 14, 0.45)" />

          {/* Sculpted Deep Cherry Burgundy Upper Arch Dome (#7A1D36) */}
          <path
            d="M 78 130 A 82 82 0 0 1 242 130 Z"
            fill="#7A1D36"
            stroke="#261A1D"
            strokeWidth="2.4"
          />

          {/* Ambient occlusion shadow tucked under upper brass arch */}
          <path
            d="M 81 130 A 79 79 0 0 1 239 130"
            fill="none"
            stroke="rgba(26, 9, 14, 0.48)"
            strokeWidth="6"
          />

          {/* Deep Cherry Burgundy Recessed Surround (#7A1D36) behind Reel Window */}
          <rect x="82" y="139" width="156" height="98" rx="12" fill="#7A1D36" stroke="#261A1D" strokeWidth="2.2" />

          {/* Antique Brass Arch Trim & Side Rails (#D4A459) */}
          <path
            d="M 76 368 L 76 128 A 84 84 0 0 1 244 128 L 244 368"
            fill="none"
            stroke="#D4A459"
            strokeWidth="9"
          />
          <path
            d="M 76 368 L 76 128 A 84 84 0 0 1 244 128 L 244 368"
            fill="none"
            stroke="#261A1D"
            strokeWidth="2.2"
          />

          {/* Lower Belly Panel: Rich Dusty Rose (#C95475) framed by Antique Brass (#D4A459) */}
          <rect x="81" y="280" width="158" height="84" rx="6" fill="#D4A459" stroke="#261A1D" strokeWidth="2.2" />
          <rect x="87" y="286" width="146" height="72" rx="4" fill="#C95475" stroke="#261A1D" strokeWidth="2" />
          <rect x="93" y="292" width="134" height="60" rx="3" fill="none" stroke="#D4A459" strokeWidth="1.2" />
          {/* Heavy cast shadow under button deck tray */}
          <rect x="81" y="280" width="158" height="10" fill="rgba(26, 9, 14, 0.45)" />

          {/* Horizontal Brass Chord Bar + Cast Shadow */}
          <rect x="76" y="137" width="168" height="6" fill="rgba(26, 9, 14, 0.4)" />
          <rect x="76" y="128" width="168" height="9" rx="3" fill="#D4A459" stroke="#261A1D" strokeWidth="2.2" />

          {/* Antique Cream-Ivory Marquee Plate (#EFE7D8) + Deep Bevel Shadow + 5 Deep Berry-Crimson Hearts (#9E2A47) */}
          <rect x="94" y="72" width="132" height="34" rx="17" fill="#EFE7D8" stroke="#D4A459" strokeWidth="4.5" />
          <rect x="97" y="75" width="126" height="28" rx="14" fill="none" stroke="rgba(75, 24, 37, 0.55)" strokeWidth="2.2" />
          <rect x="92" y="70" width="136" height="38" rx="19" fill="none" stroke="#261A1D" strokeWidth="2.2" />
          {[112, 136, 160, 184, 208].map((hx, idx) => (
            <g key={hx}>
              <path
                d={`M ${hx + 1.8} 97.8 C ${hx - 6} 91.5 ${hx - 6} 83 ${hx - 1.5} 83 C ${hx + 0.5} 83 ${hx + 1.8} 86 ${hx + 1.8} 86 C ${hx + 1.8} 86 ${hx + 2.8} 83 ${hx + 4.8} 83 C ${hx + 9} 83 ${hx + 9} 91.5 ${hx + 1.8} 97.8 Z`}
                fill="rgba(36, 25, 28, 0.46)"
              />
              <path
                d={`M ${hx} 96 C ${hx - 7.5} 90 ${hx - 7.5} 81.5 ${hx - 2.8} 81.5 C ${hx - 1} 81.5 ${hx} 84.5 ${hx} 84.5 C ${hx} 84.5 ${hx + 1} 81.5 ${hx + 2.8} 81.5 C ${hx + 7.5} 81.5 ${hx + 7.5} 90 ${hx} 96 Z`}
                fill={isSpinning && idx % 2 === 0 ? '#FFD166' : '#9E2A47'}
                stroke="#24191C"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <ellipse cx={hx - 2.8} cy={84.8} rx="1.2" ry="0.8" transform={`rotate(-25 ${hx - 2.8} 84.8)`} fill="#FFE9EE" />
            </g>
          ))}

          {/* Deep Theater Charcoal Interior (#1E191C) */}
          <rect x="88" y="145" width="144" height="86" rx="11" fill="#1E191C" stroke="#D4A459" strokeWidth="5" />
          <rect x="85" y="142" width="150" height="92" rx="13" fill="none" stroke="#24191C" strokeWidth="2.4" />

          {/* Reel 1: Ivory Card w/ Netflix N */}
          <rect x="96" y="153" width="38" height="58" rx="5" fill="#FAF4E8" stroke="#24191C" strokeWidth="2" />
          <path d="M107 167 H112 V197 H107 Z M118 167 H123 V197 H118 Z" fill="#B8131A" />
          <path d="M107 167 L112 167 L123 197 L118 197 Z" fill="#E5232A" />

          {/* Reel 2: Vivid Coco Mini Poster */}
          <rect x="141" y="153" width="38" height="58" rx="5" fill="#FAF4E8" stroke="#24191C" strokeWidth="2" />
          <rect x="145" y="157" width="30" height="39" rx="3" fill="#4E2A6A" stroke="#24191C" strokeWidth="1.4" />
          <circle cx="160" cy="176" r="8.5" fill="#F2D388" stroke="#24191C" strokeWidth="1.4" />
          <text x="160" y="205" textAnchor="middle" fill="#24191C" fontSize="6" fontWeight="900" fontFamily="Fraunces, Georgia, serif">
            COCO
          </text>

          {/* Reel 3: Warm Marigold & Cream Teacup Token */}
          <rect x="186" y="153" width="38" height="58" rx="5" fill="#FAF4E8" stroke="#24191C" strokeWidth="2" />
          <circle cx="205" cy="178" r="13" fill="#F2D388" stroke="#24191C" strokeWidth="1.6" />
          <path d="M198 175 H212 C212 183 200 183 198 175 Z" fill="#FAF4E8" stroke="#24191C" strokeWidth="1.2" />

          {/* Engraved Antique Brass Labels under each reel */}
          {[
            { x: 96, txt: 'STREAMING' },
            { x: 141, txt: 'FILME' },
            { x: 186, txt: 'VIBE' },
          ].map((lbl) => (
            <g key={lbl.txt}>
              <rect x={lbl.x} y="216" width="38" height="10" rx="2" fill="#D4A459" stroke="#261A1D" strokeWidth="1.2" />
              <text x={lbl.x + 19} y="223" textAnchor="middle" fill="#261A1D" fontSize="4.8" fontWeight="800" fontFamily="Plus Jakarta Sans, sans-serif">
                {lbl.txt}
              </text>
            </g>
          ))}

          {/* Slanted Deep Maroon-Espresso Deck (#4A1523) + Gold Rim + Marigold/Pink/Sage Buttons */}
          <path d="M 76 244 L 244 244 L 254 280 L 66 280 Z" fill="#4A1523" stroke="#261A1D" strokeWidth="2.6" strokeLinejoin="round" />
          <rect x="96" y="247" width="128" height="27" rx="6" fill="#4A1523" stroke="#D4A459" strokeWidth="2.6" />

          {/* Button bezels + grounded tactile caps */}
          <circle cx="122" cy="262" r="13.2" fill="#24191C" />
          <circle cx="122" cy="261.5" r="11.5" fill="#D4A459" stroke="#24191C" strokeWidth="1.5" />
          <circle cx="122" cy="259.5" r="9.5" fill="#F2D388" stroke="#24191C" strokeWidth="2" />

          <circle cx="160" cy="262" r="14.7" fill="#24191C" />
          <circle cx="160" cy="261.5" r="13" fill="#D4A459" stroke="#24191C" strokeWidth="1.5" />
          <circle cx="160" cy="259.5" r="11" fill="#E04672" stroke="#24191C" strokeWidth="2" />

          <circle cx="198" cy="262" r="13.2" fill="#24191C" />
          <circle cx="198" cy="261.5" r="11.5" fill="#D4A459" stroke="#24191C" strokeWidth="1.5" />
          <circle cx="198" cy="259.5" r="9.5" fill="#3B7853" stroke="#24191C" strokeWidth="2" />

          {/* Centered Ticket Dispenser Slot w/ Deep Burgundy Recess (#7A1D36) + Heavy Slot Shadows — EMPTY AT IDLE! */}
          <rect x="106" y="302" width="108" height="36" rx="8" fill="#7A1D36" stroke="#24191C" strokeWidth="1.8" />
          <rect x="110" y="334" width="100" height="6" rx="2" fill="rgba(26, 9, 14, 0.5)" />
          <rect x="112" y="308" width="96" height="24" rx="6" fill="#1E191C" stroke="#D4A459" strokeWidth="4" />
          <rect x="112" y="310" width="96" height="5" fill="rgba(26, 9, 14, 0.65)" />
          <rect x="110" y="306" width="100" height="28" rx="7" fill="none" stroke="#24191C" strokeWidth="2.2" />

          {/* Ticket emerges ONLY during spin */}
          {isSpinning && (
            <g transform="translate(160, 344)">
              <rect x="-32" y="-12" width="64" height="44" rx="5" fill="#FAF3E6" stroke="#261A1D" strokeWidth="2.2" />
              <rect x="-26" y="-7" width="52" height="10" fill={capsuleColor} stroke="#261A1D" strokeWidth="1" />
              <line x1="-26" y1="20" x2="26" y2="20" stroke="#261A1D" strokeWidth="1.8" strokeDasharray="4 3" />
            </g>
          )}
        </svg>

        <button
          type="button"
          onClick={onDialTap}
          disabled={phase !== 'idle'}
          aria-label="Puxar alavanca ou apertar botão da máquina"
          className="pointer-events-auto absolute top-[58%] left-[38%] w-16 h-16 rounded-full opacity-0 cursor-pointer disabled:cursor-default"
        >
          Girar
        </button>
        <button
          type="button"
          onClick={onDialTap}
          disabled={phase !== 'idle'}
          aria-label="Puxar alavanca lateral"
          className="pointer-events-auto absolute top-[24%] right-[4%] w-16 h-36 rounded-full opacity-0 cursor-pointer disabled:cursor-default"
        >
          Alavanca
        </button>
      </div>
    </div>
  );
}
