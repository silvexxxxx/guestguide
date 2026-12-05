import { useState, useEffect } from 'react';
import { Printer, QrCode } from 'lucide-react';
import { LanguageSelector } from './LanguageSelector';
import { HeroCarousel } from './HeroCarousel';
import { WelcomeSection } from './WelcomeSection';
import { WifiSection } from './WifiSection';
import { CheckInSection } from './CheckInSection';
import { HouseRulesSection } from './HouseRulesSection';
import { LocalGuideSection } from './LocalGuideSection';
import { EmergencySection } from './EmergencySection';
import { QRPoster } from './QRPoster';
import { tr, type Lang } from '@/lib/i18n';
import { DEFAULT_APP_LOGO } from '@/lib/imageUtils';
import type { Property, HouseRule, LocalPlace } from '@/types';

interface Props {
  property: Property;
  houseRules: HouseRule[];
  localPlaces: LocalPlace[];
  onAdminClick?: () => void;
}

export function GuestGuide({ property, houseRules, localPlaces, onAdminClick }: Props) {
  const [lang, setLang] = useState<Lang>('it');
  const [showQR, setShowQR] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [property.logoUrl]);

  const activeLogoSrc = property.logoUrl && !logoImgFailed ? property.logoUrl : DEFAULT_APP_LOGO;

  if (showQR) {
    return <QRPoster property={property} lang={lang} onBack={() => setShowQR(false)} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50/70 via-slate-50 to-cyan-50/30">
      {/* Header */}
      <header className="bg-white/95 backdrop-blur-md shadow-xs border-b border-sky-100/80 sticky top-0 z-30 print:hidden">
        <div className="max-w-2xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl overflow-hidden border border-sky-100 bg-white shadow-xs shrink-0 flex items-center justify-center">
                <img
                  src={activeLogoSrc}
                  alt={property.name}
                  onError={() => {
                    if (property.logoUrl) setLogoImgFailed(true);
                  }}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <h1 className="font-bold text-gray-800 text-sm sm:text-base leading-tight truncate">{property.name}</h1>
                {property.city && <p className="text-xs text-gray-400 truncate">{property.city}</p>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowQR(true)}
                className="flex items-center gap-1.5 text-xs text-amber-700 border border-amber-200 bg-amber-50 hover:bg-amber-100 rounded-lg px-2.5 py-1.5 transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tr('qrPoster', lang)}</span>
              </button>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 text-xs text-gray-600 border border-gray-200 hover:bg-gray-50 rounded-lg px-2.5 py-1.5 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tr('printGuide', lang)}</span>
              </button>
              {onAdminClick && (
                <button
                  onClick={onAdminClick}
                  className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1.5 transition-colors"
                >
                  Admin
                </button>
              )}
            </div>
          </div>
          <LanguageSelector lang={lang} onChange={setLang} />
        </div>
      </header>

      {/* Print header */}
      <div className="hidden print:flex items-center gap-4 p-6 border-b border-gray-200 mb-6">
        <div className="w-14 h-14 rounded-xl overflow-hidden border border-gray-200 bg-white shrink-0 flex items-center justify-center">
          <img src={activeLogoSrc} alt={property.name} className="w-full h-full object-contain" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{property.name}</h1>
          {property.city && <p className="text-gray-500">{property.address}, {property.city}</p>}
        </div>
      </div>

      {/* Content */}
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-6">
        <HeroCarousel property={property} lang={lang} />
        <WelcomeSection property={property} lang={lang} />
        <WifiSection property={property} lang={lang} />
        <CheckInSection property={property} lang={lang} />
        <HouseRulesSection rules={houseRules} lang={lang} />
        <LocalGuideSection places={localPlaces} lang={lang} />
        <EmergencySection property={property} lang={lang} />
      </main>
    </div>
  );
}
