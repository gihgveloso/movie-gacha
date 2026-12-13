import { ArrowLeft, ChevronRight } from 'lucide-react';
import type { AvailabilityPref, Company, DurationPref, GachaFilters, Vibe } from '../types/movie';
import { OptionIllustration, type IllustrationKey } from './CinemaIllustrations';

interface QuestionFlowProps {
  step: number;
  filters: GachaFilters;
  onBack: () => void;
  onSelectMode: (mode: 'single' | 'double' | 'surprise') => void;
  onSelectDuration: (duration: DurationPref) => void;
  onSelectCompany: (company: Company) => void;
  onSelectVibe: (vibe: Vibe | 'any') => void;
  onSelectAvailability: (availability: AvailabilityPref) => void;
  onSkipToMachine: () => void;
}

interface OptionCard {
  label: string;
  hint: string;
  illustration: IllustrationKey;
  accentBg: string;
  onClick: () => void;
}

export default function QuestionFlow({
  step,
  filters,
  onBack,
  onSelectMode,
  onSelectDuration,
  onSelectCompany,
  onSelectVibe,
  onSelectAvailability,
  onSkipToMachine,
}: QuestionFlowProps) {
  const totalSteps = 5;
  const progress = Math.round(((step + 1) / totalSteps) * 100);

  let title = '';
  let subtitle = '';
  let options: OptionCard[] = [];

  if (step === 0) {
    title = 'O que vamos assistir?';
    subtitle = 'Escolha o formato da noite ou puxe a alavanca direto para a surpresa.';
    options = [
      {
        label: 'Um filme',
        hint: 'Um ingresso certeiro para dar play agora',
        illustration: 'single',
        accentBg: '#FDECF1',
        onClick: () => onSelectMode('single'),
      },
      {
        label: 'Sessão Dupla',
        hint: '2 filmes que combinam em sequência',
        illustration: 'double',
        accentBg: '#FBF1DB',
        onClick: () => onSelectMode('double'),
      },
      {
        label: 'Surpresa',
        hint: 'Pular as perguntas e girar os rolos agora',
        illustration: 'surprise',
        accentBg: '#E9EFE9',
        onClick: () => onSelectMode('surprise'),
      },
    ];
  } else if (step === 1) {
    title = 'Quanto tempo você tem?';
    subtitle =
      filters.mode === 'double'
        ? 'Vamos equilibrar a duração dos dois filmes juntos.'
        : 'Filtramos pela duração exata de cada filme.';
    options = [
      {
        label: 'Curto',
        hint: 'Até 1h 40m · direto ao ponto',
        illustration: 'short',
        accentBg: '#FDECF1',
        onClick: () => onSelectDuration('short'),
      },
      {
        label: 'Sessão normal',
        hint: 'Por volta de 2h · ritmo clássico',
        illustration: 'normal',
        accentBg: '#E9EFE9',
        onClick: () => onSelectDuration('normal'),
      },
      {
        label: 'Sem pressa / Épico',
        hint: '+2h 15m · imersão completa',
        illustration: 'epic',
        accentBg: '#FBF1DB',
        onClick: () => onSelectDuration('epic'),
      },
    ];
  } else if (step === 2) {
    title = 'Com quem?';
    subtitle = 'Cada companhia pede um clima diferente.';
    options = [
      {
        label: 'Só eu',
        hint: 'Sem concessões, 100% no seu ritmo',
        illustration: 'solo',
        accentBg: '#FDECF1',
        onClick: () => onSelectCompany('solo'),
      },
      {
        label: 'Date / Casal',
        hint: 'Bom papo depois dos créditos',
        illustration: 'date',
        accentBg: '#F9E8EC',
        onClick: () => onSelectCompany('date'),
      },
      {
        label: 'Galera / Amigos',
        hint: 'Energia alta, risadas ou suspense coletivo',
        illustration: 'friends',
        accentBg: '#E9EFE9',
        onClick: () => onSelectCompany('friends'),
      },
    ];
  } else if (step === 3) {
    title = 'Qual é a vibe?';
    subtitle = 'O humor do momento decide o bilhete sorteado.';
    options = [
      {
        label: 'Conforto e leve',
        hint: 'Aconchegante, bonito e sem estresse',
        illustration: 'cozy',
        accentBg: '#FBF1DB',
        onClick: () => onSelectVibe('cozy'),
      },
      {
        label: 'Tenso / Suspense',
        hint: 'Mistério, reviravoltas e olho grudado na tela',
        illustration: 'thriller',
        accentBg: '#E9EFE9',
        onClick: () => onSelectVibe('thriller'),
      },
      {
        label: 'Explodir a cabeça',
        hint: 'Ficção científica, sonhos e paranoia boa',
        illustration: 'mind-bending',
        accentBg: '#FDECF1',
        onClick: () => onSelectVibe('mind-bending'),
      },
      {
        label: 'Para chorar',
        hint: 'Dramas lindos que ficam na memória',
        illustration: 'tearjerker',
        accentBg: '#F9E8EC',
        onClick: () => onSelectVibe('tearjerker'),
      },
      {
        label: 'Ação / Adrenalina',
        hint: 'Ritmo acelerado e energia do início ao fim',
        illustration: 'adrenaline',
        accentBg: '#FBE4EC',
        onClick: () => onSelectVibe('adrenaline'),
      },
      {
        label: 'Tanto faz',
        hint: 'Deixa a máquina escolher qualquer clima',
        illustration: 'any',
        accentBg: '#FBF1DB',
        onClick: () => onSelectVibe('any'),
      },
    ];
  } else {
    title = 'Onde dar play?';
    subtitle = 'Usamos os streamings que você marcou na sua Watchlist.';
    options = [
      {
        label: 'Só nos meus streamings (Grátis)',
        hint: 'Apenas o que já está incluído nas suas assinaturas',
        illustration: 'mine',
        accentBg: '#FDECF1',
        onClick: () => onSelectAvailability('mine'),
      },
      {
        label: 'Pode ser aluguel ($)',
        hint: 'Inclui filmes para alugar se valer muito a pena',
        illustration: 'rent',
        accentBg: '#FBF1DB',
        onClick: () => onSelectAvailability('rent'),
      },
      {
        label: 'Qualquer lugar',
        hint: 'Abre todo o catálogo sem restrição',
        illustration: 'anywhere',
        accentBg: '#E9EFE9',
        onClick: () => onSelectAvailability('anywhere'),
      },
    ];
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center px-2 sm:px-4 py-1 sm:py-2">
      <div className="w-full max-w-xl ink-card rounded-3xl p-3.5 sm:p-5 flex flex-col gap-2.5 sm:gap-3.5 max-h-full modal-scroll">
        {/* Top dossier step header & progress */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            {step > 0 ? (
              <button
                type="button"
                onClick={onBack}
                aria-label="Voltar para pergunta anterior"
                className="min-h-[38px] sm:min-h-[42px] px-3 rounded-xl ink-btn bg-[#FCF9F2] text-xs font-bold text-[#211C1A] inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar</span>
              </button>
            ) : (
              <span className="min-h-[36px] sm:min-h-[42px] inline-flex items-center text-xs font-bold text-[#467355]">
                Roteiro da sessão
              </span>
            )}
            <span className="font-meta text-[11px] uppercase tracking-wider font-bold text-[#24191C] bg-[#F2D388] border-2 border-[#24191C] px-2.5 py-0.5 sm:py-1 rounded-lg tabular-nums">
              0{step + 1} / 0{totalSteps}
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-[#EFE6D8] border-2 border-[#211C1A] overflow-hidden">
            <div
              className="h-full bg-[#D63A62] transition-all duration-350 ease-[cubic-bezier(0.25,1,0.5,1)]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Animated step body + staggered option cards */}
        <div key={step} className="animate-step-enter flex flex-col gap-2.5 sm:gap-3.5">
          <div>
            <h1 className="font-display-styled text-[1.32rem] sm:text-[1.68rem] text-[#211C1A] leading-[1.15] text-balance">
              {title}
            </h1>
            <p className="text-[12.5px] sm:text-[13.5px] text-[#5d554f] mt-0.5 leading-snug">{subtitle}</p>
          </div>

          <div
            className={`grid gap-2 sm:gap-2.5 ${
              options.length >= 5 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {options.map((opt, idx) => (
              <button
                key={opt.label}
                type="button"
                onClick={opt.onClick}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="animate-card-stagger group ink-btn min-h-[54px] sm:min-h-[60px] w-full px-[13px] py-[9px] rounded-2xl bg-[#FCF9F2] hover:bg-[#FDECF1] text-left flex items-center justify-between gap-2.5 sm:gap-3"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border-2 border-[#262220] flex items-center justify-center shrink-0 overflow-hidden"
                    style={{ backgroundColor: opt.accentBg }}
                  >
                    <OptionIllustration kind={opt.illustration} className="w-8 h-8 sm:w-9 sm:h-9" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] sm:text-[14.5px] font-bold text-[#262220] group-hover:text-[#8F2B4D] transition-colors leading-tight">
                      {opt.label}
                    </div>
                    <div className="text-[11.5px] sm:text-[12px] text-[#5d554f] mt-0.5 leading-snug">{opt.hint}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#262220] shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.25,1,0.5,1)] group-hover:translate-x-0.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Bottom tactile pill CTA */}
        <div className="pt-0.5 flex justify-center">
          <button
            type="button"
            onClick={onSkipToMachine}
            className="ink-btn min-h-[38px] sm:min-h-[40px] px-[16px] py-[7px] rounded-full bg-[#F2D388] hover:bg-[#ECC770] text-[12.5px] sm:text-[13px] font-bold text-[#24191C]"
          >
            Ir direto para a máquina
          </button>
        </div>
      </div>
    </div>
  );
}
