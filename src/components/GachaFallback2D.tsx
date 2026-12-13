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
      <div className="relative w-full max-w-[330px] flex flex-col items-center">
        <svg viewBox="0 0 340 420" className="w-full h-auto" aria-hidden="true">
          {/* Soft floor shadow */}
          <ellipse cx="160" cy="398" rx="116" ry="13" fill="rgba(38, 28, 31, 0.16)" />

          {/* Right side matte antique brushed gold lever + matte cherry red ball (#B8294B) */}
          <g
            transform={isSpinning ? 'translate(254, 226) rotate(28)' : 'translate(254, 226) rotate(0)'}
            style={{ transition: 'transform 260ms cubic-bezier(0.25, 1, 0.5, 1)' }}
          >
            <rect x="-8" y="-12" width="24" height="24" rx="6" fill="#D4A459" stroke="#261C1F" strokeWidth="2.6" />
            <rect x="8" y="-100" width="11" height="98" rx="5.5" fill="#D4A459" stroke="#261C1F" strokeWidth="2.6" />
            <circle cx="13.5" cy="-110" r="18" fill="#B8294B" stroke="#261C1F" strokeWidth="2.6" />
          </g>

          {/* Stepped Vintage Rosewood Plinth Base (#C94A6E) */}
          <rect x="58" y="366" width="204" height="20" rx="7" fill="#C94A6E" stroke="#261C1F" strokeWidth="2.8" />

          {/* Slimmer, Taller Arched Cabinet Outer Body (#C94A6E) */}
          <path
            d="M 68 368 L 68 128 A 92 92 0 0 1 252 128 L 252 368 Z"
            fill="#C94A6E"
            stroke="#261C1F"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* Soft Warm Almond Cream Upper Front Faceplate (#F6EFE4) */}
          <path
            d="M 78 248 L 78 130 A 82 82 0 0 1 242 130 L 242 248 Z"
            fill="#F6EFE4"
            stroke="#261C1F"
            strokeWidth="2.4"
          />

          {/* Warm Antique Brushed Gold Arch Trim & Side Rails (#D4A459) */}
          <path
            d="M 76 368 L 76 128 A 84 84 0 0 1 244 128 L 244 368"
            fill="none"
            stroke="#D4A459"
            strokeWidth="9"
          />
          <path
            d="M 76 368 L 76 128 A 84 84 0 0 1 244 128 L 244 368"
            fill="none"
            stroke="#261C1F"
            strokeWidth="2.2"
          />

          {/* Lower Belly Panel: Blush-Rose (#E67A9A) framed by Antique Brushed Gold (#D4A459) */}
          <rect x="81" y="280" width="158" height="84" rx="6" fill="#D4A459" stroke="#261C1F" strokeWidth="2.2" />
          <rect x="87" y="286" width="146" height="72" rx="4" fill="#E67A9A" stroke="#261C1F" strokeWidth="2" />
          <rect x="76" y="128" width="168" height="9" rx="3" fill="#D4A459" stroke="#261C1F" strokeWidth="2.2" />

          {/* Parchment (#EDE3D2) & Gold Marquee Plate + 5 Cherry-Coral Hearts (#E84870) w/ Crisp #261C1F Outlines */}
          <rect x="94" y="72" width="132" height="34" rx="17" fill="#EDE3D2" stroke="#D4A459" strokeWidth="4.5" />
          <rect x="92" y="70" width="136" height="38" rx="19" fill="none" stroke="#261C1F" strokeWidth="2.2" />
          {[112, 136, 160, 184, 208].map((hx, idx) => (
            <g key={hx}>
              <path
                d={`M ${hx + 1.5} 97.5 C ${hx - 6} 91.5 ${hx - 6} 83 ${hx - 1.5} 83 C ${hx + 0.5} 83 ${hx + 1.5} 86 ${hx + 1.5} 86 C ${hx + 1.5} 86 ${hx + 2.5} 83 ${hx + 4.5} 83 C ${hx + 9} 83 ${hx + 9} 91.5 ${hx + 1.5} 97.5 Z`}
                fill="rgba(38, 28, 31, 0.32)"
              />
              <path
                d={`M ${hx} 96 C ${hx - 7.5} 90 ${hx - 7.5} 81.5 ${hx - 2.8} 81.5 C ${hx - 1} 81.5 ${hx} 84.5 ${hx} 84.5 C ${hx} 84.5 ${hx + 1} 81.5 ${hx + 2.8} 81.5 C ${hx + 7.5} 81.5 ${hx + 7.5} 90 ${hx} 96 Z`}
                fill={isSpinning && idx % 2 === 0 ? '#EBB446' : '#E84870'}
                stroke="#261C1F"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <ellipse cx={hx - 3} cy={84.8} rx="1.5" ry="0.9" transform={`rotate(-25 ${hx - 3} 84.8)`} fill="#FFF9F2" />
            </g>
          ))}

          {/* Deep Theater Charcoal Reel Window (#221C1E) */}
          <rect x="88" y="146" width="144" height="82" rx="11" fill="#221C1E" stroke="#D4A459" strokeWidth="5" />
          <rect x="85" y="143" width="150" height="88" rx="13" fill="none" stroke="#261C1F" strokeWidth="2.4" />

          {/* Reel 1: Warm Ivory Card w/ Netflix Red */}
          <rect x="96" y="156" width="38" height="62" rx="5" fill="#FFFDF9" stroke="#261C1F" strokeWidth="2" />
          <rect x="100" y="170" width="30" height="32" rx="4" fill="#CF4047" stroke="#261C1F" strokeWidth="1.4" />
          <text x="115" y="189" textAnchor="middle" fill="#FFFDF9" fontSize="6" fontWeight="900" fontFamily="Plus Jakarta Sans, sans-serif">
            NETFLIX
          </text>

          {/* Reel 2: Poster Card */}
          <rect x="141" y="156" width="38" height="62" rx="5" fill="#FFFDF9" stroke="#261C1F" strokeWidth="2" />
          <rect x="145" y="161" width="30" height="40" rx="3" fill="#E67A9A" stroke="#261C1F" strokeWidth="1.4" />
          <circle cx="160" cy="181" r="8.5" fill="#EBB446" stroke="#261C1F" strokeWidth="1.4" />

          {/* Reel 3: Cozy Medallion Card */}
          <rect x="186" y="156" width="38" height="62" rx="5" fill="#FFFDF9" stroke="#261C1F" strokeWidth="2" />
          <circle cx="205" cy="180" r="13" fill="#EBB446" stroke="#261C1F" strokeWidth="1.6" />
          <text x="205" y="210" textAnchor="middle" fill="#261C1F" fontSize="6.5" fontWeight="800" fontFamily="Plus Jakarta Sans, sans-serif">
            COZY
          </text>

          {/* Slanted Rich Cocoa-Plum Deck (#592334) + Gold Rim + High-Contrast Marigold/Pink/Sage Buttons */}
          <path d="M 76 244 L 244 244 L 254 280 L 66 280 Z" fill="#592334" stroke="#261C1F" strokeWidth="2.6" strokeLinejoin="round" />
          <rect x="96" y="247" width="128" height="27" rx="6" fill="#592334" stroke="#D4A459" strokeWidth="2.6" />

          {/* Button bezels + tactile caps */}
          <circle cx="122" cy="262" r="12" fill="#261C1F" />
          <circle cx="122" cy="259.5" r="10" fill="#EBB446" stroke="#261C1F" strokeWidth="2" />

          <circle cx="160" cy="262" r="13.5" fill="#261C1F" />
          <circle cx="160" cy="259.5" r="11.5" fill="#F0658E" stroke="#261C1F" strokeWidth="2" />

          <circle cx="198" cy="262" r="12" fill="#261C1F" />
          <circle cx="198" cy="259.5" r="10" fill="#528564" stroke="#261C1F" strokeWidth="2" />

          {/* Centered Ticket Dispenser Slot — EMPTY AT IDLE! */}
          <rect x="112" y="308" width="96" height="24" rx="6" fill="#221C1E" stroke="#D4A459" strokeWidth="4" />
          <rect x="110" y="306" width="100" height="28" rx="7" fill="none" stroke="#261C1F" strokeWidth="2.2" />

          {/* Ticket emerges ONLY during spin */}
          {isSpinning && (
            <g transform="translate(160, 344)">
              <rect x="-32" y="-12" width="64" height="44" rx="5" fill="#FCF9F2" stroke="#261C1F" strokeWidth="2.2" />
              <rect x="-26" y="-7" width="52" height="10" fill={capsuleColor} stroke="#261C1F" strokeWidth="1" />
              <line x1="-26" y1="20" x2="26" y2="20" stroke="#261C1F" strokeWidth="1.8" strokeDasharray="4 3" />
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
