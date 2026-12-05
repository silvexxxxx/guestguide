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
  Building2,
  Plus,
  CreditCard,
} from 'lucide-react';
import { PropertyEditor } from './PropertyEditor';
import { HouseRulesEditor } from './HouseRulesEditor';
import { LocalPlacesEditor } from './LocalPlacesEditor';
import { FinanceDashboard } from './FinanceDashboard';
import { SuperAdminPanel } from './SuperAdminPanel';
import { SubscriptionPaywall } from './SubscriptionPaywall';
import { getDefaultPropertyData, loadDemoData } from '@/lib/demoData';
import { DEFAULT_APP_LOGO, buildPublicGuestShareUrl } from '@/lib/imageUtils';
import { useTransactions } from '@/hooks/useProperty';
import { useAuth } from '@/contexts/AuthContext';
import type { Property, HouseRule, LocalPlace } from '@/types';

type Tab = 'property' | 'rules' | 'places' | 'finance' | 'superadmin';

interface Props {
  property: Property;
  properties: Property[];
  houseRules: HouseRule[];
  localPlaces: LocalPlace[];
  syncError?: string | null;
  onSaveProperty: (updates: Partial<Property>) => Promise<void>;
  onSelectProperty: (propertyId: string) => Promise<void>;
  onCreateProperty: (customName?: string) => Promise<Property>;
  onAddRule: (rule: Omit<HouseRule, 'id' | 'propertyId'>) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
  onAddPlace: (place: Omit<LocalPlace, 'id' | 'propertyId'>) => Promise<void>;
  onDeletePlace: (id: string) => Promise<void>;
  onReload: () => void;
  onGuestView: () => void;
}

