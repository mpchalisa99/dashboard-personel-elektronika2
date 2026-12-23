import React from "react";

interface LogoProps {
  className?: string;
}

export const LogoElektronika: React.FC<LogoProps> = ({ className = "w-14 h-14" }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
    >
      <defs>
        {/* Antique Silver / Pewter Metallic 3D Gradients */}
        <linearGradient id="pewter-light" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="25%" stopColor="#e2e8f0" />
          <stop offset="50%" stopColor="#cbd5e1" />
          <stop offset="75%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>

        <linearGradient id="pewter-3d" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="10%" stopColor="#f1f5f9" />
          <stop offset="25%" stopColor="#cbd5e1" />
          <stop offset="40%" stopColor="#64748b" />
          <stop offset="50%" stopColor="#334155" />
          <stop offset="60%" stopColor="#1e293b" />
          <stop offset="70%" stopColor="#475569" />
          <stop offset="85%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>

        <linearGradient id="pewter-dark" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="35%" stopColor="#1e293b" />
          <stop offset="70%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>

        <linearGradient id="pewter-highlight" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="30%" stopColor="#f8fafc" />
          <stop offset="70%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>

        {/* Brushed Metal Background for Shield */}
        <radialGradient id="shield-metal-bg" cx="50%" cy="50%" r="75%">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="25%" stopColor="#cbd5e1" />
          <stop offset="60%" stopColor="#64748b" />
          <stop offset="90%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0f172a" />
        </radialGradient>

        {/* Flat blue enamel for lightning bolt */}
        <linearGradient id="enamel-blue" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="50%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>

        {/* Glowing bright red enamel for lightning bolt */}
        <linearGradient id="enamel-red" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ff8a8a" />
          <stop offset="35%" stopColor="#ef4444" />
          <stop offset="75%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>

        {/* Charcoal Gray for Microchip Body */}
        <linearGradient id="ic-charcoal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="50%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>

        {/* Depth Shadow Filter for Silver Elements */}
        <filter id="pewter-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="8" stdDeviation="6" floodColor="#000000" floodOpacity="0.8" />
        </filter>

        <filter id="blue-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>

        {/* Powerful glowing red aura filter */}
        <filter id="red-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#ff0000" floodOpacity="0.9" />
          <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#ff4d4d" floodOpacity="0.95" />
          <feGaussianBlur stdDeviation="1.5" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>

        {/* Reusable Resistor Component Definition */}
        <g id="resistor-component">
          {/* Wire Leads extending from bottom & top */}
          <path d="M 0,-35 L 0,-18" stroke="url(#pewter-highlight)" strokeWidth="2.5" fill="none" />
          <path d="M 0,18 L 0,35" stroke="url(#pewter-highlight)" strokeWidth="2.5" fill="none" />
          {/* Resistor body */}
          <rect x="-8" y="-16" width="16" height="32" rx="5" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.5" />
          {/* End Caps */}
          <rect x="-9.5" y="-17.5" width="19" height="5" rx="1" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.8" />
          <rect x="-9.5" y="12.5" width="19" height="5" rx="1" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.8" />
          {/* Metal Bands/Engravings */}
          <rect x="-8.5" y="-8" width="17" height="2.5" fill="#020617" opacity="0.4" />
          <rect x="-8.5" y="-1" width="17" height="2.5" fill="#1e293b" opacity="0.3" />
          <rect x="-8.5" y="6" width="17" height="2.5" fill="#475569" opacity="0.4" />
        </g>

        {/* Reusable Microchip Component Definition */}
        <g id="microchip-component">
          {/* Pins left */}
          <rect x="-26" y="-13" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="-26" y="-6" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="-26" y="1" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="-26" y="8" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />

          {/* Pins right */}
          <rect x="19" y="-13" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="19" y="-6" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="19" y="1" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="19" y="8" width="7" height="3" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />

          {/* Pins top */}
          <rect x="-13" y="-26" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="-6" y="-26" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="1" y="-26" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="8" y="-26" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />

          {/* Pins bottom */}
          <rect x="-13" y="19" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="-6" y="19" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="1" y="19" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />
          <rect x="8" y="19" width="3" height="7" rx="0.5" fill="url(#pewter-highlight)" stroke="url(#pewter-dark)" strokeWidth="0.6" />

          {/* Chip Body */}
          <rect x="-19" y="-19" width="38" height="38" rx="4" fill="url(#ic-charcoal)" stroke="url(#pewter-dark)" strokeWidth="1.5" />
          
          {/* Metal Die Pad / Circle center */}
          <circle cx="0" cy="0" r="10" fill="none" stroke="url(#pewter-dark)" strokeWidth="1" />
          <circle cx="0" cy="0" r="7" fill="url(#pewter-3d)" stroke="url(#pewter-highlight)" strokeWidth="0.5" />
          
          {/* Dot for pin 1 */}
          <circle cx="-13" cy="-13" r="1.5" fill="url(#pewter-highlight)" />
        </g>


      </defs>

      {/* Main Composite Layer */}
      <g filter="url(#pewter-shadow)">
        
        {/* DOUBLE-BRAIDED CABLE WREATH (Complete outer ring) */}
        <g id="rope-wreath">
          {/* Base shadow circle */}
          <circle cx="256" cy="265" r="170" fill="none" stroke="url(#pewter-dark)" strokeWidth="26" />
          
          {/* Helix Braid Layer 1 */}
          <circle
            cx="256"
            cy="265"
            r="170"
            fill="none"
            stroke="url(#pewter-3d)"
            strokeWidth="20"
            strokeDasharray="15,12"
            strokeLinecap="round"
          />

          {/* Helix Braid Layer 2 (Intertwining counter-helix) */}
          <circle
            cx="256"
            cy="265"
            r="170"
            fill="none"
            stroke="url(#pewter-highlight)"
            strokeWidth="8"
            strokeDasharray="12,15"
            strokeDashoffset="7"
            strokeLinecap="round"
          />

          {/* Inner tight cable core strand */}
          <circle
            cx="256"
            cy="265"
            r="170"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.5"
            strokeDasharray="1,26"
            strokeDashoffset="3"
            strokeLinecap="round"
            opacity="0.8"
          />

          {/* Inner dark rim border */}
          <circle cx="256" cy="265" r="158" fill="none" stroke="url(#pewter-dark)" strokeWidth="3" />
          {/* Outer dark rim border */}
          <circle cx="256" cy="265" r="182" fill="none" stroke="url(#pewter-dark)" strokeWidth="3" />
        </g>

        {/* ENLARGED CENTRAL SHIELD ASSEMBLY (SHIELD, PCB TRACES, & LIGHTNING BOLT) */}
        <g id="enlarged-shield-assembly" transform="translate(256, 265) scale(1.78) translate(-256, -265)">
          {/* CENTRAL SHIELD */}
          <g id="crest-shield">
            {/* Outer thick 3D beveled shield frame */}
            <path
              d="M 175, 195 C 215, 183 297, 183 337, 195 C 345, 260 320, 318 256, 356 C 192, 318 167, 260 175, 195 Z"
              fill="url(#pewter-3d)"
              stroke="url(#pewter-dark)"
              strokeWidth="7"
              strokeLinejoin="round"
            />
            {/* Inner highlight ridge */}
            <path
              d="M 178, 198 C 216, 186 296, 186 334, 198 C 341, 256 317, 313 256, 350 C 195, 313 171, 256 178, 198 Z"
              fill="url(#shield-metal-bg)"
              stroke="url(#pewter-highlight)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Inner recessed shadow stroke */}
            <path
              d="M 183, 203 C 218, 192 294, 192 329, 203 C 335, 251 312, 306 256, 342 C 200, 306 177, 251 183, 203 Z"
              fill="none"
              stroke="url(#pewter-dark)"
              strokeWidth="1.5"
            />
          </g>

          {/* PCB CIRCUIT BOARD TRACES INSIDE SHIELD */}
          <g id="shield-pcb-traces">
            {/* Left PCB Circuit Track */}
            <g stroke="url(#pewter-highlight)" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M 194,222 L 212,240 L 212,272" />
              <circle cx="212" cy="272" r="4" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.2" />
              
              <path d="M 190,258 L 202,270 L 202,300" />
              <circle cx="202" cy="300" r="4" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.2" />
              
              <path d="M 215,292 L 198,309 L 198,328" />
              <circle cx="198" cy="328" r="4" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.2" />
            </g>

            {/* Right PCB Circuit Track */}
            <g stroke="url(#pewter-highlight)" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M 318,222 L 300,240 L 300,272" />
              <circle cx="300" cy="272" r="4" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.2" />
              
              <path d="M 326,258 L 314,270 L 314,300" />
              <circle cx="314" cy="300" r="4" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.2" />
              
              <path d="M 297,292 L 314,309 L 314,328" />
              <circle cx="314" cy="328" r="4" fill="url(#pewter-3d)" stroke="url(#pewter-dark)" strokeWidth="1.2" />
            </g>
          </g>

          {/* MAJESTIC GLOWING RED LIGHTNING BOLT (ENLARGED) */}
          <g id="shield-lightning-bolt" filter="url(#red-glow)" transform="translate(256, 273.5) scale(1.22) translate(-256, -273.5)">
            {/* Deep 3D Outer Cast Shadow */}
            <path
              d="M 285, 202 L 225, 262 L 260, 262 L 210, 312 L 245, 312 L 225, 345 L 290, 280 L 255, 280 L 302, 230 L 270, 230 Z"
              fill="url(#pewter-dark)"
              stroke="url(#pewter-dark)"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            {/* Raised Beveled Metal Border */}
            <path
              d="M 285, 202 L 225, 262 L 260, 262 L 210, 312 L 245, 312 L 225, 345 L 290, 280 L 255, 280 L 302, 230 L 270, 230 Z"
              fill="url(#pewter-3d)"
              stroke="url(#pewter-highlight)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Glowing Red Enamel Inlay */}
            <path
              d="M 281, 206 L 228, 258 L 260, 258 L 214, 308 L 245, 308 L 229, 338 L 286, 282 L 255, 282 L 298, 234 L 270, 234 Z"
              fill="url(#enamel-red)"
            />
            {/* Core White Light Refraction */}
            <path
              d="M 275,212 L 236,254 M 222,304 L 241,304 L 233,322"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.85"
            />
          </g>
        </g>

        {/* CURVED SILVER SCROLL BANNER (CORPS ELECTRONICA) */}
        <g id="ribbon-banner">
          {/* Dark underfold flaps */}
          <path d="M 120, 372 L 95, 388 L 126, 408 Z" fill="url(#pewter-dark)" stroke="url(#pewter-dark)" strokeWidth="1.5" />
          <path d="M 392, 372 L 417, 388 L 386, 408 Z" fill="url(#pewter-dark)" stroke="url(#pewter-dark)" strokeWidth="1.5" />

          {/* Sweeping main ribbon banner plate */}
          <path
            d="M 120, 372 C 180, 418 332, 418 392, 372 L 380, 407 C 320, 453 192, 453 128, 407 Z"
            fill="url(#pewter-3d)"
            stroke="url(#pewter-dark)"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />

          {/* Inner embossed bevel guidelines */}
          <path d="M 124, 377 C 182, 421 330, 421 388, 377" fill="none" stroke="url(#pewter-highlight)" strokeWidth="1.5" />
          <path d="M 132, 402 C 194, 446 318, 446 376, 402" fill="none" stroke="url(#pewter-highlight)" strokeWidth="1.5" />

          {/* Text alignment path */}
          <path id="text-path-corps-pewter" d="M 124, 392 C 182, 436 330, 436 388, 392" fill="none" />
          
          {/* Letters matching the photo's spacing and font weighting */}
          <text fontFamily="system-ui, -apple-system, sans-serif" fontSize="19" fontWeight="950" letterSpacing="4.5" fill="#020617">
            <textPath href="#text-path-corps-pewter" startOffset="50%" textAnchor="middle">
              CORPS ELECTRONICA
            </textPath>
          </text>
        </g>

        {/* BOTTOM INTEGRATED CIRCUIT MICROCHIP */}
        <g id="bottom-microchip">
          <use href="#microchip-component" transform="translate(256, 448)" />
        </g>

        {/* GLOWING RED DISKOMLEKAU TEXT SYMMETRICALLY ALIGNED AT THE TOP OF THE LOGO CIRCLE */}
        <g id="shield-text-diskomlekau">
          <path id="text-path-diskomlekau" d="M 54.5, 190 A 215,215 0 0,1 457.5, 190" fill="none" />
          <text
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="58"
            fontWeight="950"
            letterSpacing="5"
            fill="#ffffff"
          >
            <textPath href="#text-path-diskomlekau" startOffset="50%" textAnchor="middle">
              DISKOMLEKAU
            </textPath>
          </text>
        </g>

        {/* GLOWING RED ELEKTRO TEXT SYMMETRICALLY ALIGNED AT THE VERY BOTTOM OF THE LOGO CIRCLE */}
        <g id="shield-text-elektro">
          <path id="text-path-elektro" d="M 54.5, 340 A 215,215 0 0,0 457.5, 340" fill="none" />
          <text
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="58"
            fontWeight="950"
            letterSpacing="12"
            fill="#ffffff"
          >
            <textPath href="#text-path-elektro" startOffset="50%" textAnchor="middle">
              ELEKTRO
            </textPath>
          </text>
        </g>

      </g>
    </svg>
  );
};
