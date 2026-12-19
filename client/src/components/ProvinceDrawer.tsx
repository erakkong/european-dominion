import React, { useState, useMemo } from 'react';
import { Province, Nation, Region, ConstructionItem } from '../types';
import { X, Hammer, Coins, TrendingUp, Shield, Users, Landmark, Wheat, Pickaxe, BookOpen, Anchor, Castle, Swords, AlertCircle, Waves, Ship } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

type DrawerTab = 'buildings' | 'subsidies' | 'military';

interface BuildingInfo {
  key: string;
  name: string;
  icon: React.ReactNode;
  maxLevel: number;
  costs: readonly number[];
  buildDays: readonly number[];
  desc: string;
}

interface MilitaryUnitInfo {
  type: 'pike_and_shot' | 'cuirassier' | 'harquebusier' | 'field_artillery';
  name: string;
  icon: React.ReactNode;
  cost: number;
  manpower: number;
  days: number;
  stats: string;
}

interface SubsidyInfo {
  key: 'agriculture' | 'industry' | 'university' | 'infrastructure';
  name: string;
  icon: React.ReactNode;
  cost: number;
  effect: string;
}

// Exact costs, durations, and maxLevel mirrored from server/simulation.js (BUILDING_TYPES)
const BUILDINGS_INFO: readonly BuildingInfo[] = [
  {
    key: 'farm',
    name: 'Gutshof & Fruchtkammer',
    icon: <Wheat size={15} className="text-amber-400" />,
    maxLevel: 4,
    costs: [100, 220, 480, 950],
    buildDays: [60, 90, 140, 200],
    desc: 'Steigert Kornertrag und Bevölkerungswachstum (+10%)'
  },
  {
    key: 'market',
    name: 'Kaufmannsmarkt & Zollhaus',
    icon: <Coins size={15} className="text-yellow-400" />,
    maxLevel: 4,
    costs: [150, 320, 650, 1300],
    buildDays: [75, 110, 160, 240],
    desc: 'Erhöht Steuereinnahmen und Warenumschlag (+12% pro Stufe)'
  },
  {
    key: 'manufactory',
    name: 'Gewerbe & Werkmanufaktur',
    icon: <Pickaxe size={15} className="text-emerald-400" />,
    maxLevel: 4,
    costs: [250, 550, 1100, 2200],
    buildDays: [90, 140, 200, 300],
    desc: 'Produziert Tuch, Eisenwaren und Handelswaren'
  },
  {
    key: 'administration',
    name: 'Amts- & Rentkammer',
    icon: <Landmark size={15} className="text-indigo-400" />,
    maxLevel: 4,
    costs: [180, 380, 800, 1600],
    buildDays: [80, 120, 180, 250],
    desc: 'Senkt Korruption und sichert die landesherrlichen Steuern (+15% pro Stufe)'
  },
  {
    key: 'university',
    name: 'Gelehrtenakademie',
    icon: <BookOpen size={15} className="text-sky-400" />,
    maxLevel: 4,
    costs: [350, 750, 1500, 3000],
    buildDays: [120, 180, 260, 365],
    desc: 'Fördert Staatsphilosophie, Militärtheorie und Technik'
  },
  {
    key: 'barracks',
    name: 'Zeughaus & Garnison',
    icon: <Swords size={15} className="text-rose-400" />,
    maxLevel: 4,
    costs: [200, 420, 900, 1800],
    buildDays: [70, 100, 150, 220],
    desc: 'Beschleunigt die Rekrutierung von Tercios und Musketieren'
  },
  {
    key: 'fortress',
    name: 'Bastion & Sternschanze',
    icon: <Shield size={15} className="text-slate-300" />,
    maxLevel: 4,
    costs: [300, 700, 1600, 3500],
    buildDays: [100, 160, 240, 360],
    desc: 'Widersteht langwierigen Belagerungen und Artilleriefeuer'
  },
  {
    key: 'port',
    name: 'Kriegs- & Handelshafen',
    icon: <Anchor size={15} className="text-cyan-400" />,
    maxLevel: 4,
    costs: [250, 520, 1100, 2200],
    buildDays: [90, 130, 190, 280],
    desc: 'Ermöglicht Bau von Galeonen und Seehandel'
  },
  {
    key: 'castle',
    name: 'Fürstliche Residenz',
    icon: <Castle size={15} className="text-purple-400" />,
    maxLevel: 4,
    costs: [500, 1200, 2500, 5000],
    buildDays: [150, 220, 320, 450],
    desc: 'Steigert dynastisches Ansehen und Herrschaftsanspruch'
  }
];