export function AdminPanel({
  property,
  properties,
  houseRules,
  localPlaces,
  syncError,
  onSaveProperty,
  onSelectProperty,
  onCreateProperty,
  onAddRule,
  onDeleteRule,
  onAddPlace,
  onDeletePlace,
  onReload,
  onGuestView,
}: Props) {
  const { user, subscription, subscriptionStatus, isSuperAdmin, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('property');
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [creatingProperty, setCreatingProperty] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedGuestLink, setCopiedGuestLink] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [billingReason, setBillingReason] = useState<string | undefined>(undefined);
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
  const maxProperties = isSuperAdmin ? 99 : subscription?.maxProperties ?? 1;
  const ownedProperties = properties.length > 0 ? properties : [property];
  const canAddMoreProperties = ownedProperties.length < maxProperties;

  const tabs: { id: Tab; label: string; icon: React.ElementType; badge?: string }[] = [
    { id: 'property', label: 'Proprietà', icon: Settings },
    { id: 'rules', label: 'Regole', icon: ShieldCheck },
    { id: 'places', label: 'Luoghi', icon: MapPin },
    { id: 'finance', label: 'Finanze', icon: BarChart2 },
  ];

  if (isSuperAdmin) {
    tabs.push({ id: 'superadmin', label: 'SuperAdmin', icon: Crown, badge: 'PRO' });
  }

  const openUpgradeModal = (reason?: string) => {
    setBillingReason(reason);
    setShowBillingModal(true);
  };

  const handleCopyGuestLink = async () => {
    try {
      await navigator.clipboard.writeText(publicGuestUrl);
      setCopiedGuestLink(true);
      setTimeout(() => setCopiedGuestLink(false), 2500);
    } catch {
      window.prompt('Copia il link pubblico della tua guida ospiti:', publicGuestUrl);
    }
  };

  const handleAddProperty = async () => {
    if (!isCloudLinked) {
      alert('Accedi con il tuo account cloud per creare nuove strutture.');
      return;
    }

    if (!canAddMoreProperties) {
      openUpgradeModal(
        `Hai raggiunto il limite di ${maxProperties} ${
          maxProperties === 1 ? 'struttura' : 'strutture'
        } del tuo piano attuale. Passa al piano Pro (fino a 5 strutture) o Agency (fino a 20 strutture) per aggiungere altre guide.`
      );
      return;
    }

    const name = window.prompt('Nome della nuova struttura (es. Appartamento Mare Blu):');
    if (!name || !name.trim()) return;

    setCreatingProperty(true);
    try {
      await onCreateProperty(name.trim());
      setActiveTab('property');
      setMobileMenuOpen(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Errore durante la creazione della struttura.');
    } finally {
      setCreatingProperty(false);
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
                  <button
                    type="button"
                    onClick={() => openUpgradeModal()}
                    title="Attiva un piano prima della scadenza della prova"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer transition-colors ${
                      subscriptionStatus.isExpiringSoon
                        ? 'bg-red-100 text-red-700 hover:bg-red-200'
                        : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                    }`}
                  >
                    <Clock className="w-2.5 h-2.5" /> {subscriptionStatus.daysRemaining} gg prova
                  </button>
                )}
                {subscription?.accessType === 'lemonsqueezy' && (
                  <button
                    type="button"
                    onClick={() => openUpgradeModal()}
                    title="Gestisci piano o fatture"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[10px] font-semibold cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />{' '}
                    {subscriptionStatus.statusLabel}
                  </button>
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

            {user && !isSuperAdmin && subscription?.accessType !== 'lifetime' && (
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                title="Gestisci abbonamento e piani"
                className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 transition-colors cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span className="hidden md:inline">
                  {subscription?.accessType === 'lemonsqueezy' ? 'Piano' : 'Attiva Piano'}
                </span>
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

      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'block' : 'hidden'
          } sm:block w-full sm:w-60 bg-white border-r border-gray-100 sm:min-h-[calc(100vh-57px)] p-3 space-y-4`}
        >
          {/* Selettore Multi-Struttura */}
          {isCloudLinked && (
            <div className="p-2.5 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-amber-600" />
                  Strutture ({ownedProperties.length}/{maxProperties === 99 ? '∞' : maxProperties})
                </span>
              </div>

              <div className="space-y-1 max-h-40 overflow-y-auto">
                {ownedProperties.map((prop) => {
                  const isCurrent = prop.id === property.id;
                  return (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => {
                        onSelectProperty(prop.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-white text-amber-900 font-bold shadow-xs border border-amber-200'
                          : 'text-gray-600 hover:bg-white/70 font-medium'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isCurrent ? 'bg-amber-500' : 'bg-gray-300'
                        }`}
                      />
                      <span className="truncate flex-1">{prop.name}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleAddProperty}
                disabled={creatingProperty}
                className={`w-full flex items-center justify-center gap-1.5 text-xs font-semibold px-2.5 py-2 rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                  canAddMoreProperties
                    ? 'bg-white hover:bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {creatingProperty
                    ? 'Creazione...'
                    : canAddMoreProperties
                      ? 'Nuova Struttura'
                      : 'Aumenta Limite Case'}
                </span>
              </button>
            </div>
          )}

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

          <div className="pt-4 border-t border-gray-100 sm:block hidden">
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
          {/* Banner avviso scadenza imminente trial (<= 3 giorni) */}
          {subscriptionStatus.isExpiringSoon && !isSuperAdmin && (
            <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950 text-xs">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <p className="font-bold">
                    La tua prova gratuita scade tra {subscriptionStatus.daysRemaining}{' '}
                    {subscriptionStatus.daysRemaining === 1 ? 'giorno' : 'giorni'}
                  </p>
                  <p className="mt-0.5 text-amber-900/80">
                    La guida pubblica resterà sempre online per gli ospiti, ma per continuare a
                    modificare il pannello attiva un piano (a partire da €7/mese).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="inline-flex items-center justify-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold px-3.5 py-2 rounded-xl shrink-0 cursor-pointer shadow-xs"
              >
                <Crown className="w-3.5 h-3.5" />
                Attiva Piano
              </button>
            </div>
          )}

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

      {/* Modal Upgrade / Gestione Piano */}
      {showBillingModal && (
        <SubscriptionPaywall
          mode="modal"
          reasonMessage={billingReason}
          propertyName={property.name}
          propertiesCount={ownedProperties.length}
          onClose={() => {
            setShowBillingModal(false);
            setBillingReason(undefined);
          }}
        />
      )}
    </div>
  );
}
