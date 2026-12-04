import React from 'react';
import { MapPin, Clock, Phone, Building2, Navigation, Star } from 'lucide-react';
import type { AppDatabase } from '../../domain/types';
import { PageHeader, UiCard, UiButton } from '../ui';
import type { AppRoute } from '../../navigation/useRoute';

interface ComoChegarPageProps {
  db: AppDatabase;
  onBack: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const ComoChegarPage: React.FC<ComoChegarPageProps> = ({
  db,
  onBack,
  onNavigate,
}) => {
  const store = db.store;
  const mapsUrl = 'https://share.google/afDNBLnt3KhHAgnF8';

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Como chegar e horários"
        subtitle={store.nome}
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <UiCard className="lg:col-span-6 bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-0 border-b-[3px] border-[#FFD100] shadow-[0_14px_32px_rgba(181,4,4,0.22)]">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-2xl bg-black/20 border border-white/20 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-[#FFD100]" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFF4CC]">
                  {store.subtitulo}
                </span>
                <h2 className="font-display text-lg font-extrabold text-white">{store.nome}</h2>
              </div>
            </div>

            <p className="text-xs text-[#FFF4CC] leading-relaxed mb-4">
              {store.endereco}
            </p>

            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-full bg-[#FFD100] hover:brightness-105 text-[#3F120C] text-xs font-extrabold transition shadow-[0_8px_18px_rgba(0,0,0,0.22)] whitespace-nowrap"
            >
              <Navigation className="w-4 h-4" />
              Traçar rota no Google Maps
            </a>
          </UiCard>

          <UiCard className="lg:col-span-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-4 h-4 text-[#D80607]" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A0404]">
                  Horário de Funcionamento
                </h3>
                <p className="text-sm font-bold text-[#3F120C] mt-0.5">
                  {store.horario}
                </p>
                <p className="text-xs text-[#7A4F38] mt-0.5">
                  Fornadas quentinhas de pão artesanal ao longo de todo o dia.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 pt-3.5 border-t border-[#ECCD99]">
              <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center shrink-0 mt-0.5">
                <Phone className="w-4 h-4 text-[#D80607]" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A0404]">
                  Telefone e WhatsApp
                </h3>
                <p className="text-sm font-bold text-[#3F120C] mt-0.5">
                  {store.telefone}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 pt-3.5 border-t border-[#ECCD99]">
              <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center shrink-0 mt-0.5">
                <Building2 className="w-4 h-4 text-[#D80607]" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A0404]">
                  Dados Cadastrais
                </h3>
                <p className="text-xs font-medium text-[#5A2918] mt-0.5">
                  {store.nome} • CNPJ: {store.cnpj}
                </p>
              </div>
            </div>
          </UiCard>
        </div>

        <UiCard className="bg-[#FFF4CC] border-[#EBC04D] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#7A0404]">
              Esteve na padaria hoje?
            </h3>
            <p className="text-xs text-[#5A2918] mt-0.5">
              Conte como foi sua experiência em menos de 15 segundos.
            </p>
          </div>
          <UiButton variant="primary" onClick={() => onNavigate('avaliar-visita')}>
            <Star className="w-4 h-4 text-[#FFD100] fill-[#FFD100]" />
            Avaliar visita
          </UiButton>
        </UiCard>
      </main>
    </div>
  );
};