const BUILDING_NAME_MAP: Record<string, string> = BUILDINGS_INFO.reduce<Record<string, string>>(
  (acc, b) => {
    acc[b.key] = b.name;
    return acc;
  },
  { railway: 'Eisenbahnstation & Gleisnetz' }
);

// 1618 Thirty Years' War Historical Military Units (costs & manpower synced to server mapping)
const MILITARY_UNITS_1618: readonly MilitaryUnitInfo[] = [
  {
    type: 'pike_and_shot',
    name: 'Pikeniere & Musketiere (Tercios)',
    icon: <Swords size={16} className="text-amber-400" />,
    cost: 120,
    manpower: 1000,
    days: 30,
    stats: 'Infanterie · Pikenwall & Luntenschlossfeuer · Hoch diszipliniert'
  },
  {
    type: 'cuirassier',
    name: 'Kürassiere (Schwere Reiterei)',
    icon: <Shield size={16} className="text-sky-400" />,
    cost: 220,
    manpower: 500,
    days: 45,
    stats: 'Kavallerie · Dreiviertelharnisch, Pistolen & Pallasch · Mächtiger Ansturm'
  },
  {
    type: 'harquebusier',
    name: 'Arkebusierreiter & Dragoner',
    icon: <Users size={16} className="text-emerald-400" />,
    cost: 220,
    manpower: 500,
    days: 35,
    stats: 'Leichte Kavallerie · Berittene Schützen für Flanken & Aufklärung'
  },
  {
    type: 'field_artillery',
    name: 'Kartaunen & Feldschlangen',
    icon: <Hammer size={16} className="text-rose-400" />,
    cost: 350,
    manpower: 200,
    days: 60,
    stats: 'Artillerie · Bronzekanonen zur Zermürbung von Schanzen & Karrees'
  }
];

// 17th Century Subsidies (keys & monthly costs matched to server/simulation.js dailyExpenses * 30)
const SUBSIDIES_INFO: readonly SubsidyInfo[] = [
  {
    key: 'agriculture',
    name: 'Kornkammervorrat & Agrarstütze',
    icon: <Wheat size={16} className="text-amber-400" />,
    cost: 45,
    effect: '+15% Bevölkerungswachstum & Schutz vor Hungersnöten'
  },
  {
    key: 'industry',
    name: 'Gewerbe- & Zunftförderung',
    icon: <Pickaxe size={16} className="text-emerald-400" />,
    cost: 75,
    effect: '+20% Manufakturertrag & Produktion von Handelsgütern'
  },
  {
    key: 'university',
    name: 'Akademie- & Gelehrtenpatronat',
    icon: <BookOpen size={16} className="text-sky-400" />,
    cost: 90,
    effect: 'Fördert Forschung, Staatskunst & akademische Lehre'
  },
  {
    key: 'infrastructure',
    name: 'Wegebau, Zölle & Infrastruktur',
    icon: <Coins size={16} className="text-yellow-400" />,
    cost: 60,
    effect: '+25% lokales Handelsvolumen, Straßen & schnellerer Nachschub'
  }
];

const DRAWER_TABS: readonly { id: DrawerTab; name: string; icon: React.ReactNode }[] = [
  { id: 'buildings', name: 'Bauwerke', icon: <Hammer size={12} /> },
  { id: 'subsidies', name: 'Subventionen', icon: <TrendingUp size={12} /> },
  { id: 'military', name: 'Militär', icon: <Swords size={12} /> }
];

interface ProvinceDrawerProps {
  province: Province | null;
  playerNation: Nation | null;
  nations: Record<string, Nation>;
  regions: Record<string, Region>;
  constructionQueue: ConstructionItem[];
  onClose: () => void;
  onStartBuild: (pid: number, buildingType: string) => void;
  onToggleSubsidy: (pid: number, subsidyType: string) => void;
  onRecruitUnit: (pid: number, unitType: string) => void;
}

