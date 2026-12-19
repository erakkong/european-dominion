import React, { useState, useMemo } from 'react';
import { Province, Nation, Region, ConstructionItem } from '../types';
import {
  X,
  Hammer,
  Coins,
  Shield,
  Landmark,
  Wheat,
  Pickaxe,
  BookOpen,
  Anchor,
  Castle,
  Swords,
  Waves
} from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

type DrawerTab = 'buildings' | 'subsidies' | 'military';

interface BuildingInfo {
  key: keyof Province['buildings'];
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
  cost: number;
  manpower: number;
  days: number;
  role: string;
}

interface SubsidyInfo {
  key: 'agriculture' | 'industry' | 'university' | 'infrastructure';
  name: string;
  icon: React.ReactNode;
  cost: number;
  effect: string;
}

const ICON_CLS = 'text-[#c4a052]/80 shrink-0';

// Exact costs, durations, and maxLevel mirrored from server/simulation.js (BUILDING_TYPES)
const BUILDINGS_INFO: readonly BuildingInfo[] = [
  {
    key: 'farm',
    name: 'Gutshof',
    icon: <Wheat size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [100, 220, 480, 950],
    buildDays: [60, 90, 140, 200],
    desc: 'Steigert Kornertrag und Bevölkerungswachstum (+10%)'
  },
  {
    key: 'market',
    name: 'Kaufmannsmarkt',
    icon: <Coins size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [150, 320, 650, 1300],
    buildDays: [75, 110, 160, 240],
    desc: 'Erhöht Steuereinnahmen und Warenumschlag (+12% pro Stufe)'
  },
  {
    key: 'manufactory',
    name: 'Manufaktur',
    icon: <Pickaxe size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [250, 550, 1100, 2200],
    buildDays: [90, 140, 200, 300],
    desc: 'Produziert Tuch, Eisenwaren und Handelswaren'
  },
  {
    key: 'administration',
    name: 'Rentkammer',
    icon: <Landmark size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [180, 380, 800, 1600],
    buildDays: [80, 120, 180, 250],
    desc: 'Senkt Korruption und sichert Steuern (+15% pro Stufe)'
  },
  {
    key: 'university',
    name: 'Akademie',
    icon: <BookOpen size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [350, 750, 1500, 3000],
    buildDays: [120, 180, 260, 365],
    desc: 'Fördert Staatsphilosophie, Militärtheorie und Technik'
  },
  {
    key: 'barracks',
    name: 'Zeughaus',
    icon: <Swords size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [200, 420, 900, 1800],
    buildDays: [70, 100, 150, 220],
    desc: 'Beschleunigt die Rekrutierung von Tercios und Musketieren'
  },
  {
    key: 'fortress',
    name: 'Bastion',
    icon: <Shield size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [300, 700, 1600, 3500],
    buildDays: [100, 160, 240, 360],
    desc: 'Widersteht langwierigen Belagerungen und Artilleriefeuer'
  },
  {
    key: 'port',
    name: 'Hafen',
    icon: <Anchor size={14} className={ICON_CLS} />,
    maxLevel: 4,
    costs: [250, 520, 1100, 2200],
    buildDays: [90, 130, 190, 280],
    desc: 'Ermöglicht Bau von Galeonen und Seehandel'
  },
  {
    key: 'castle',
    name: 'Residenz',
    icon: <Castle size={14} className={ICON_CLS} />,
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
  { railway: 'Eisenbahnstation' }
);

// 1618 Thirty Years' War Historical Military Units (costs & manpower synced to server mapping)
const MILITARY_UNITS_1618: readonly MilitaryUnitInfo[] = [
  {
    type: 'pike_and_shot',
    name: 'Pikeniere & Musketiere',
    cost: 120,
    manpower: 1000,
    days: 30,
    role: 'Infanterie · Tercio'
  },
  {
    type: 'cuirassier',
    name: 'Kürassiere',
    cost: 220,
    manpower: 500,
    days: 45,
    role: 'Schwere Reiterei'
  },
  {
    type: 'harquebusier',
    name: 'Arkebusierreiter',
    cost: 220,
    manpower: 500,
    days: 35,
    role: 'Leichte Kavallerie'
  },
  {
    type: 'field_artillery',
    name: 'Kartaunen & Feldschlangen',
    cost: 350,
    manpower: 200,
    days: 60,
    role: 'Artillerie'
  }
];

// 17th Century Subsidies (keys & monthly costs matched to server/simulation.js dailyExpenses * 30)
const SUBSIDIES_INFO: readonly SubsidyInfo[] = [
  {
    key: 'agriculture',
    name: 'Agrarstütze',
    icon: <Wheat size={14} className={ICON_CLS} />,
    cost: 45,
    effect: '+15% Wachstum'
  },
  {
    key: 'industry',
    name: 'Gewerbeförderung',
    icon: <Pickaxe size={14} className={ICON_CLS} />,
    cost: 75,
    effect: '+20% Manufaktur'
  },
  {
    key: 'university',
    name: 'Akademiepatronat',
    icon: <BookOpen size={14} className={ICON_CLS} />,
    cost: 90,
    effect: 'Forschung & Lehre'
  },
  {
    key: 'infrastructure',
    name: 'Wegebau & Zölle',
    icon: <Coins size={14} className={ICON_CLS} />,
    cost: 60,
    effect: '+25% Handel'
  }
];

const DRAWER_TABS: readonly { id: DrawerTab; label: string }[] = [
  { id: 'buildings', label: 'Ausbau' },
  { id: 'subsidies', label: 'Subventionen' },
  { id: 'military', label: 'Militär' }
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
      <aside
        aria-label="Seegebiet Details"
        className="px-panel fixed top-12 right-2 bottom-10 w-[320px] sm:w-[340px] max-w-[calc(100vw-1rem)] z-40 bg-[#191512] border border-[#6e5932] rounded-[2px] flex flex-col overflow-hidden animate-slide-in-right select-none font-sans-ui text-[#e8dec6]"
      >
        {/* 40px Header */}
        <div className="px-header h-10 px-3 flex items-center justify-between gap-2 bg-[#14110f] border-b border-[#6e5932] shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Waves size={14} className={ICON_CLS} />
            <div className="min-w-0">
              <h2 className="font-royal font-semibold text-[#e8dec6] text-[13px] leading-tight truncate">
                {province.name || `Seegebiet #${province.id}`}
              </h2>
              <span className="text-[10px] text-[#8a7d66] leading-none block truncate">
                Seegebiet · Schifffahrtsroute
              </span>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] hover:bg-[#241e19] transition-colors shrink-0"
            title="Schließen"
            aria-label="Schließen"
          >
            <X size={14} />
          </button>
        </div>

        {/* Stat strip */}
        <div className="px-stat-strip grid grid-cols-2 border-b border-[#3a3026] bg-[#14110f] text-center shrink-0">
          <div className="py-2 px-2 border-r border-[#3a3026]">
            <div className="text-[9px] uppercase tracking-wider text-[#8a7d66]">Status</div>
            <div className="text-[12px] font-medium text-[#6ea36a] tabular-nums mt-0.5">Offen</div>
          </div>
          <div className="py-2 px-2">
            <div className="text-[9px] uppercase tracking-wider text-[#8a7d66]">Seegefahr</div>
            <div className="text-[12px] font-medium text-[#c2b49a] tabular-nums mt-0.5">Gering</div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#2a231c] text-[11px]">
          <div className="px-row px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[#8a7d66]">Typ</span>
            <span className="text-[#e8dec6]">Offene See</span>
          </div>
          <div className="px-row px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[#8a7d66]">Provinz-ID</span>
            <span className="text-[#c2b49a] tabular-nums">{province.id}</span>
          </div>
          <div className="px-3 py-2.5 text-[#c2b49a] leading-snug">
            Verbindet europäische Handelshäfen. Flotten können hier Handelsrouten sichern oder Blockaden errichten.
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
    <aside
      aria-label="Provinzdetails"
      className="px-panel fixed top-12 right-2 bottom-10 w-[320px] sm:w-[340px] max-w-[calc(100vw-1rem)] z-40 bg-[#191512] border border-[#6e5932] rounded-[2px] flex flex-col overflow-hidden animate-slide-in-right select-none font-sans-ui text-[#e8dec6]"
    >
      {/* 40px Header */}
      <div className="px-header h-10 px-3 flex items-center justify-between gap-2 bg-[#14110f] border-b border-[#6e5932] shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {ownerNation?.flag && (
            <img
              src={ownerNation.flag}
              alt="Flagge"
              className="w-5 h-3.5 object-cover rounded-[1px] shrink-0"
              onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
            />
          )}
          <div className="min-w-0">
            <h2 className="font-royal font-semibold text-[#e8dec6] text-[13px] leading-tight truncate">
              {province.name}
            </h2>
            <span className="text-[10px] text-[#8a7d66] leading-none block truncate capitalize">
              {ownerNation ? ownerNation.name : 'Neutral'} · {province.terrain || 'Ebene'}
            </span>
          </div>
        </div>

        <button
          onClick={handleClose}
          className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] hover:bg-[#241e19] transition-colors shrink-0"
          title="Schließen"
          aria-label="Schließen"
        >
          <X size={14} />
        </button>
      </div>

      {/* Slim 3-column stat strip */}
      <div className="px-stat-strip grid grid-cols-3 border-b border-[#3a3026] bg-[#14110f] text-center shrink-0">
        <div className="py-1.5 px-1.5 border-r border-[#3a3026]">
          <div className="text-[9px] uppercase tracking-wider text-[#8a7d66]">Bevölkerung</div>
          <div className="text-[12px] font-medium text-[#e8dec6] tabular-nums mt-0.5">
            {(province.population ?? 0).toLocaleString('de-DE')}
          </div>
        </div>

        <div className="py-1.5 px-1.5 border-r border-[#3a3026]">
          <div className="text-[9px] uppercase tracking-wider text-[#8a7d66]">Befestigung</div>
          <div className="text-[12px] font-medium text-[#e8dec6] tabular-nums mt-0.5">
            +{province.defense ?? 0}%
          </div>
        </div>

        <div className="py-1.5 px-1.5">
          <div className="text-[9px] uppercase tracking-wider text-[#8a7d66]">Entwicklung</div>
          <div className="text-[12px] font-medium text-[#c4a052] tabular-nums mt-0.5">
            {province.development ?? 0}
          </div>
        </div>
      </div>

      {/* Regional control strip */}
      {regionData && (
        <div
          className={`px-3 py-1 text-[10px] flex items-center justify-between gap-2 border-b border-[#2e261f] bg-[#14110f]/70 border-l-2 shrink-0 ${
            isOwnRegionControl ? 'border-l-[#c4a052] text-[#e8dec6]' : 'border-l-[#6e5932] text-[#c2b49a]'
          }`}
        >
          <span className="truncate">{regionData.name}</span>
          <span className="tabular-nums text-[10px] text-[#8a7d66] shrink-0">
            {isOwnRegionControl ? (
              <span className="text-[#c4a052]">100% · Boni aktiv</span>
            ) : regionController ? (
              regionController.name
            ) : (
              `${regionData.controlBreakdown?.[playerNation?.tag || ''] || 0}% Kontrolle`
            )}
          </span>
        </div>
      )}

      {/* Active Construction Bar */}
      {activeBuild && (
        <div className="px-3 py-1.5 bg-[#14110f] border-b border-[#3a3026] shrink-0">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 min-w-0 truncate text-[#e8dec6]">
              <Hammer size={12} className={ICON_CLS} />
              <span className="truncate">
                {activeBuildName} <span className="text-[#8a7d66]">St. {activeBuild.targetLevel}</span>
              </span>
            </span>
            <span className="tabular-nums text-[10px] text-[#c4a052] shrink-0">
              {activeBuild.progressDays}/{activeBuildTotalDays} T
            </span>
          </div>
          <div className="px-bar w-full bg-[#0f0c0a] h-1 mt-1 rounded-none overflow-hidden">
            <div
              className="bg-[#c4a052] h-full transition-all duration-300"
              style={{ width: `${activeBuildProgressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Crisp Tabs */}
      <div className="px-tabs flex border-b border-[#3a3026] bg-[#14110f] shrink-0">
        {DRAWER_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`flex-1 py-2 text-[10px] font-medium uppercase tracking-[0.06em] transition-colors border-b-2 ${
                isActive
                  ? 'text-[#e8dec6] border-[#c4a052] bg-[#191512]'
                  : 'text-[#8a7d66] border-transparent hover:text-[#c2b49a]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto bg-[#191512] text-[11px]">
        {/* BUILDINGS TAB */}
        {activeTab === 'buildings' && (
          <div>
            {!isOwner && (
              <div className="px-3 py-1.5 border-b border-[#3a3026] border-l-2 border-l-[#c4544a] bg-[#14110f] text-[10px] text-[#c2b49a]">
                Fremdes Territorium — Ausbau nicht möglich.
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
                  className="px-row px-3 py-2 border-b border-[#2a231c] flex items-center justify-between gap-2 hover:bg-[#1f1a16] transition-colors"
                  title={b.desc}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {b.icon}
                    <div className="min-w-0">
                      <div className="text-[#e8dec6] text-[11px] leading-tight truncate">
                        {b.name}
                      </div>
                      <div className="flex items-center gap-1 mt-1" aria-label={`Stufe ${currentLvl} von ${b.maxLevel}`}>
                        {Array.from({ length: b.maxLevel }).map((_, i) => {
                          const filled = i < currentLvl;
                          const buildingNext = isUnderBuild && i === currentLvl;
                          return (
                            <span
                              key={i}
                              className={`px-pip inline-block w-2 h-2 rounded-none border ${
                                filled
                                  ? 'bg-[#c4a052] border-[#c4a052]'
                                  : buildingNext
                                    ? 'bg-[#c4a052]/40 border-[#c4a052]'
                                    : 'bg-[#0f0c0a] border-[#3d3328]'
                              }`}
                            />
                          );
                        })}
                        <span className="text-[9px] text-[#8a7d66] tabular-nums ml-1">
                          {currentLvl}/{b.maxLevel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-2 shrink-0">
                      {isUnderBuild ? (
                        <span className="text-[10px] text-[#c4a052] tabular-nums px-2 py-0.5 border border-[#6e5932] rounded-[2px] bg-[#14110f]">
                          Bau…
                        </span>
                      ) : isMaxLevel ? (
                        <span className="text-[10px] text-[#8a7d66] px-2 py-0.5">
                          Max
                        </span>
                      ) : (
                        <>
                          <span
                            className={`text-[10px] tabular-nums ${
                              canAfford ? 'text-[#c2b49a]' : 'text-[#c4544a]'
                            }`}
                          >
                            {cost} ₳
                          </span>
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
                            className="px-btn px-2 py-1 rounded-[2px] border border-[#6e5932] bg-[#14110f] text-[#e8dec6] hover:border-[#c4a052] hover:bg-[#241e19] text-[10px] font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            title={!canAfford ? 'Nicht genügend Taler' : `${cost} ₳ · ${days} Tage`}
                          >
                            {currentLvl > 0 ? 'Ausbauen' : 'Bauen'}
                          </button>
                        </>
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
          <div>
            {!isOwner && (
              <div className="px-3 py-1.5 border-b border-[#3a3026] border-l-2 border-l-[#c4544a] bg-[#14110f] text-[10px] text-[#c2b49a]">
                Fremdes Territorium — Subventionen nicht verfügbar.
              </div>
            )}

            {SUBSIDIES_INFO.map((sub) => {
              const isSubsidized = Boolean(province.subsidies && province.subsidies[sub.key]);

              return (
                <div
                  key={sub.key}
                  className={`px-row px-3 py-2 border-b border-[#2a231c] flex items-center justify-between gap-2 transition-colors ${
                    isSubsidized ? 'bg-[#1c1a14]' : 'hover:bg-[#1f1a16]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {sub.icon}
                    <div className="min-w-0">
                      <div className="text-[#e8dec6] text-[11px] leading-tight truncate">
                        {sub.name}
                      </div>
                      <div className="text-[10px] text-[#8a7d66] tabular-nums mt-0.5 truncate">
                        {sub.effect} · <span className="text-[#c2b49a]">{sub.cost} ₳/M</span>
                      </div>
                    </div>
                  </div>

                  {isOwner && (
                    <button
                      onClick={() => {
                        audioEngine.playSfx('coin');
                        onToggleSubsidy(province.id, sub.key);
                      }}
                      className={
                        isSubsidized
                          ? 'px-btn px-btn-active px-2.5 py-1 rounded-[2px] border border-[#6ea36a]/70 bg-[#1c241b] text-[#a7cc9f] hover:bg-[#222d21] text-[10px] font-medium shrink-0 transition-colors'
                          : 'px-btn px-2.5 py-1 rounded-[2px] border border-[#6e5932] bg-[#14110f] text-[#c2b49a] hover:border-[#c4a052] hover:text-[#e8dec6] text-[10px] font-medium shrink-0 transition-colors'
                      }
                    >
                      {isSubsidized ? 'Aktiv' : 'Aktivieren'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* MILITARY TAB */}
        {activeTab === 'military' && (
          <div>
            {!isOwner && (
              <div className="px-3 py-1.5 border-b border-[#3a3026] border-l-2 border-l-[#c4544a] bg-[#14110f] text-[10px] text-[#c2b49a]">
                Fremdes Territorium — Rekrutierung nicht möglich.
              </div>
            )}

            {MILITARY_UNITS_1618.map((unit) => {
              const canAfford = playerNation ? playerNation.treasury >= unit.cost : false;

              return (
                <div
                  key={unit.type}
                  className="px-row px-3 py-2 border-b border-[#2a231c] flex items-center justify-between gap-2 hover:bg-[#1f1a16] transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[#e8dec6] text-[11px] leading-tight truncate">
                      {unit.name}
                    </div>
                    <div className="text-[10px] text-[#8a7d66] tabular-nums mt-0.5 truncate">
                      {unit.manpower.toLocaleString('de-DE')} Mann · {unit.days} T · {unit.role}
                    </div>
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] tabular-nums ${
                          canAfford ? 'text-[#c2b49a]' : 'text-[#c4544a]'
                        }`}
                      >
                        {unit.cost} ₳
                      </span>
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
                        className="px-btn px-2 py-1 rounded-[2px] border border-[#6e5932] bg-[#14110f] text-[#e8dec6] hover:border-[#c4a052] hover:bg-[#241e19] text-[10px] font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        title={!canAfford ? 'Nicht genügend Taler' : `${unit.cost} ₳ · ${unit.days} Tage`}
                      >
                        Ausheben
                      </button>
                    </div>
                  )}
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
