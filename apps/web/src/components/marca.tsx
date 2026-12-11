/**
 * Identidade do Faro: um radar (arcos + feixe) que encontrou um ponto âmbar, a oportunidade.
 * Cores em globals.css: --color-marca (azul-petróleo) e --color-sinal (âmbar).
 */
export function SimboloFaro({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-marca" />
      <g fill="none" stroke="white" strokeLinecap="round">
        <path d="M8 24a11 11 0 0 1 16 0" strokeWidth="1.6" opacity=".35" />
        <path d="M11.5 24a6.2 6.2 0 0 1 9 0" strokeWidth="1.6" opacity=".6" />
      </g>
      <path d="M16 24 L9 11.5 A13 13 0 0 1 16 9.5 Z" fill="white" opacity=".22" />
      <line
        x1="16"
        y1="24"
        x2="16"
        y2="9.5"
        stroke="white"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="22" cy="13" r="2.6" className="fill-sinal" />
      <circle cx="16" cy="24" r="1.6" fill="white" />
    </svg>
  );
}

export function Marca({ grande = false }: { grande?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <SimboloFaro className={grande ? 'h-12 w-12' : 'h-7 w-7'} />
      <span
        className={`font-semibold tracking-tight text-marca dark:text-white ${grande ? 'text-5xl' : 'text-lg'}`}
      >
        faro
      </span>
    </span>
  );
}