const ProvinceDrawerComponent: React.FC<ProvinceDrawerProps> = ({
  province,
  playerNation,
  nations,
  regions,
  constructionQueue,
  onClose,
  onStartBuild,
  onToggleSubsidy,
  onRecruitUnit
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('buildings');

  const activeBuild = useMemo(
    () => (province ? constructionQueue.find(q => q.pid === province.id) : undefined),
    [constructionQueue, province]
  );

  if (!province) return null;

  const handleClose = () => {
    audioEngine.playSfx('panelClose');
    onClose();
  };

  const handleTabChange = (tabId: DrawerTab) => {
    if (tabId !== activeTab) {
      audioEngine.playSfx('clickSecondary');
      setActiveTab(tabId);
    }
  };

  // SEA PROVINCE VIEW
  if (province.isSea) {
    return (
      <aside aria-label="Seegebiet Details" className="fixed top-14 right-3 bottom-12 w-88 sm:w-96 max-w-[calc(100vw-1.5rem)] z-40 imperial-panel rounded-lg shadow-2xl flex flex-col overflow-hidden animate-slide-in-right select-none">
        {/* Header */}
        <div className="imperial-header p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-400 shrink-0">
              <Waves size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="font-royal font-bold text-cyan-300 text-sm md:text-base leading-none truncate">
                {province.name || `Seegebiet #${province.id}`}
              </h2>
              <span className="text-[11px] text-slate-300 font-parchment italic mt-0.5 block">
                Internationale Schifffahrtsroute
              </span>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition shrink-0"
            title="Schließen"
            aria-label="Schließen"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 flex-1 overflow-y-auto space-y-4 text-xs font-sans-ui">
          <div className="p-3 rounded imperial-card border-cyan-500/30">
            <div className="flex items-center gap-2 text-cyan-400 font-royal font-bold text-xs uppercase mb-1">
              <Ship size={14} /> Schifffahrt & Seeherrschaft
            </div>
            <p className="text-slate-300 text-[11px] leading-relaxed">
              Dieses Gewässer verbindet wichtige europäische Handelshäfen. Kriegsschiffe können hier Seehandelsrouten sichern, Blockaden errichten oder Truppentransporte eskortieren.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-center text-xs">
            <div className="p-2.5 rounded bg-slate-950/70 border border-slate-700/60">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Status</span>
              <span className="font-bold text-emerald-400 font-mono mt-0.5 block">Offene See</span>
            </div>
            <div className="p-2.5 rounded bg-slate-950/70 border border-slate-700/60">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Seegefahr</span>
              <span className="font-bold text-amber-300 font-mono mt-0.5 block">Gering</span>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // LAND PROVINCE VIEW
  const isOwner = Boolean(playerNation && province.owner === playerNation.tag);
  const ownerNation = province.owner && nations[province.owner] ? nations[province.owner] : null;
  const regionData = province.region && regions[province.region] ? regions[province.region] : null;
  const regionController = regionData?.controller && nations[regionData.controller] ? nations[regionData.controller] : null;
  const isOwnRegionControl = Boolean(regionController && playerNation && regionController.tag === playerNation.tag);

  const activeBuildName = activeBuild
    ? (BUILDING_NAME_MAP[activeBuild.buildingType] || activeBuild.buildingType)
    : '';
  const activeBuildTotalDays = activeBuild ? Math.max(1, activeBuild.totalDays) : 1;
  const activeBuildProgressPct = activeBuild
    ? Math.min(100, (activeBuild.progressDays / activeBuildTotalDays) * 100)
    : 0;

  return (
    <aside aria-label="Provinzdetails" className="fixed top-14 right-3 bottom-12 w-88 sm:w-96 max-w-[calc(100vw-1.5rem)] z-40 imperial-panel rounded-lg shadow-2xl flex flex-col overflow-hidden animate-slide-in-right select-none">
      {/* Header */}
      <div className="imperial-header p-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {ownerNation?.flag && (
            <img
              src={ownerNation.flag}
              alt="Flagge"
              className="w-7 h-4.5 object-cover rounded shadow border border-amber-400/50 shrink-0"
              onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
            />
          )}
          <div className="min-w-0">
            <h2 className="font-royal font-bold text-amber-300 text-sm md:text-base leading-none truncate">
              {province.name}
            </h2>
            <span className="text-[11px] text-slate-300 font-parchment italic mt-0.5 block truncate">
              {ownerNation ? ownerNation.name : 'Neutrales Territorium'} · {regionData ? regionData.name : 'Region'}
            </span>
          </div>
        </div>

        <button
          onClick={handleClose}
          className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition shrink-0"
          title="Schließen"
          aria-label="Schließen"
        >
          <X size={16} />
        </button>
      </div>

      {/* Regional Bonus Banner */}
      {regionData && (
        <div className={`px-3 py-1 text-[11px] flex items-center justify-between gap-2 border-b ${
          isOwnRegionControl
            ? 'bg-amber-950/50 border-amber-500/30 text-amber-300 font-semibold'
            : 'bg-slate-950/60 border-slate-800 text-slate-400'
        }`}>
          <span className="truncate">Region {regionData.name}</span>
          <span className="font-mono text-[10px] shrink-0">
            {isOwnRegionControl
              ? '100% Kontrolle ★ Boni aktiv'
              : regionController
                ? `Kontrolle: ${regionController.name}`
                : `${regionData.controlBreakdown?.[playerNation?.tag || ''] || 0}% Eigene Kontrolle`}
          </span>
        </div>
      )}

      {/* Province Overview Stats Grid */}
      <div className="p-3 bg-slate-950/80 border-b border-amber-500/20 grid grid-cols-3 gap-2 text-center text-xs font-sans-ui">
        <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800 shadow-inner">
          <div className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
            <Users size={11} /> Bevölkerung
          </div>
          <div className="font-bold text-slate-100 font-mono text-xs mt-0.5">
            {(province.population ?? 0).toLocaleString('de-DE')}
          </div>
        </div>

        <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800 shadow-inner">
          <div className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
            <Shield size={11} /> Festung
          </div>
          <div className="font-bold text-rose-300 font-mono text-xs mt-0.5">
            +{province.defense ?? 0}%
          </div>
        </div>

        <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800 shadow-inner">
          <div className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
            <Coins size={11} /> Handelsgut
          </div>
          <div className="font-bold text-amber-300 capitalize text-xs mt-0.5 truncate">
            {province.resource || 'Getreide'}
          </div>
        </div>
      </div>

      {/* Active Construction Alert */}
      {activeBuild && (
        <div className="px-3 py-2 bg-amber-950/60 border-b border-amber-500/40 text-xs">
          <div className="flex items-center justify-between gap-2 text-amber-200 font-royal font-bold">
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <Hammer size={13} className="text-amber-400 animate-pulse shrink-0" />
              <span className="truncate">Bau: {activeBuildName} (Stufe {activeBuild.targetLevel})</span>
            </span>
            <span className="font-mono text-[11px] text-amber-400 shrink-0">
              {activeBuild.progressDays} / {activeBuildTotalDays} Tage
            </span>
          </div>
          <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden mt-1.5 border border-amber-500/30">
            <div
              className="bg-gradient-to-r from-amber-500 to-amber-300 h-full transition-all duration-300"
              style={{ width: `${activeBuildProgressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex border-b border-amber-500/30 bg-slate-950 text-xs font-royal">
        {DRAWER_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            className={`flex-1 py-2 font-bold flex items-center justify-center gap-1.5 transition text-[11px] ${
              activeTab === tab.id
                ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-500/10'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
            }`}
          >
            {tab.icon}
            <span>{tab.name}</span>
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
        {/* BUILDINGS TAB */}
        {activeTab === 'buildings' && (
          <div className="space-y-2">
            {!isOwner && (
              <div className="p-2.5 rounded bg-rose-950/40 border border-rose-500/30 text-rose-300 text-[11px] flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>Diese Provinz gehört einem fremden Herrscherhaus. Ausbau ist nur in eigenen Ländern möglich.</span>
              </div>
            )}

            {BUILDINGS_INFO.map((b) => {
              const currentLvl = (province.buildings && province.buildings[b.key]) || 0;
              const isMaxLevel = currentLvl >= b.maxLevel;
              const cost = isMaxLevel ? 0 : b.costs[currentLvl];
              const days = isMaxLevel ? 0 : b.buildDays[currentLvl];
              const isUnderBuild = activeBuild?.buildingType === b.key;
              const canAfford = !isMaxLevel && (playerNation ? playerNation.treasury >= cost : false);

              return (
                <div
                  key={b.key}
                  className="p-2.5 rounded imperial-card flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="p-1.5 rounded bg-slate-950 border border-amber-500/30 shrink-0 mt-0.5">
                      {b.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-royal font-bold text-slate-100 text-xs">
                          {b.name}
                        </span>
                        {currentLvl > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30 font-mono">
                            Stufe {currentLvl}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 font-sans-ui mt-0.5">
                        {b.desc}
                      </p>
                    </div>
                  </div>

                  {isOwner && (
                    <div className="shrink-0">
                      {isUnderBuild ? (
                        <span className="px-2 py-1 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/40 animate-pulse">
                          Im Bau...
                        </span>
                      ) : isMaxLevel ? (
                        <button
                          disabled
                          className="px-2.5 py-1 rounded imperial-btn text-[11px] font-bold opacity-40 cursor-not-allowed"
                          title="Maximale Ausbaustufe erreicht"
                        >
                          Max. Stufe
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            if (!canAfford || !!activeBuild) {
                              audioEngine.playSfx('error');
                              return;
                            }
                            audioEngine.playSfx('build');
                            onStartBuild(province.id, b.key);
                          }}
                          disabled={!canAfford || !!activeBuild}
                          className="px-2.5 py-1 rounded imperial-btn text-[11px] font-bold disabled:opacity-40 disabled:hover:scale-100"
                          title={!canAfford ? 'Nicht genügend Goldtaler im Staatsschatz' : `${cost} ₳, ${days} Tage`}
                        >
                          {currentLvl > 0 ? 'Ausbauen' : 'Bauen'} ({cost} ₳)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* SUBSIDIES TAB */}
        {activeTab === 'subsidies' && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-400 font-parchment italic px-1">
              Investiere landesherrliche Mittel, um die Provinzwirtschaft zu stärken. Subventionen werden monatlich aus dem Staatsschatz bezahlt.
            </p>

            {SUBSIDIES_INFO.map((sub) => {
              const isSubsidized = Boolean(province.subsidies && province.subsidies[sub.key]);

              return (
                <div
                  key={sub.key}
                  className={`p-2.5 rounded imperial-card flex items-center justify-between gap-3 text-xs transition ${
                    isSubsidized ? 'border-amber-400/50 bg-amber-950/20 shadow-md' : ''
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="p-1.5 rounded bg-slate-950 border border-amber-500/30 shrink-0 mt-0.5">
                      {sub.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="font-royal font-bold text-slate-100 text-xs">
                        {sub.name}
                      </div>
                      <p className="text-[11px] text-slate-400 font-sans-ui mt-0.5">
                        {sub.effect}
                      </p>
                      <span className="text-[10px] font-mono text-amber-400 font-bold block mt-1">
                        Kosten: {sub.cost} ₳ / Monat
                      </span>
                    </div>
                  </div>

                  {isOwner && (
                    <button
                      onClick={() => {
                        audioEngine.playSfx('coin');
                        onToggleSubsidy(province.id, sub.key);
                      }}
                      className={`px-3 py-1.5 rounded text-xs font-royal font-bold transition shadow shrink-0 ${
                        isSubsidized
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400'
                          : 'imperial-btn text-slate-300 hover:text-amber-200'
                      }`}
                    >
                      {isSubsidized ? 'Aktiviert ✓' : 'Aktivieren'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* MILITARY TAB */}
        {activeTab === 'military' && (
          <div className="space-y-2.5">
            <div className="p-2.5 rounded bg-slate-950/80 border border-amber-500/30">
              <span className="font-royal font-bold text-amber-300 text-xs block mb-1">
                Kriegswesen im Dreißigjährigen Krieg (1618)
              </span>
              <p className="text-[11px] text-slate-300 leading-relaxed font-sans-ui">
                Söldnerregimenter und Landsknechte prägen die Schlachtfelder Europas. Rekrutierte Verbände sammeln sich in dieser Provinz.
              </p>
            </div>

            {MILITARY_UNITS_1618.map((unit) => {
              const canAfford = playerNation ? playerNation.treasury >= unit.cost : false;

              return (
                <div
                  key={unit.type}
                  className="p-2.5 rounded imperial-card flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className="p-1.5 rounded bg-slate-950 border border-amber-500/30 text-amber-400 shrink-0">
                        {unit.icon}
                      </div>
                      <div className="min-w-0">
                        <span className="font-royal font-bold text-slate-100 text-xs block">
                          {unit.name}
                        </span>
                        <div className="text-[10px] text-slate-400 font-sans-ui">
                          Stärke: {unit.manpower.toLocaleString('de-DE')} Mann · Aushebung: {unit.days} Tage
                        </div>
                      </div>
                    </div>

                    {isOwner && (
                      <button
                        onClick={() => {
                          if (!canAfford) {
                            audioEngine.playSfx('error');
                            return;
                          }
                          audioEngine.playSfx('armySelect');
                          onRecruitUnit(province.id, unit.type);
                        }}
                        disabled={!canAfford}
                        className="px-3 py-1 rounded imperial-btn text-xs font-bold shrink-0 disabled:opacity-40"
                        title={!canAfford ? 'Nicht genügend Goldtaler' : 'Regiment aufstellen'}
                      >
                        Aufstellen ({unit.cost} ₳)
                      </button>
                    )}
                  </div>

                  <p className="text-[10px] text-slate-400 italic bg-slate-950/60 p-1.5 rounded border border-slate-800">
                    {unit.stats}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};

export const ProvinceDrawer = React.memo(ProvinceDrawerComponent);
