import { useState, useEffect } from 'react';
import {
  Settings,
  MapPin,
  ShieldCheck,
  BarChart2,
  Eye,
  Sparkles,
  ChevronRight,
  Menu,
  X,
  Crown,
  LogOut,
  Clock,
  CheckCircle2,
  Share2,
  Check,
  Cloud,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { PropertyEditor } from './PropertyEditor';
import { HouseRulesEditor } from './HouseRulesEditor';
import { LocalPlacesEditor } from './LocalPlacesEditor';
import { FinanceDashboard } from './FinanceDashboard';
import { SuperAdminPanel } from './SuperAdminPanel';
import { getDefaultPropertyData, loadDemoData } from '@/lib/demoData';
import { DEFAULT_APP_LOGO, buildPublicGuestShareUrl } from '@/lib/imageUtils';
import { useTransactions } from '@/hooks/useProperty';
import { useAuth } from '@/contexts/AuthContext';
import type { Property, HouseRule, LocalPlace } from '@/types';

type Tab = 'property' | 'rules' | 'places' | 'finance' | 'superadmin';

interface Props {
  property: Property;
  houseRules: HouseRule[];
  localPlaces: LocalPlace[];
  syncError?: string | null;
  onSaveProperty: (updates: Partial<Property>) => Promise<void>;
  onAddRule: (rule: Omit<HouseRule, 'id' | 'propertyId'>) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
  onAddPlace: (place: Omit<LocalPlace, 'id' | 'propertyId'>) => Promise<void>;
  onDeletePlace: (id: string) => Promise<void>;
  onReload: () => void;
  onGuestView: () => void;
}

export function AdminPanel({
  property,
  houseRules,
  localPlaces,
  syncError,
  onSaveProperty,
  onAddRule,
  onDeleteRule,
  onAddPlace,
  onDeletePlace,
  onReload,
  onGuestView,
}: Props) {
  const { user, subscription, isSuperAdmin, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('property');
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedGuestLink, setCopiedGuestLink] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const { transactions, addTransaction, deleteTransaction } = useTransactions(property.id);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [property.logoUrl]);

  const isCloudLinked = Boolean(user && property.userId === user.uid);
  const publicGuestUrl = buildPublicGuestShareUrl(
    window.location.origin,
    property.id,
    property.logoUrl
  );

  const tabs: { id: Tab; label: string; icon: React.ElementType; badge?: string }[] = [
    { id: 'property', label: 'Proprietà', icon: Settings },
    { id: 'rules', label: 'Regole', icon: ShieldCheck },
    { id: 'places', label: 'Luoghi', icon: MapPin },
    { id: 'finance', label: 'Finanze', icon: BarChart2 },
  ];

  if (isSuperAdmin) {
    tabs.push({ id: 'superadmin', label: 'SuperAdmin', icon: Crown, badge: 'PRO' });
  }

  const handleCopyGuestLink = async () => {
    try {
      await navigator.clipboard.writeText(publicGuestUrl);
      setCopiedGuestLink(true);
      setTimeout(() => setCopiedGuestLink(false), 2500);
    } catch {
      window.prompt('Copia il link pubblico della tua guida ospiti:', publicGuestUrl);
    }
  };

  const handleLoadDemo = async () => {
    if (!confirm('Caricare i dati demo? Sovrascriverà i testi e le impostazioni attuali.')) return;
    setLoadingDemo(true);
    try {
      if (isCloudLinked) {
        const demo = getDefaultPropertyData(property.id);
        await onSaveProperty({
          name: demo.name,
          description: demo.description,
          hostName: demo.hostName,
          hostPhone: demo.hostPhone,
          hostPhotoUrl: demo.hostPhotoUrl,
          logoUrl: demo.logoUrl ?? '',
          coverPhotos: [],
          wifiName: demo.wifiName,
          wifiPassword: demo.wifiPassword,
          checkinTime: demo.checkinTime,
          checkoutTime: demo.checkoutTime,
          checkinInstructions: demo.checkinInstructions,
          checkoutInstructions: demo.checkoutInstructions,
          welcomeText: demo.welcomeText,
          address: demo.address,
          city: demo.city,
        });
      } else {
        await loadDemoData(property.id);
        onReload();
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Errore durante il caricamento dei dati demo.');
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    onGuestView();
  };

  // Calcolo giorni rimanenti prova
  const getTrialDaysRemaining = () => {
    if (!subscription?.validUntil) return 0;
    const diff = new Date(subscription.validUntil).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top bar */}
      <header className="bg-white shadow-xs border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 overflow-hidden flex items-center justify-center shadow-xs shrink-0">
              <img
                src={property.logoUrl && !logoImgFailed ? property.logoUrl : DEFAULT_APP_LOGO}
                alt={property.name}
                onError={() => setLogoImgFailed(true)}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-bold text-gray-800 text-sm leading-none">Pannello Host</h1>

                {/* Badge Stato Cloud */}
                {isCloudLinked && !syncError && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                    <Cloud className="w-2.5 h-2.5" /> Cloud
                  </span>
                )}

                {/* Badge Stato Abbonamento */}
                {subscription?.accessType === 'lifetime' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[10px] font-bold shadow-xs">
                    <Crown className="w-2.5 h-2.5" /> Lifetime
                  </span>
                )}
                {subscription?.accessType === 'manual_grant' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold">
                    <Sparkles className="w-2.5 h-2.5 text-purple-600" /> VIP
                  </span>
                )}
                {subscription?.accessType === 'free_trial' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    <Clock className="w-2.5 h-2.5" /> {getTrialDaysRemaining()} gg prova
                  </span>
                )}
                {subscription?.accessType === 'lemonsqueezy' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                    <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" /> Pro
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-400 leading-none mt-1 truncate">
                {property.name} {user?.email && `• ${user.email}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSuperAdmin && (
              <button
                onClick={() => setActiveTab('superadmin')}
                className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'superadmin'
                    ? 'bg-gradient-to-r from-purple-900 to-indigo-900 text-amber-300 shadow-sm border border-purple-800 ring-2 ring-amber-400/50'
                    : 'bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-200'
                }`}
              >
                <Crown className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden md:inline">SuperAdmin</span>
              </button>
            )}

            {isCloudLinked && (
              <button
                onClick={handleCopyGuestLink}
                title="Copia link pubblico da inviare agli ospiti"
                className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                  copiedGuestLink
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
                }`}
              >
                {copiedGuestLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedGuestLink ? 'Link copiato!' : 'Link Ospiti'}</span>
              </button>
            )}

            <button
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="hidden lg:flex items-center gap-1.5 text-xs text-amber-700 border border-amber-200 bg-amber-50 hover:bg-amber-100 rounded-lg px-2.5 py-1.5 transition-colors disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {loadingDemo ? 'Caricamento...' : 'Demo'}
            </button>

            <button
              onClick={onGuestView}
              className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Vista Ospite</span>
            </button>

            {user && (
              <button
                onClick={handleSignOut}
                title="Disconnetti account"
                className="flex items-center gap-1 text-gray-500 hover:text-red-600 hover:bg-red-50 text-xs px-2.5 py-1.5 rounded-lg transition-colors border border-gray-200 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Esci</span>
              </button>
            )}

            <button onClick={() => setMobileMenuOpen((v) => !v)} className="sm:hidden p-1.5">
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto flex">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'block' : 'hidden'
          } sm:block w-full sm:w-56 bg-white border-r border-gray-100 min-h-[calc(100vh-57px)] p-3`}
        >
          <nav className="space-y-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              const isSuper = tab.id === 'superadmin';

              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    isSelected
                      ? isSuper
                        ? 'bg-gradient-to-r from-purple-900 to-indigo-900 text-amber-300 font-bold shadow-sm'
                        : 'bg-amber-50 text-amber-800 border border-amber-200 font-semibold'
                      : isSuper
                        ? 'text-purple-700 hover:bg-purple-50 font-semibold'
                        : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 ${
                        isSuper ? (isSelected ? 'text-amber-300' : 'text-purple-600') : ''
                      }`}
                    />
                    {tab.label}
                  </span>
                  {tab.badge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-bold">
                      {tab.badge}
                    </span>
                  )}
                  {isSelected && !tab.badge && <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </nav>

          <div className="mt-4 pt-4 border-t border-gray-100 sm:block hidden">
            <button
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="w-full flex items-center justify-center gap-1.5 text-xs text-amber-700 border border-amber-200 bg-amber-50 hover:bg-amber-100 rounded-xl px-3 py-2 transition-colors disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {loadingDemo ? 'Caricamento...' : 'Carica Dati Demo'}
            </button>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 p-4 sm:p-6 space-y-4">
          {syncError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-red-800 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                <div>
                  <p className="font-bold">Problema di sincronizzazione Cloud</p>
                  <p className="mt-0.5">{syncError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onReload}
                className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold px-3 py-1.5 rounded-xl shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Riprova sync
              </button>
            </div>
          )}

          {!user && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-amber-900 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-bold">Modalità solo locale</p>
                <p className="mt-0.5">
                  Non sei connesso con Email e Password: le modifiche restano solo su questo browser. Esci e accedi con il tuo account per salvarle nel cloud.
                </p>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 sm:p-6">
            {activeTab === 'property' && (
              <>
                <h2 className="text-base font-bold text-gray-800 mb-5 flex items-center gap-2">
                  <Settings className="w-4 h-4 text-amber-600" /> Impostazioni Proprietà
                </h2>
                <PropertyEditor key={property.id} property={property} onSave={onSaveProperty} />
              </>
            )}
            {activeTab === 'rules' && (
              <>
                <h2 className="text-base font-bold text-gray-800 mb-5 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-rose-500" /> Regole della Casa
                </h2>
                <HouseRulesEditor rules={houseRules} onAdd={onAddRule} onDelete={onDeleteRule} />
              </>
            )}
            {activeTab === 'places' && (
              <>
                <h2 className="text-base font-bold text-gray-800 mb-5 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-purple-600" /> Luoghi Consigliati
                </h2>
                <LocalPlacesEditor places={localPlaces} onAdd={onAddPlace} onDelete={onDeletePlace} />
              </>
            )}
            {activeTab === 'finance' && (
              <>
                <h2 className="text-base font-bold text-gray-800 mb-5 flex items-center gap-2">
                  <BarChart2 className="w-4 h-4 text-green-600" /> Entrate & Uscite
                </h2>
                <FinanceDashboard
                  transactions={transactions}
                  onAdd={addTransaction}
                  onDelete={deleteTransaction}
                />
              </>
            )}
            {activeTab === 'superadmin' && isSuperAdmin && <SuperAdminPanel />}
          </div>
        </main>
      </div>
    </div>
  );
}
